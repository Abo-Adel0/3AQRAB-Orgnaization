const management = require("./management");
const bookshop = require("./bookshop");
const academy = require("./academy");
const locale = require("./dictionary"),
  community = require("./community"),
  media = require("./media"),
  contests = require("./contests"),
  bunny = require("./bunny");
const { one, all, run, ready, transaction, settings, bump: throttle } = require("./db");
const { owners, payment } = require("./identity");
const { token, digest, hash, match, schedule } = require("./utils");
const prod = process.env.NODE_ENV === "production" || !!process.env.VERCEL;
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
const course = async (id, lock = false) => {
  let c = await one("SELECT * FROM courses WHERE id=?" + (lock ? " FOR UPDATE" : ""), integer(id));
  check(c, "الكورس غير متاح", 404);
  c.levels = JSON.parse(c.levels);
  return c;
};
const owned = async (u, id) =>
  u &&
  u.status === "active" &&
  (await one("SELECT id FROM orders WHERE uid=? AND cid=? AND status='paid'", u.id, id));
const lesson = (c, key) => c.levels.flatMap((l) => l.lessons).find((x) => x.file === key);

async function handle(req, res, url, route, get, b) {
  const send = (data = { ok: true }) => data;

  const sid = digest(req.headers.cookie?.match(/(?:^|;\s*)aq=([a-f0-9]{64})\b/)?.[1] || "");
  const user = !req.headers.cookie?.includes("aq=")
    ? null
    : await one(
        "SELECT u.id,u.phone,u.name,u.name_en,u.guardian,u.bio,u.avatar,u.created,u.email,u.role,u.status,u.note FROM users u JOIN sessions s ON u.id=s.uid WHERE s.hash=? AND s.expires>?",
        sid,
        Date.now(),
      );
  const owner = user?.role === "owner",
    staff = user?.status === "active" && (owner || user.role === "admin");
  const log = async (action) => await run("INSERT INTO log(actor,action) VALUES(?,?)", user.id, action);
  const cfg = ["/api/state", "/api/clock", "/api/signup", "/api/reapply"].includes(route)
    ? await settings()
    : null;

  const clock = cfg ? schedule(cfg) : null;
  const cookie = (key, age) =>
    res.setHeader(
      "Set-Cookie",
      "aq=" + key + "; HttpOnly; SameSite=Lax; Path=/; Max-Age=" + age + (prod ? "; Secure" : ""),
    );
  async function session(uid) {
    let key = token();
    await run("INSERT INTO sessions VALUES(?,?,?)", digest(key), uid, Date.now() + 7 * 86400000);
    cookie(key, 604800);
    return send();
  }
  if (get && route === "/api/book-art") return bookshop.art(url, staff, check, integer);
  if (route === "/api/prize" && get) {
    const file = url.searchParams.get("file");
    check(
      /^prize-[a-f0-9]{64}\.(png|jpg)$/.test(file) &&
        (await contests.list(staff)).some((c) => c.prizes.some((p) => p.art === file)),
    );
    return media.deliver(file);
  }
  if (route === "/api/cover" && get) {
    const key = url.searchParams.get("file");
    check(
      /^cover-[a-f0-9]{64}\.(png|jpg)$/.test(key) && (await one("SELECT id FROM courses WHERE art=?", key)),
    );
    return media.deliver(key);
  }
  if (route === "/api/clock" && get)
    return send({ ...clock, start: cfg.start, end: cfg.end, mode: cfg.mode });
  if (route === "/api/state" && get) {
    const orders = user
      ? await all(
          "SELECT id,cid,price,status,method,ref,note,created FROM orders WHERE uid=? ORDER BY id DESC",
          user.id,
        )
      : [];
    const courses = (await all("SELECT * FROM courses ORDER BY id"))
      .filter(
        (c) =>
          (c.published && !c.removed_at) ||
          orders.some((o) => o.cid === c.id && ["paid", "awaiting", "review"].includes(o.status)),
      )
      .map((c) => {
        const access = !!(
          user?.status === "active" && orders.some((o) => o.cid === c.id && o.status === "paid")
        );
        return {
          ...c,
          published: c.removed_at ? 0 : c.published,
          access,
          levels: JSON.parse(c.levels).map((l) => ({
            name: l.name,
            count: l.lessons.length,
            lessons: access ? l.lessons.map(academy.publicLesson) : undefined,
          })),
        };
      });
    return send({
      ...(await academy.publicData(user)),
      ...(await bookshop.publicData(user)),
      contests: await contests.list(false),
      cfg,
      dictionary: /(?:^|;\s*)lang=en(?:;|$)/.test(req.headers.cookie || "")
        ? require("./catalog-en.json")
        : undefined,
      clock,
      user,
      courses,
      orders,
      payment: orders.some((x) => x.status === "awaiting") ? payment : undefined,
      progress: user ? await all("SELECT * FROM progress WHERE uid=? ORDER BY updated DESC", user.id) : [],
      ...(user ? await community.memberInfo(user) : { tickets: [], inbox: [], bookmarks: [], notes: [] }),
    });
  }
  if (!get && ["/api/login", "/api/signup"].includes(route)) {
    const phone = normalize(b.phone);

    valid(/^(01[0125]\d{8}|\+[1-9]\d{7,14})$/.test(phone), "راجع رقم الموبايل وكود الدولة");
    if (route === "/api/login") {
      const u = await one("SELECT * FROM users WHERE phone=? FOR UPDATE", phone);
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
    let uid = (
      await run(
        "INSERT INTO users(name,phone,email,hash) VALUES(?,?,?,?)",
        str(b.name, 80, 2),
        phone,
        email,
        hash(password(b.password)),
      )
    ).lastInsertRowid;
    if (b.guardian) await run("UPDATE users SET guardian=? WHERE id=?",academy.guardianNumber(b.guardian,{normalize,valid}),uid);
    return session(uid);
  }
  if (route === "/api/logout" && !get) {
    await run("DELETE FROM sessions WHERE hash=?", sid);
    cookie("", 0);
    return send();
  }
  check(user && user.status !== "blocked", "سجّل الدخول الأول", 401);
  if (!get) {
    if (route.startsWith("/api/manage-") || (route === "/api/student-update" && b.action === "reset"))
      return management.action({route,b,user,staff,owner,sid,log,check,valid,integer,str,password,normalize});
    if (route.startsWith("/api/book-")) return bookshop.action({ route, b, user, staff, check, valid, str, integer, normalize, log });
    const result = await academy.action({route,b,user,staff,owner,check,valid,str,integer,password,normalize,owned,course,lesson,log});
    if (result !== undefined) return send(result);
  }
  if (get) {
    if (route === "/api/inbox") return send(await community.inbox(user.id));
    if (route === "/api/avatar") {
      check(/^receipt-[a-f0-9]{64}\.(png|jpg)$/.test(user.avatar));
      return media.deliver(user.avatar);
    }
    if (route === "/api/lesson") {
      let id = Number(url.searchParams.get("id")),
        file = url.searchParams.get("file");
      check(staff || (await owned(user, id)));
      check(lesson(await course(id), file));
      const result = await media.deliver(file);
      if (url.searchParams.get("player") === "1") return send({ provider: result.provider || "supabase", url: result.redirect });
      return result;
    }
    if (route === "/api/receipt") {
      check(staff);
      const entry = await one("SELECT proof FROM orders WHERE id=?", Number(url.searchParams.get("id")));
      check(entry?.proof, "الإيصال مش موجود", 404);
      return media.deliver(entry.proof);
    }
    if (route === "/api/admin") {
      check(staff);
      return send({
        ...(owner ? await management.trash() : {}),
        ...(await academy.adminData()),
        ...(await bookshop.adminData()),
        users: await all(
          "SELECT id,name,name_en,phone,email,role,status,created,note,guardian,bio FROM users WHERE NOT archived ORDER BY id DESC",
        ),
        contests: await contests.list(true),
        courses: (await all("SELECT * FROM courses WHERE removed_at IS NULL ORDER BY id")).map((c) => ({
          ...c,
          levels: JSON.parse(c.levels),
        })),
        orders: await all(
          "SELECT o.id,o.uid,o.cid,o.status,o.removed_at,o.price,o.method,o.ref,o.note,o.created,o.paid,o.proof IS NOT NULL AS proof,u.name,u.phone,c.title FROM orders o JOIN users u ON u.id=o.uid JOIN courses c ON c.id=o.cid ORDER BY o.id DESC",
        ),
        ...(await community.staffInfo()),
        log: owner
          ? await all(
              "SELECT l.*,u.name FROM log l JOIN users u ON u.id=l.actor ORDER BY l.id DESC LIMIT 200",
            )
          : [],
      });
    }
    check(false, "غير موجود", 404);
  }
  if (route === "/api/sign-upload") {
    await throttle("uploads" + user.id, 80);
    valid(["avatar", "proof", "cover", "prize", "lesson"].includes(b.kind));
    if (!["avatar", "proof"].includes(b.kind)) check(staff);
    if (b.kind === "proof")
      check(
        user.status === "active" &&
          (await one(
            "SELECT 1 FROM orders WHERE uid=? AND id=? AND status='awaiting'",
            user.id,
            integer(b.order),
          )),
      );
    return media.sign(user, b, valid);
  }
  if (route === "/api/avatar" || route === "/api/no-avatar") {
    const pic = route === "/api/avatar" ? await media.confirm(user, b, "avatar", valid) : "";
    await run("UPDATE users SET avatar=? WHERE id=?", pic, user.id);
    return send();
  }
  const result = await community.action({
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
    await throttle("pw" + user.id);
    check(
      match(password(b.old), (await one("SELECT hash FROM users WHERE id=? FOR UPDATE", user.id)).hash),
      "كلمة المرور الحالية غير صحيحة",
    );
    await run("UPDATE users SET hash=? WHERE id=?", hash(password(b.password)), user.id);
    await run("DELETE FROM sessions WHERE uid=? AND hash<>?", user.id, sid);
    return send();
  }

  if (route === "/api/reapply") {
    check(clock.open && user.status === "rejected");
    await run("UPDATE users SET status='pending',note='' WHERE id=?", user.id);
    return send();
  }
  check(user.status === "active", "طلب انضمامك محتاج موافقة الإدارة الأول");
  if (route === "/api/order") {
    const c = await course(b.cid, true);
    check(
      !c.removed_at && c.published && c.price > 0 && c.levels.length && c.levels.every((l) => l.lessons.length),
      "الكورس غير متاح للشراء حاليًا",
    );
    check(b.price === c.price, "السعر اتغير، حدّث الصفحة");
    await run("INSERT INTO orders(uid,cid,price) VALUES(?,?,?)", user.id, c.id, c.price);
    return send();
  }
  if (route === "/api/proof") {
    let id = integer(Number(url.searchParams.get("id"))),
      order = await one("SELECT * FROM orders WHERE id=? AND uid=? AND status='awaiting'", id, user.id);
    check(order);
    const method = req.headers["x-method"],
      ref = str(req.headers["x-reference"], 80, 4).toUpperCase();
    valid(
      ["vodafone", "instapay"].includes(method) && /^[A-Z0-9_.-]+$/.test(ref),
      "راجع وسيلة الدفع ورقم العملية",
    );
    await throttle("proof" + user.id, 8);
    const file = await media.confirm(user, b, "proof", valid);
    check(
      (
        await run(
          "UPDATE orders SET method=?,ref=?,proof=?,status='review' WHERE id=? AND uid=? AND status='awaiting'",
          method,
          ref,
          file,
          id,
          user.id,
        )
      ).changes,
    );

    return send();
  }
  if (route === "/api/progress") {
    const c = await course(b.cid);
    check((await owned(user, c.id)) && lesson(c, b.file));
    await run(
      "INSERT INTO progress VALUES(?,?,?,?,?,?) ON CONFLICT(uid,cid,lesson) DO UPDATE SET seconds=excluded.seconds, done=GREATEST(progress.done,excluded.done),updated=excluded.updated",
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
  if (route === "/api/upload-cover")
    return send({ file: await media.confirm(user, b, b.kind === "prize" ? "prize" : "cover", valid) });
  if (route === "/api/upload") {
    const file = await media.confirm(user, b, "lesson", valid);
    if (!file) return send({ pending: true });
    await log("رفع فيديو درس");
    return send({ file });
  }
  if (route === "/api/contest" || route === "/api/remove-contest")
    return contests.save({ route, b, valid, check, str, integer, log });
  if (route === "/api/course") {
    const title = str(b.title, 110),
      descr = str(b.descr, 1000),
      teacher = str(b.teacher, 80, 0),
      price = integer(b.price, 999999, 0);
    valid(
      (["0", "1", "2"].includes(b.art) ||
        (/^cover-[a-f0-9]{64}\.(png|jpg)$/.test(b.art) && (await media.exists(b.art, "cover")))) &&
        Array.isArray(b.levels) &&
        b.levels.length <= 100,
    );
    let seen = new Set(),
      known = new Set(
        (await all("SELECT file FROM assets WHERE ready AND kind='lesson'")).map((a) => a.file),
      );
    const previous = b.id ? (await course(b.id)).levels.flatMap(l => l.lessons) : [];
    const levels = b.levels.map((l) => {
      valid(Array.isArray(l.lessons));
      return {
        name: str(l.name, 120),
        lessons: l.lessons.map((x) => {
          let file = str(x.file);
          valid(
            (/^lesson-(?:r2-)?[a-f0-9]{64}\.mp4$/.test(file) || bunny.videoId(file)) && !seen.has(file) && known.has(file),
            "ارفع فيديو صالح لكل درس",
          );
          seen.add(file);
          const old = previous.find(l => l.file === file)?.exam;
          const exam = x.exam === undefined ? old : academy.examDraft(x.exam,old,{str,integer,valid});
          return { title: str(x.title, 140), file, exam };
        }),
      };
    });
    const values = [title, descr, teacher, price, b.art, JSON.stringify(levels), b.published ? 1 : 0];
    if (b.id) {
      check(!(await course(b.id,true)).removed_at, "الكورس في المحذوفات",409);
      await run(
        "UPDATE courses SET title=?,descr=?,teacher=?,price=?,art=?,levels=?,published=? WHERE id=?",
        ...values,
        b.id,
      );
    } else
      await run(
        "INSERT INTO courses(title,descr,teacher,price,art,levels,published) VALUES(?,?,?,?,?,?,?)",
        ...values,
      );
    await log("حفظ كورس " + title);
    return send();
  }
  if (route === "/api/decision") {
    const status = b.approve === true ? "paid" : "rejected";
    valid(b.approve === true || b.approve === false);
    valid(
      (
        await run(
          "UPDATE orders SET status=?,note=?,reviewer=?,paid=? WHERE id=? AND status='review'",
          status,
          b.approve ? "" : str(b.note, 300),
          user.id,
          b.approve ? Date.now() : null,
          integer(b.id),
        )
      ).changes,
      "تمت مراجعة الطلب بالفعل",
    );
    const recipient = await one(
      "SELECT uid,title FROM orders JOIN courses ON courses.id=orders.cid WHERE orders.id=?",
      b.id,
    );
    await community.publish(
      user.id,
      [recipient.uid],
      b.approve ? "الكورس متاح دلوقتي" : "مراجعة التحويل",
      recipient.title + (b.approve ? "" : " · " + b.note),
    );
    await log((b.approve ? "تأكيد تحويل " : "رفض تحويل ") + b.id);
    return send();
  }
  if (route === "/api/member") {
    const target = await one("SELECT * FROM users WHERE id=? FOR UPDATE", integer(b.id));
    check(target?.role === "student" && !target.archived);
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
    await run(
      "UPDATE users SET status=?,note=? WHERE id=?",
      b.status,
      b.status === "rejected" ? str(b.note, 300) : "",
      target.id,
    );
    if (b.status === "blocked") await run("DELETE FROM sessions WHERE uid=?", target.id);
    if (b.status !== "blocked")
      await community.publish(
        user.id,
        [target.id],
        b.status === "rejected" ? "مراجعة طلب الانضمام" : "تم تفعيل حسابك",
        b.status === "rejected" ? b.note : "تقدر دلوقتي تستكشف الكورسات من حسابك.",
      );
    await log("عضو " + target.id + " ← " + b.status);
    return send();
  }

  check(owner);
  if (route === "/api/services") {
    await throttle("service:" + user.id, 10);
    return media.checkServices();
  }
  if (route === "/api/role") {
    valid(["student", "admin"].includes(b.role));
    check(
      (
        await run(
          "UPDATE users SET role=? WHERE id=? AND role!='owner' AND status='active'",
          b.role,
          integer(b.id),
        )
      ).changes,
    );
    await run("DELETE FROM sessions WHERE uid=?", b.id);
    await log("صلاحية " + b.id + " ← " + b.role);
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
    await run(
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
    await log("تعديل مواعيد التسجيل والمحتوى والروابط");
    return send();
  }
  check(false, "غير موجود", 404);
}

module.exports = async function request(req, res) {
  res.setHeader("Cache-Control", "private,no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Referrer-Policy", "no-referrer");
  try {
    const url = new URL(req.url, "http://localhost");
    const route =
        url.pathname === "/api/[endpoint]" && /^[a-z-]+$/.test(req.query?.endpoint || "")
          ? "/api/" + req.query.endpoint
          : url.pathname,
      get = req.method === "GET" || req.method === "HEAD";
    const maxBody = route === "/api/book-save" ? 1150000 : 600000;
    let b = {};
    if (!get) {
      check(req.method === "POST" && req.headers["x-aqrab"] === "1");
      if (req.headers.origin)
        check(
          req.headers.origin ===
            (process.env.PUBLIC_ORIGIN || (prod ? "https" : "http") + "://" + req.headers.host),
          "راجع عنوان الموقع",
        );
      valid(req.headers["content-type"]?.startsWith("application/json"));
      if (req.body != null) b = req.body;
      else {
        let raw = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          raw += chunk;
          valid(raw.length <= maxBody);
        }
        b = raw;
      }
      if (typeof b === "string") {
        try {
          b = JSON.parse(b);
        } catch {
          valid(false);
        }
      }
      valid(b && typeof b === "object" && !Array.isArray(b) && JSON.stringify(b).length <= maxBody);
    }
    await ready();
    if (!get && (["/api/login", "/api/signup", "/api/password", "/api/account", "/api/manage-password"].includes(route) ||
        (route === "/api/student-update" && b.action === "reset"))) {
      const ip = process.env.VERCEL
        ? req.headers["x-vercel-forwarded-for"] ||
          req.headers["x-forwarded-for"] ||
          req.socket?.remoteAddress
        : req.socket?.remoteAddress;
      await transaction(async () => {
        await throttle("ip:" + digest(String(ip)), 100);
        if (route === "/api/login" || route === "/api/signup")
          await throttle("auth:" + digest(normalize(b.phone)), 15);
        else await throttle("settings:" + digest(req.headers.cookie || ""), 30);
        if (Math.random() < 0.05) {
          await run("DELETE FROM limits WHERE expiry<?", Date.now());
          await run("DELETE FROM sessions WHERE expires<?", Date.now());
        }
      });
    }
    const data = await transaction(() => handle(req, res, url, route, get, b));
    if (Buffer.isBuffer(data?.bookImage)) {
      res.setHeader("Content-Type","image/jpeg");
      return res.end(data.bookImage);
    }
    if (data?.redirect) {
      res.statusCode = 302;
      res.setHeader("Location", data.redirect);
      return res.end();
    }
    res.end(JSON.stringify(data));
  } catch (e) {
    if (res.headersSent) return res.destroy();
    res.removeHeader("Set-Cookie");
    const duplicate = e.code === "23505";
    const code = duplicate ? 409 : e.status || 500;
    res.statusCode = code;
    const msg = duplicate
      ? "البيانات مسجلة قبل كده، راجع الرقم أو الطلب أو مرجع التحويل"
      : e.status
        ? e.message
        : "تعذّر الاتصال بقاعدة البيانات أو التخزين. راجع إعدادات السيرفر.";
    if (code >= 500)
      console.error(
        "3AQRAB",
        e.code || e.name,
        code,
        e.status === 503 ? e.message : "Check database connection, schema and media provider",
      );
    res.end(
      JSON.stringify({
        error: /(?:^|;\s*)lang=en(?:;|$)/.test(req.headers.cookie || "") ? locale.translate(msg) : msg,
      }),
    );
  }
};
