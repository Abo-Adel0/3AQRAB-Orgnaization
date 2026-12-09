const { before, after, test } = require("node:test"),
  assert = require("node:assert/strict");
const { owners } = require("../identity");
const { token, hash, schedule } = require("../utils");
const { one, run, transaction, ready } = require("../db");
const { inCairo } = require("../contests");
const server = require("node:http").createServer(require("../api/[endpoint].js"));
const password = token(),
  pw2 = token(),
  phones = [...owners, "01100000001", "01100000002", "01100000003"];
process.env.NODE_ENV = "test";
delete process.env.PUBLIC_ORIGIN;
delete process.env.VERCEL;
Object.assign(process.env, {
  VIDEO_PROVIDER: "r2",
  OWNER_010_PASSWORD: password,
  OWNER_012_PASSWORD: pw2,
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SECRET_KEY: token(),
  R2_ACCOUNT_ID: "a".repeat(32),
  R2_ACCESS_KEY_ID: "test-access-key",
  R2_SECRET_ACCESS_KEY: token(),
  R2_BUCKET_NAME: "aqrab-lessons",
  CLOUDINARY_API_KEY: "test",
  CLOUDINARY_CLOUD_NAME: "example",
  CLOUDINARY_API_SECRET: token(),
});
const local = require("../local-db")();
const { S3Client } = require("@aws-sdk/client-s3");
const s3send = S3Client.prototype.send;
const mp = { size: 256, magic: "ftyp" };
S3Client.prototype.send = async function(command) {
  const input = command.input;
  assert.equal(input.Bucket, "aqrab-lessons");
  if (command.constructor.name === "ListObjectsV2Command") return {};
  assert.match(input.Key, /^lessons\/lesson-r2-[a-f0-9]{64}\.mp4$/);
  switch (command.constructor.name) {
    case "CreateMultipartUploadCommand":
      assert.equal(input.ContentType, "video/mp4");
      return { UploadId: "session" };
    case "ListPartsCommand":
      assert.equal(input.UploadId, "session");
      return { Parts: [{ PartNumber: 1, Size: mp.size, ETag: "tag" }] };
    case "CompleteMultipartUploadCommand":
      assert.deepEqual(input.MultipartUpload.Parts, [{ PartNumber: 1, ETag: "tag" }]);
      return {};
    case "GetObjectCommand":
      assert.equal(input.Range, "bytes=0-31");
      const bytes = Buffer.alloc(32);
      bytes.write(mp.magic, 4);
      return { ContentRange: "bytes 0-31/256", ContentLength: 32, ContentType: "video/mp4",
        Body: { transformToByteArray: async () => bytes } };
    default: throw Error("Unexpected call to R2");
  }
};
const original = global.fetch;
// Only the third-party storage endpoints are simulated. The real SDK builds signed-URL requests.
global.fetch = async (input, init) => {
  const url = new URL(input.url || String(input));
  if (url.hostname === "127.0.0.1") return original(input, init);
  const file = url.pathname.split("/").pop(),
    video = file.endsWith("mp4");
  if (url.hostname === "api.cloudinary.com" && url.pathname.endsWith("/ping"))
    return Response.json({ status: "ok" });
  if (url.hostname === "api.cloudinary.com")
    return Response.json({ public_id: decodeURIComponent(file), format: "jpg", bytes: 256 });
  assert.equal(url.hostname, "example.supabase.co");
  if (url.pathname.includes("/bucket/")) return Response.json({ public: false, name: "aqrab-private" });
  if (url.pathname.includes("/upload/sign/"))
    return Response.json({ url: "/object/upload/sign/aqrab-private/" + file + "?token=temp" });
  if (url.pathname.includes("/info/"))
    return Response.json({
      size: 256,
      metadata: { size: 256, mimetype: video ? "video/mp4" : "image/png" },
    });
  if (init?.method === "POST")
    return Response.json({ signedURL: "/object/sign/aqrab-private/" + file + "?token=test" });
  return new Response(Buffer.from(video ? "0000001866747970" : "89504e470d0a1a0a", "hex"), { status: 206 });
};
let base;
before(async () => {
  await ready();
  await transaction(async () => {
    for (const [i, phone] of phones.entries())
      if (i >= 2)
        await run(
          "INSERT INTO users(name,email,phone,status,hash) VALUES(?,?,?,?,?)",
          "Student",
          i + "@example.org",
          phone,
          i === 4 ? "blocked" : "active",
          hash(password),
        );
    await run(
      "UPDATE courses SET levels=? WHERE id=1",
      JSON.stringify([{ name: "Level 1", lessons: [{ title: "Lesson", file: "demo.mp4" }] }]),
    );
    await run("INSERT INTO orders(uid,cid,status,price) VALUES(3,1,'paid',80)");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port + "/api/";
});
after(async () => {
  S3Client.prototype.send = s3send;
  global.fetch = original;
  await new Promise((resolve) => server.close(resolve));
  await local.close();
});
function client() {
  let cookie = "";
  return async (url, b, status = 200, headers = {}) => {
    const r = await original(base + url, {
      method: b ? "POST" : "GET",
      redirect: "manual",
      headers: { cookie, "x-aqrab": "1", "content-type": "application/json", ...headers },
      body: b ? JSON.stringify(b) : undefined,
    });
    if (r.headers.get("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
    const data = r.status === 302 ? r.headers.get("location") : await r.json();
    assert.equal(r.status, status, url + " " + (data.error || ""));
    return data;
  };
}
async function login(i, pw = i === 1 ? pw2 : password) {
  const c = client();
  await c("login", { phone: phones[i], password: pw });
  return c;
}
test("R2 signed multipart upload, content checks, purchases and legacy playback", async () => {
  const o = await login(0),
    s = await login(3),
    g = client();
  const req = { kind: "lesson", type: "video/mp4", bytes: 256 };
  await s("sign-upload", req, 403);
  const art = await o("sign-upload", { kind: "prize", type: "image/jpeg", bytes: 256 });
  assert.equal(art.provider, "cloudinary");
  assert.ok(!JSON.stringify(art).includes(process.env.CLOUDINARY_API_SECRET));
  await o("upload-cover", { kind: "prize", file: art.file });
  const upload = await o("sign-upload", req);
  assert.ok(!JSON.stringify(upload).includes(process.env.SUPABASE_SECRET_KEY));
  assert.equal(upload.provider, "r2");
  assert.ok(!JSON.stringify(upload).includes(process.env.R2_SECRET_ACCESS_KEY));
  assert.equal(upload.urls.length, 1);
  const part = new URL(upload.urls[0]);
  assert.equal(part.hostname, process.env.R2_ACCOUNT_ID + ".r2.cloudflarestorage.com");
  assert.equal(part.pathname, "/aqrab-lessons/lessons/" + upload.file);
  assert.ok(part.searchParams.has("X-Amz-Signature"));
  assert.equal(part.searchParams.get("partNumber"), "1");
  assert.equal(part.searchParams.get("uploadId"), upload.uploadId);
  assert.match(part.searchParams.get("X-Amz-SignedHeaders"), /content-length/);
  const confirmation = { file: upload.file, uploadId: upload.uploadId };
  await o("upload", { file: upload.file }, 400);
  mp.size = 200;
  await o("upload", confirmation, 400);
  mp.size = 256;
  mp.magic = "fake";
  await o("upload", confirmation, 400);
  mp.magic = "ftyp";
  const { file } = await o("upload", confirmation);
  await o("upload", { file }, 400);
  const config = {
    title: "Lesson",
    teacher: "Teacher",
    descr: "Description",
    price: 50,
    art: "0",
    levels: [{ name: "L1", lessons: [{ title: "Intro", file }] }],
    published: true,
  };
  await o("course", { ...config, id: 2 });
  assert.ok(!JSON.stringify(await g("state")).includes(file));
  await s("order", { cid: 2, price: 1 }, 403);
  await s("order", { cid: 2, price: 50 });
  const member = await s("state"),
    id = member.orders[0].id;
  assert.equal(member.payment.instapay, owners[1]);
  const proof = await s("sign-upload", { kind: "proof", bytes: 256, type: "image/png", order: id });
  await s("proof?id=" + id, { file: proof.file }, 200, {
    "x-method": "instapay",
    "x-reference": "TEST-101",
  });
  await s("receipt?id=" + id, null, 403);
  await o("receipt?id=" + id, null, 302);
  const url = "lesson?id=2&file=" + file;
  await g(url, null, 401);
  await s(url, null, 403);
  await s("decision", { id, approve: true }, 403);
  await o("decision", { id, approve: true });
  await o("decision", { id, approve: true }, 400);
  process.env.VIDEO_PROVIDER = "bunny";
  const play = new URL(await s(url, null, 302));
  assert.equal((await s(url + "&player=1")).provider, "r2");
  process.env.VIDEO_PROVIDER = "r2";
  assert.equal(play.pathname, part.pathname);
  assert.equal(play.hostname, part.hostname);
  assert.equal(play.searchParams.get("X-Amz-Expires"), "3600");
  assert.ok(play.searchParams.has("X-Amz-Signature"));
  assert.ok(!play.searchParams.has("uploadId"));
  await s("lesson?id=1&file=demo.mp4", null, 403);
  await s("progress", { cid: 2, file, seconds: 4, done: true });
  assert.equal((await s("state")).progress[0].done, 1);
});

test("R2 service check is owner-only and reports no keys", async () => {
  const o = await login(0),
    student = await login(3);
  await student("services", {}, 403);
  assert.deepEqual(await o("services", {}), { database: true, storage: true, images: true, video: true, provider: "r2" });
});

test("Missing R2 credentials cannot redirect new lessons to Supabase. Old lessons still work", async () => {
  const video = require("../video"), media = require("../media");
  const grant = await video.sign("lesson-r2-" + token() + ".mp4", 17 * 1024 * 1024);
  assert.equal(grant.urls.length, 2);
  assert.equal(new URL(grant.urls[1]).searchParams.get("partNumber"), "2");
  const secret = process.env.R2_SECRET_ACCESS_KEY;
  delete process.env.R2_SECRET_ACCESS_KEY;
  try {
    assert.equal((await media.checkServices()).video, false);
    await assert.rejects(transaction(() => media.sign({id: 1}, {kind:"lesson", bytes: 256, type:"video/mp4"}, assert.ok)), {status: 503});
    await assert.rejects(video.playback(grant.file), {status: 503});
    const file = "lesson-" + token() + ".mp4";
    await transaction(async () => {
      await run("INSERT INTO assets(file,kind,actor,bytes,ready) VALUES(?,'lesson',1,256,true)", file);
      assert.match((await media.deliver(file)).redirect, /example\.supabase\.co/);
    });
  } finally { process.env.R2_SECRET_ACCESS_KEY = secret; }
});
