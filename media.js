const bunny = require("./bunny");
function provider() {
  const choice = (process.env.VIDEO_PROVIDER || "bunny").toLowerCase().trim();
  if (!["r2","bunny"].includes(choice)) fail("Set VIDEO_PROVIDER to bunny or r2");
  return choice;
}
const video = require("./video");
const { one, run } = require("./db");
const { token } = require("./utils");
const { createHash } = require("node:crypto");
const BUCKET = "aqrab-private";
let storage, configured;
function fail(message) {
  throw Object.assign(Error(message), { status: 503 });
}
const isPublic = (kind) => kind === "cover" || kind === "prize";
function cloud() {
  const {
    CLOUDINARY_CLOUD_NAME: name,
    CLOUDINARY_API_KEY: key,
    CLOUDINARY_API_SECRET: secret,
  } = process.env;
  if (!name || !/^[a-zA-Z0-9_-]+$/.test(name) || !key || !secret) fail("Check Cloudinary credentials");
  return { name, key, secret };
}
async function privateFiles() {
  if (!storage) {
    const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) || !key)
      fail("Check Supabase Storage credentials");
    storage = require("@supabase/supabase-js").createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }).storage;
  }
  if (!configured)
    configured = (async () => {
      let { data } = await storage.getBucket(BUCKET);
      if (!data) {
        await storage.createBucket(BUCKET, {
          public: false,
          allowedMimeTypes: ["image/jpeg", "image/png"],
        });
        data = (await storage.getBucket(BUCKET)).data;
      }
      if (!data || data.public !== false) fail("Verify the private Supabase bucket aqrab-private");
    })().catch((e) => {
      configured = null;
      throw e;
    });
  await configured;
  return storage.from(BUCKET);
}
const publicId = (file) => "aqrab/" + file.split(".")[0];
async function sign(user, b, valid) {
  const { kind, bytes, type } = b;
  valid(
    Number.isSafeInteger(bytes) && bytes > 48 && bytes <= (kind === "lesson" ? 1024 ** 3 : 5 * 1024 ** 2),
    "راجع حجم الملف",
  );
  const extension = { "video/mp4": "mp4", "image/jpeg": "jpg", "image/png": "png" }[type];
  valid(
    kind === "lesson" ? extension === "mp4" : ["jpg", "png"].includes(extension),
    "استخدم MP4 للفيديو وJPG أو PNG للصور",
  );
  if (kind === "lesson" && provider() === "bunny") {
    const title = typeof b.title === "string" ? b.title.trim().slice(0,140) : "";
    const grant = await bunny.create(title || "3AQRAB lesson");
    await run("INSERT INTO assets(file,kind,actor,bytes) VALUES(?,?,?,?)", grant.file, kind, user.id, bytes);
    return grant;
  }
  const prefix = kind === "lesson" ? "lesson-r2" : ["avatar", "proof"].includes(kind) ? "receipt" : kind;
  const file = prefix + "-" + token() + "." + extension;
  await run("INSERT INTO assets(file,kind,actor,bytes) VALUES(?,?,?,?)", file, kind, user.id, bytes);
  if (kind === "lesson") return video.sign(file, bytes);
  if (isPublic(kind)) {
    const { name, key, secret } = cloud();
    const params = {
      overwrite: "false",
      public_id: publicId(file),
      timestamp: Math.floor(Date.now() / 1000),
    };
    const signature = createHash("sha256")
      .update(
        Object.keys(params)
          .sort()
          .map((k) => k + "=" + params[k])
          .join("&") + secret,
      )
      .digest("hex");
    return {
      provider: "cloudinary",
      url: "https://api.cloudinary.com/v1_1/" + name + "/image/upload",
      fields: { ...params, signature, api_key: key },
      file,
    };
  }
  const bucket = await privateFiles();
  const { data, error } = await bucket.createSignedUploadUrl(file, { upsert: false });
  if (error) fail("Failed to sign private upload");
  return { provider: "supabase", file, url: data.signedUrl };
}
async function confirm(user, b, kind, valid) {
  valid(typeof b.file === "string");
  const entry = await one(
    "SELECT * FROM assets WHERE file=? AND actor=? AND kind=? AND NOT ready AND created>now()-interval '3 hours' FOR UPDATE",
    b.file,
    user.id,
    kind,
  );
  valid(entry, "طلب الرفع غير صالح أو انتهت صلاحيته");
  const { file } = entry;
  if (kind === "lesson" && bunny.videoId(file)) {
    const info = await bunny.info(file);
    if ([5,8].includes(Number(info.status))) valid(false, "تعذرت معالجة الفيديو على Bunny Stream، ارفعه من جديد.");
    if (!bunny.uploaded(info)) return null;
  } else if (kind === "lesson") {
    await video.confirm(file, Number(entry.bytes), b.uploadId, valid);
  } else if (isPublic(kind)) {
    const { name, key, secret } = cloud();
    const r = await fetch(
      "https://api.cloudinary.com/v1_1/" +
        name +
        "/resources/image/upload/" +
        encodeURIComponent(publicId(file)),
      {
        headers: { Authorization: "Basic " + Buffer.from(key + ":" + secret).toString("base64") },
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!r.ok) fail("Cloudinary could not verify the image");
    const info = await r.json();
    valid(
      info.public_id === publicId(file) &&
        info.bytes > 0 &&
        info.bytes <= 5242880 &&
        ["jpg", "png", "jpeg"].includes(info.format),
    );
  } else {
    const bucket = await privateFiles();
    const { data } = await bucket.info(file);
    const expected = file.endsWith(".png") ? "image/png" : "image/jpeg";
    valid(
      data &&
        Number(data.size ?? data.metadata?.size) === Number(entry.bytes) &&
        (data.contentType ?? data.metadata?.mimetype) === expected,
      "الملف غير مكتمل أو نوعه مختلف",
    );
    const { data: link } = await bucket.createSignedUrl(file, 60);
    if (!link) fail("Cannot verify private file");
    const r = await fetch(link.signedUrl, {
      headers: { Range: "bytes=0-31" },
      signal: AbortSignal.timeout(12000),
    });
    if (r.status !== 206) {
      await r.body?.cancel();
      fail("Cannot verify file header");
    }
    const header = Buffer.from(await r.arrayBuffer());
    valid(
      expected === "image/png"
          ? header.toString("hex").startsWith("89504e470d0a1a0a")
          : header.toString("hex").startsWith("ffd8ff"),
      "نوع الملف غير صحيح",
    );
  }
  await run("UPDATE assets SET ready=true WHERE file=?", file);
  return file;
}
async function exists(file, kind) {
  return !!(await one("SELECT 1 FROM assets WHERE file=? AND kind=? AND ready", file, kind));
}
async function deliver(file) {
  const entry = await one("SELECT kind FROM assets WHERE file=? AND ready", file);
  if (!entry) throw Object.assign(Error("الملف مش موجود"), { status: 404 });
  if (entry.kind === "lesson" && bunny.videoId(file)) {
    const info = await bunny.info(file);
    if ([5,8].includes(Number(info.status))) fail("Bunny Stream video processing failed");
    if (!bunny.playable(info)) throw Object.assign(Error("الفيديو لسه بيتجهز، حاول مرة تانية بعد شوية."), {status: 409});
    return { redirect: bunny.embed(file), provider: "bunny" };
  }
  if (entry.kind === "lesson" && video.matches(file)) return { provider: "r2", redirect: await video.playback(file) };
  // Legacy V5 lesson files remain readable in their original private bucket.
  if (isPublic(entry.kind))
    return {
      redirect:
        "https://res.cloudinary.com/" +
        cloud().name +
        "/image/upload/f_auto,q_auto,w_1400,c_limit/" +
        publicId(file),
    };
  const bucket = await privateFiles();
  const { data, error } = await bucket.createSignedUrl(file, entry.kind === "lesson" ? 3600 : 180);
  if (error) fail("Unable to sign protected media");
  return { redirect: data.signedUrl };
}
module.exports = { exists, deliver, confirm, sign, privateFiles };

async function checkServices() {
  const result = { database: true, storage: false, images: false, video: false };
  result.provider = provider();
  try { result.video = await (result.provider === "bunny" ? bunny.check() : video.check()); } catch {}
  try {
    await privateFiles();
    result.storage = true;
  } catch {}
  try {
    const { name, key, secret } = cloud();
    const response = await fetch("https://api.cloudinary.com/v1_1/" + name + "/ping", {
      headers: { Authorization: "Basic " + Buffer.from(key + ":" + secret).toString("base64") },
      signal: AbortSignal.timeout(7000),
    });
    result.images = response.ok && (await response.json()).status === "ok";
  } catch {}
  return result;
}
module.exports.checkServices = checkServices;
