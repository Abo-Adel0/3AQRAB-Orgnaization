// Only server code imports this module. Browsers receive per-part or per-object grants.
const {
  S3Client, CreateMultipartUploadCommand, UploadPartCommand, ListPartsCommand,
  CompleteMultipartUploadCommand, GetObjectCommand, ListObjectsV2Command,
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const PART = 16 * 1024 * 1024;
const matches = (file) => /^lesson-r2-[a-f0-9]{64}\.mp4$/.test(file);
let client, last;
function config(file) {
  const { R2_ACCOUNT_ID: id, R2_BUCKET_NAME: Bucket,
    R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey } = process.env;
  if (!id || !/^[0-9a-f]{32}$/i.test(id) || !Bucket || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(Bucket)
      || !accessKeyId || !secretAccessKey || (file && !matches(file)))
    throw Object.assign(Error("راجع إعدادات Cloudflare R2"), { status: 503 });
  const key = [id, accessKeyId, secretAccessKey].join("|");
  if (!client || last !== key) {
    client = new S3Client({
      endpoint: "https://" + id + ".r2.cloudflarestorage.com",
      credentials: { accessKeyId, secretAccessKey },
      region: "auto", forcePathStyle: true, maxAttempts: 2,
      requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED",
    });
    last = key;
  }
  return { s3: client, object: { Bucket, Key: "lessons/" + (file || "") } };
}
function request(s3, command) {
  return s3.send(command, { abortSignal: AbortSignal.timeout(10000) });
}
async function sign(file, bytes) {
  const { s3, object } = config(file);
  const { UploadId } = await request(s3, new CreateMultipartUploadCommand({
    ...object, ContentType: "video/mp4", CacheControl: "private, no-store",
  }));
  if (!UploadId) throw Error("R2 upload session unavailable");
  const urls = await Promise.all(Array.from({ length: Math.ceil(bytes / PART) }, (_, i) =>
    getSignedUrl(s3, new UploadPartCommand({
      ...object, UploadId, PartNumber: i + 1, ContentLength: Math.min(PART, bytes - i * PART),
    }), { expiresIn: 7200 })));
  return { provider: "r2", file, uploadId: UploadId, partSize: PART, urls };
}
async function confirm(file, bytes, uploadId, valid) {
  valid(matches(file) && typeof uploadId === "string" && uploadId.length > 0 && uploadId.length <= 2048);
  const { s3, object } = config(file);
  const session = { ...object, UploadId: uploadId };
  // R2 supplies the part sizes and ETags. Never trust the client to report completion.
  try {
    const { Parts, IsTruncated } = await request(s3, new ListPartsCommand(session));
    valid(!IsTruncated && Parts?.length === Math.ceil(bytes / PART) &&
      Parts.every((p, i) => p.PartNumber === i + 1 && p.ETag && p.Size === Math.min(PART, bytes - i * PART)),
      "الملف غير مكتمل أو نوعه مختلف");
    await request(s3, new CompleteMultipartUploadCommand({
      ...session, MultipartUpload: { Parts: Parts.map(({ PartNumber, ETag }) => ({ PartNumber, ETag })) },
    }));
  } catch (e) {
    // A lost response after completion can leave a valid object awaiting verification.
    if (e.name !== "NoSuchUpload") throw e;
  }
  const data = await request(s3, new GetObjectCommand({ ...object, Range: "bytes=0-31" }));
  if (data.ContentRange !== "bytes 0-31/" + bytes || data.ContentType !== "video/mp4" || data.ContentLength !== 32) {
    data.Body?.destroy?.();
    valid(false, "الملف غير مكتمل أو نوعه مختلف");
  }
  const header = Buffer.from(await data.Body.transformToByteArray());
  valid(header.toString("ascii", 4, 8) === "ftyp", "نوع الملف غير صحيح");
}
async function playback(file) {
  const { s3, object } = config(file);
  return getSignedUrl(s3, new GetObjectCommand(object), { expiresIn: 3600 });
}
async function check() {
  const { s3, object } = config();
  await request(s3, new ListObjectsV2Command({ Bucket: object.Bucket, Prefix: object.Key, MaxKeys: 1 }));
  return true;
}
module.exports = { matches, sign, confirm, playback, check };
