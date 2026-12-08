// Local development only. Vercel uses api/[endpoint].js.
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local");
const handle = require("./handler"),
  db = require("./db");
const check = (ok, msg, status = 400) => {
  if (!ok) throw Object.assign(Error(msg), { status });
};
const content = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".mp4": "video/mp4",
};
function stream(req, res, p, privateFile = false) {
  check(fs.existsSync(p) && fs.statSync(p).isFile(), "الملف مش موجود", 404);
  const size = fs.statSync(p).size,
    type = content[path.extname(p)];
  check(type, "نوع غير متاح", 404);
  const head = {
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "Cache-Control": privateFile
      ? "private,no-store"
      : type.startsWith("image") || type.startsWith("font")
        ? "public,max-age=86400"
        : "no-cache",
  };
  let start = 0,
    end = size - 1,
    status = 200;
  if (req.headers.range) {
    let r = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
    if (!r || +r[1] >= size || (r[2] && +r[1] > +r[2])) {
      res.writeHead(416, { "Content-Range": "bytes */" + size });
      return res.end();
    }
    start = +r[1];
    end = r[2] ? Math.min(end, +r[2]) : end;
    status = 206;
    head["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
  }
  res.writeHead(status, { ...head, "Content-Length": end - start + 1 });
  if (req.method === "HEAD") return res.end();
  const s = fs.createReadStream(p, { start, end });
  s.on("error", () => res.destroy());
  res.on("close", () => s.destroy());
  s.pipe(res);
}

const dir = path.resolve(__dirname, "dist");
const server = http.createServer((req, res) => {
  try {
    const pathname = new URL(req.url, "http://localhost").pathname;
    if (pathname.startsWith("/api/")) return handle(req, res);
    const file = path.resolve(dir, "." + (pathname === "/" ? "/index.html" : pathname));
    check(file.startsWith(dir + path.sep), "Missing", 404);
    return stream(req, res, file);
  } catch (e) {
    res.writeHead(e.status || 500);
    res.end("Not available");
  }
});
module.exports = server;
if (require.main === module) {
  (async () => {
    if (!process.env.DATABASE_URL) {
      if (process.env.VERCEL || process.env.NODE_ENV === "production") throw Error("Set DATABASE_URL");
      const store = process.env.DATA_DIR || "data/pg5";
      fs.mkdirSync(path.resolve(store), { recursive: true, mode: 0o700 });
      require("./local-db")(store);
    }
    await db.ready();
    const port = process.env.PORT || 3000;
    server.listen(port, "127.0.0.1", () => console.log("http://localhost:" + port));
  })().catch((e) => {
    console.error(e.status ? e.message : e.code || "Database setup failed");
    process.exit(1);
  });
}
