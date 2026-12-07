const locale = require("./locale");
const community = require("./community");
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path"),
  { pipeline } = require("node:stream/promises"),
  { Transform } = require("node:stream");
const { root, one, all, run, owners, token, digest, hash, match, settings, schedule } = require("./db");
const prod = process.env.NODE_ENV === "production",
  pub = path.join(__dirname, "public");
const check = (ok, msg = "غير مسموح", status = 403) => {
  if (!ok) throw Object.assign(new Error(msg), { status });
};
const valid = (ok, msg = "راجع البيانات المطلوبة") => check(ok, msg, 400);
const str = (x, max = 180, min = 1) => {
  valid(typeof x === "string" && x.trim().length >= min && x.trim().length <= max);
  return x.trim();
};
const integer = (x, max = 99999999, min = 1) => {
  valid(Number.isSafeInteger(x) && x >= min && x <= max);
  return x;
};
const normalize = (x) =>
  str(x, 25)
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/[\s()-]/g, "")
    .replace(/^(?:\+20|0020|20)(1\d{9})$/, "0$1");
const password = (x) => {
  valid(typeof x === "string" && x.length >= 10 && x.length <= 128, "كلمة المرور من 10 إلى 128 حرف");
  return x;
};
const rates = new Map();
function throttle(k, n = 20) {
  const now = Date.now();
  let r = rates.get(k);
  if (!r || r.until < now) {
    r = { until: now + 300000, count: 0 };
    rates.set(k, r);
  }
  check(++r.count <= n, "جرّب تاني بعد خمس دقايق", 429);
}
setInterval(() => {
  for (const [k, v] of rates) if (v.until < Date.now()) rates.delete(k);
  run("DELETE FROM sessions WHERE expires<?", Date.now());
}, 300000).unref();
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
async function upload(req, video, cover = false) {
  const limit = video ? 1024 * 1024 * 1024 : 5 * 1024 * 1024;
  let n = 0,
    first = Buffer.alloc(0);
  const temp = path.join(root, token() + ".part");
  try {
    valid(+req.headers["content-length"] <= limit, "حجم الملف أكبر من المسموح");
    await pipeline(
      req,
      new Transform({
        transform(buf, _, cb) {
          n += buf.length;
          if (n > limit) return cb(new Error("large"));
          if (first.length < 16) first = Buffer.concat([first, buf.subarray(0, 16)]);
          cb(null, buf);
        },
      }),
      fs.createWriteStream(temp, { flags: "wx", mode: 0o600 }),
    );
    let ext =
      first.subarray(4, 8).toString() === "ftyp"
        ? "mp4"
        : first.toString("hex").startsWith("89504e470d0a1a0a")
          ? "png"
          : first.toString("hex").startsWith("ffd8ff")
            ? "jpg"
            : "";
    valid(
      n > 48 && (video ? ext === "mp4" : ["png", "jpg"].includes(ext)),
      "اختار ملف صالح بالصيغة المطلوبة",
    );
    const file = (video ? "lesson-" : cover ? "cover-" : "receipt-") + token() + "." + ext;
    fs.renameSync(temp, path.join(root, file));
    return file;
  } finally {
    fs.rmSync(temp, { force: true });
  }
}
const course = (id) => {
  let c = one("SELECT * FROM courses WHERE id=?", integer(id));
  check(c, "الكورس غير متاح", 404);
  c.levels = JSON.parse(c.levels);
  return c;
};
const owned = (u, id) =>
  u &&
  u.status === "active" &&
  one("SELECT id FROM orders WHERE uid=? AND cid=? AND status='paid'", u.id, id);
const lesson = (c, key) => c.levels.flatMap((l) => l.lessons).find((x) => x.file === key);
const payment = { vodafone: owners[0], instapay: owners[1] };
async function handle(req, res) {
  const url = new URL(req.url, "http://localhost"),
    route = url.pathname,
    get = ["GET", "HEAD"].includes(req.method);
  const send = (obj = { ok: true }) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(obj));
  };
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
  );
  if (!route.startsWith("/api/")) {
    check(get && /^\/[A-Za-z0-9._/-]*$/.test(route), "غير متاح", 404);
    const english = /(?:^|;\s*)lang=en(?:;|$)/.test(req.headers.cookie || "");
    const asset =
      route === "/" || route === "/index.html" ? (english ? "/english.html" : "/index.html") : route;
    if (Object.hasOwn(locale.english, asset)) {
      res.setHeader("Vary", "Cookie");
      res.setHeader("Content-Type", content[path.extname(asset)]);
      return res.end(locale.english[asset]);
    }
    const file = path.resolve(pub, "." + asset);
    res.setHeader("Vary", "Cookie");
    check(file.startsWith(pub + path.sep));
    return stream(req, res, file);
  }
  let b = {};
  if (!get) {
    check(req.method === "POST" && req.headers["x-aqrab"] === "1");
    if (req.headers.origin)
      check(
        req.headers.origin ===
          (process.env.PUBLIC_ORIGIN || (prod ? "https" : "http") + "://" + req.headers.host),
        "راجع عنوان الموقع",
      );
    if (!["/api/upload", "/api/proof", "/api/upload-cover", "/api/avatar"].includes(route)) {
      valid(req.headers["content-type"] === "application/json");
      let body = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        body += part;
        valid(body.length < 600000);
      }
      try {
        b = JSON.parse(body);
      } catch {
        valid(false);
      }
      valid(b && typeof b === "object");
    }
  }
  const sid = digest(req.headers.cookie?.match(/(?:^|;\s*)aq=([a-f0-9]{64})\b/)?.[1] || "");
  const user = one(
    "SELECT u.id,u.phone,u.name,u.name_en,u.bio,u.avatar,u.created,u.email,u.role,u.status,u.note FROM users u JOIN sessions s ON u.id=s.uid WHERE s.hash=? AND s.expires>?",
    sid,
    Date.now(),
  );
  const owner = user?.role === "owner",
    staff = user?.status === "active" && (owner || user.role === "admin");
  const log = (action) => run("INSERT INTO log(actor,action) VALUES(?,?)", user.id, action);
  const cfg = settings(),
    clock = schedule(cfg);
  const cookie = (key, age) =>
    res.setHeader(
      "Set-Cookie",
      "aq=" + key + "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" + age + (prod ? "; Secure" : ""),
    );
  function session(uid) {
    let key = token();
    run("INSERT INTO sessions VALUES(?,?,?)", digest(key), uid, Date.now() + 7 * 86400000);
    cookie(key, 604800);
    send();
  }
  if (route === "/api/cover" && get) {
    const key = url.searchParams.get("file");
    check(/^cover-[a-f0-9]{64}\.(png|jpg)$/.test(key) && one("SELECT id FROM courses WHERE art=?", key));
    return stream(req, res, path.join(root, key));
  }
  if (route === "/api/clock" && get)
    return send({ ...clock, start: cfg.start, end: cfg.end, mode: cfg.mode });
  if (route === "/api/state" && get) {
    const orders = user
      ? all(
          "SELECT id,cid,price,status,method,ref,note,created FROM orders WHERE uid=? ORDER BY id DESC",
          user.id,
        )
      : [];
    const courses = all("SELECT id FROM courses ORDER BY id")
      .map((x) => course(x.id))
      .filter(
        (c) =>
          c.published ||
          owned(user, c.id) ||
          orders.some((o) => o.cid === c.id && ["awaiting", "review"].includes(o.status)),
      )
      .map((c) => {
        const access = !!owned(user, c.id);
        return {
          ...c,
          access,
          levels: c.levels.map((l) => ({
            name: l.name,
            count: l.lessons.length,
            lessons: access ? l.lessons : undefined,
          })),
        };
      });
    return send({
      cfg,
      dictionary: /(?:^|;\s*)lang=en(?:;|$)/.test(req.headers.cookie || "")
        ? require("./catalog-en.json")
        : undefined,
      clock,
      user,
      courses,
      orders,
      payment: orders.some((x) => x.status === "awaiting") ? payment : undefined,
      progress: user ? all("SELECT * FROM progress WHERE uid=? ORDER BY updated DESC", user.id) : [],
      ...(user ? community.memberInfo(user) : { tickets: [], inbox: [], bookmarks: [], notes: [] }),
    });
  }
  if (!get && ["/api/login", "/api/signup"].includes(route)) {
    const phone = normalize(b.phone);
    throttle(req.socket.remoteAddress, 80);
    throttle(phone, 12);
    valid(/^(01[0125]\d{8}|\+[1-9]\d{7,14})$/.test(phone), "راجع رقم الموبايل وكود الدولة");
    if (route === "/api/login") {
      const u = one("SELECT * FROM users WHERE phone=?", phone);
      check(
        u && typeof b.password === "string" && b.password.length <= 128 && match(b.password, u.hash),
        "الرقم أو كلمة المرور غير صحيحة",
        401,
      );
      check(u.status !== "blocked", "الحساب موقوف");
      return session(u.id);
    }
    check(clock.open, "التسجيل مغلق دلوقتي");
    valid(!owners.includes(phone), "الرقم محجوز للإدارة");
    const email = str(b.email, 160);
    valid(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "راجع البريد الإلكتروني");
    let uid = run(
      "INSERT INTO users(name,phone,email,hash) VALUES(?,?,?,?)",
      str(b.name, 80, 2),
      phone,
      email,
      hash(password(b.password)),
    ).lastInsertRowid;
    return session(uid);
  }
  if (route === "/api/logout" && !get) {
    run("DELETE FROM sessions WHERE hash=?", sid);
    cookie("", 0);
    return send();
  }
  check(user && user.status !== "blocked", "سجّل الدخول الأول", 401);
  if (get) {
    if (route === "/api/inbox") return send(community.inbox(user.id));
    if (route === "/api/avatar") {
      check(/^receipt-[a-f0-9]{64}\.(png|jpg)$/.test(user.avatar));
      return stream(req, res, path.join(root, user.avatar), true);
    }
    if (route === "/api/lesson") {
      let id = Number(url.searchParams.get("id")),
        file = url.searchParams.get("file");
      check(staff || owned(user, id));
      check(lesson(course(id), file));
      return stream(req, res, path.join(root, file), true);
    }
    if (route === "/api/receipt") {
      check(staff);
      const entry = one("SELECT proof FROM orders WHERE id=?", Number(url.searchParams.get("id")));
      check(entry?.proof, "الإيصال مش موجود", 404);
      return stream(req, res, path.join(root, entry.proof), true);
    }
    if (route === "/api/admin") {
      check(staff);
      return send({
        users: all(
          "SELECT id,name,name_en,phone,email,role,status,created,note FROM users ORDER BY id DESC",
        ),
        courses: all("SELECT id FROM courses").map((row) => course(row.id)),
        orders: all(
          "SELECT o.id,o.status,o.price,o.method,o.ref,o.note,o.created,o.paid,o.proof IS NOT NULL AS proof,u.name,u.phone,c.title FROM orders o JOIN users u ON u.id=o.uid JOIN courses c ON c.id=o.cid ORDER BY o.id DESC",
        ),
        ...community.staffInfo(),
        log: owner
          ? all("SELECT l.*,u.name FROM log l JOIN users u ON u.id=l.actor ORDER BY l.id DESC LIMIT 200")
          : [],
      });
    }
    check(false, "غير موجود", 404);
  }
  if (route === "/api/avatar" || route === "/api/no-avatar") {
    throttle("avatar" + user.id, 12);
    const pic = route === "/api/avatar" ? await upload(req, false) : "";
    run("UPDATE users SET avatar=? WHERE id=?", pic, user.id);
    if (user.avatar && /^receipt-[a-f0-9]{64}\.(png|jpg)$/.test(user.avatar))
      fs.rmSync(path.join(root, user.avatar), { force: true });
    return send();
  }
  const result = community.action({
    route,
    user,
    staff,
    owner,
    sid,
    log,
    b,
    valid,
    check,
    str,
    integer,
    normalize,
    throttle,
    course,
    lesson,
    owned,
  });
  if (result !== undefined) return send(result);
  if (route === "/api/password") {
    throttle("pw" + user.id);
    check(
      match(password(b.old), one("SELECT hash FROM users WHERE id=?", user.id).hash),
      "كلمة المرور الحالية غير صحيحة",
    );
    run("UPDATE users SET hash=? WHERE id=?", hash(password(b.password)), user.id);
    run("DELETE FROM sessions WHERE uid=? AND hash<>?", user.id, sid);
    return send();
  }

  if (route === "/api/reapply") {
    check(clock.open && user.status === "rejected");
    run("UPDATE users SET status='pending',note='' WHERE id=?", user.id);
    return send();
  }
  check(user.status === "active", "طلب انضمامك محتاج موافقة الإدارة الأول");
  if (route === "/api/order") {
    const c = course(b.cid);
    check(
      c.published && c.price > 0 && c.levels.length && c.levels.every((l) => l.lessons.length),
      "الكورس غير متاح للشراء حاليًا",
    );
    check(b.price === c.price, "السعر اتغير، حدّث الصفحة");
    run("INSERT INTO orders(uid,cid,price) VALUES(?,?,?)", user.id, c.id, c.price);
    return send();
  }
  if (route === "/api/proof") {
    let id = integer(Number(url.searchParams.get("id"))),
      order = one("SELECT * FROM orders WHERE id=? AND uid=? AND status='awaiting'", id, user.id);
    check(order);
    const method = req.headers["x-method"],
      ref = str(req.headers["x-reference"], 80, 4).toUpperCase();
    valid(
      ["vodafone", "instapay"].includes(method) && /^[A-Z0-9_.-]+$/.test(ref),
      "راجع وسيلة الدفع ورقم العملية",
    );
    throttle("proof" + user.id, 8);
    const file = await upload(req, false);
    try {
      check(
        run(
          "UPDATE orders SET method=?,ref=?,proof=?,status='review' WHERE id=? AND uid=? AND status='awaiting'",
          method,
          ref,
          file,
          id,
          user.id,
        ).changes,
      );
    } catch (e) {
      fs.rmSync(path.join(root, file), { force: true });
      throw e;
    }
    return send();
  }
  if (route === "/api/progress") {
    const c = course(b.cid);
    check(owned(user, c.id) && lesson(c, b.file));
    run(
      "INSERT INTO progress VALUES(?,?,?,?,?,?) ON CONFLICT(uid,cid,lesson) DO UPDATE SET seconds=excluded.seconds, done=MAX(progress.done,excluded.done),updated=excluded.updated",
      user.id,
      c.id,
      b.file,
      integer(b.seconds, 999999, 0),
      b.done ? 1 : 0,
      Date.now(),
    );
    return send();
  }
  check(staff);
  if (route === "/api/upload-cover") return send({ file: await upload(req, false, true) });
  if (route === "/api/upload") {
    const file = await upload(req, true);
    log("رفع فيديو درس");
    return send({ file });
  }
  if (route === "/api/course") {
    const title = str(b.title, 110),
      descr = str(b.descr, 1000),
      teacher = str(b.teacher, 80, 0),
      price = integer(b.price, 999999, 0);
    valid(
      (["0", "1", "2"].includes(b.art) ||
        (/^cover-[a-f0-9]{64}\.(png|jpg)$/.test(b.art) && fs.existsSync(path.join(root, b.art)))) &&
        Array.isArray(b.levels) &&
        b.levels.length <= 100,
    );
    let seen = new Set();
    const levels = b.levels.map((l) => {
      valid(Array.isArray(l.lessons));
      return {
        name: str(l.name, 120),
        lessons: l.lessons.map((x) => {
          let file = str(x.file);
          valid(
            /^lesson-[a-f0-9]{64}\.mp4$/.test(file) &&
              !seen.has(file) &&
              fs.existsSync(path.join(root, file)),
            "ارفع فيديو صالح لكل درس",
          );
          seen.add(file);
          return { title: str(x.title, 140), file };
        }),
      };
    });
    const values = [title, descr, teacher, price, b.art, JSON.stringify(levels), b.published ? 1 : 0];
    if (b.id) {
      course(b.id);
      run(
        "UPDATE courses SET title=?,descr=?,teacher=?,price=?,art=?,levels=?,published=? WHERE id=?",
        ...values,
        b.id,
      );
    } else
      run(
        "INSERT INTO courses(title,descr,teacher,price,art,levels,published) VALUES(?,?,?,?,?,?,?)",
        ...values,
      );
    log("حفظ كورس " + title);
    return send();
  }
  if (route === "/api/decision") {
    const status = b.approve === true ? "paid" : "rejected";
    valid(b.approve === true || b.approve === false);
    valid(
      run(
        "UPDATE orders SET status=?,note=?,reviewer=?,paid=? WHERE id=? AND status='review'",
        status,
        b.approve ? "" : str(b.note, 300),
        user.id,
        b.approve ? Date.now() : null,
        integer(b.id),
      ).changes,
      "تمت مراجعة الطلب بالفعل",
    );
    const recipient = one(
      "SELECT uid,title FROM orders JOIN courses ON courses.id=orders.cid WHERE orders.id=?",
      b.id,
    );
    community.publish(
      user.id,
      [recipient.uid],
      b.approve ? "الكورس متاح دلوقتي" : "مراجعة التحويل",
      recipient.title + (b.approve ? "" : " · " + b.note),
    );
    log((b.approve ? "تأكيد تحويل " : "رفض تحويل ") + b.id);
    return send();
  }
  if (route === "/api/member") {
    const target = one("SELECT * FROM users WHERE id=?", integer(b.id));
    check(target?.role === "student");
    const allowed = {
      pending: ["active", "rejected"],
      active: ["blocked"],
      blocked: ["active"],
      rejected: ["active"],
    };
    check(
      allowed[target.status]?.includes(b.status) &&
        (owner || ["pending", "rejected"].includes(target.status)),
    );
    run(
      "UPDATE users SET status=?,note=? WHERE id=?",
      b.status,
      b.status === "rejected" ? str(b.note, 300) : "",
      target.id,
    );
    if (b.status === "blocked") run("DELETE FROM sessions WHERE uid=?", target.id);
    if (b.status !== "blocked")
      community.publish(
        user.id,
        [target.id],
        b.status === "rejected" ? "مراجعة طلب الانضمام" : "تم تفعيل حسابك",
        b.status === "rejected" ? b.note : "تقدر دلوقتي تستكشف الكورسات من حسابك.",
      );
    log("عضو " + target.id + " ← " + b.status);
    return send();
  }

  check(owner);
  if (route === "/api/role") {
    valid(["student", "admin"].includes(b.role));
    check(
      run(
        "UPDATE users SET role=? WHERE id=? AND role!='owner' AND status='active'",
        b.role,
        integer(b.id),
      ).changes,
    );
    run("DELETE FROM sessions WHERE uid=?", b.id);
    log("صلاحية " + b.id + " ← " + b.role);
    return send();
  }
  if (route === "/api/settings") {
    const start = integer(b.start, 23, 0),
      end = integer(b.end, 24);
    valid(start < end && ["open", "closed", "auto"].includes(b.mode), "راجع موعد الفتح والإغلاق");
    let links = {};
    for (let k of [
      "facebook",
      "instagram",
      "telegram",
      "youtube",
      "whatsapp",
      "tiktok",
      "terms",
      "privacy",
      "refund",
      "contact",
      "developer",
    ]) {
      let link = str(b.links?.[k] || "", 500, 0);
      valid(!link || (URL.canParse(link) && /^https:\/\/[^\s]+$/i.test(link)), "استخدم رابط https كامل");
      links[k] = link;
    }
    run(
      "UPDATE settings SET value=? WHERE id=1",
      JSON.stringify({
        mode: b.mode,
        start,
        end,
        caption: str(b.caption, 400),
        captionEn: str(b.captionEn || "", 400, 0),
        links,
      }),
    );
    log("تعديل مواعيد التسجيل والمحتوى والروابط");
    return send();
  }
  check(false, "غير موجود", 404);
}
const server = http.createServer((req, res) =>
  handle(req, res).catch((e) => {
    if (res.headersSent) return res.destroy();
    const dup = /UNIQUE constraint/.test(e.message);
    if (!e.status && !dup) console.error(e.code || e.name);
    res.writeHead(e.status || (dup ? 409 : 500), { "Content-Type": "application/json; charset=utf-8" });
    const localize = /(?:^|;\s*)lang=en(?:;|$)/.test(req.headers.cookie || "")
      ? locale.translate
      : (x) => x;
    res.end(
      JSON.stringify({
        error: localize(
          e.status
            ? e.message
            : dup
              ? "البيانات مسجلة قبل كده، راجع الرقم أو الطلب أو مرجع التحويل"
              : "مقدرناش نحفظ التغيير دلوقتي",
        ),
      }),
    );
  }),
);
server.requestTimeout = 3600000;
if (require.main === module)
  server.listen(process.env.PORT || 3000, process.env.HOST || (prod ? "0.0.0.0" : "127.0.0.1"), () =>
    console.log("3AQRAB • http://localhost:" + (process.env.PORT || 3000)),
  );
module.exports = server;
