const { db, one, run, all, owners, match, hash, token } = require("./db");
function tx(fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
tx(() => {
  for (const [table, col, type] of [
    ["users", "name_en", "TEXT DEFAULT ''"],
    ["users", "bio", "TEXT DEFAULT ''"],
    ["users", "avatar", "TEXT DEFAULT ''"],
    ["tickets", "closed", "INTEGER DEFAULT 0"],
    ["tickets", "subject", "TEXT DEFAULT ''"],
    ["tickets", "updated", "INTEGER DEFAULT 0"],
    ["tickets", "initiator", "INTEGER"],
    ["tickets", "assigned", "INTEGER"],
  ]) {
    if (!all("PRAGMA table_info(" + table + ")").some((c) => c.name === col))
      db.exec("ALTER TABLE " + table + " ADD COLUMN " + col + " " + type);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY);
 CREATE TABLE IF NOT EXISTS announcements(id INTEGER PRIMARY KEY,actor INTEGER REFERENCES users,title TEXT NOT NULL,body TEXT NOT NULL,scope TEXT,caption TEXT,created INTEGER DEFAULT(unixepoch()));
 CREATE TABLE IF NOT EXISTS inbox(uid INTEGER REFERENCES users,notice INTEGER REFERENCES announcements,seen INTEGER,PRIMARY KEY(uid,notice));
 CREATE INDEX IF NOT EXISTS notice_index ON inbox(notice);
 CREATE TABLE IF NOT EXISTS groups_list(id INTEGER PRIMARY KEY,name TEXT UNIQUE,ids TEXT,actor INTEGER REFERENCES users);
 CREATE TABLE IF NOT EXISTS replies(id INTEGER PRIMARY KEY,tid INTEGER REFERENCES tickets,actor INTEGER REFERENCES users,body TEXT,created INTEGER DEFAULT(unixepoch()));
 CREATE INDEX IF NOT EXISTS reply_index ON replies(tid);
 CREATE TABLE IF NOT EXISTS bookmarks(uid INTEGER REFERENCES users,cid INTEGER REFERENCES courses,PRIMARY KEY(uid,cid));
 CREATE TABLE IF NOT EXISTS notes(uid INTEGER REFERENCES users,cid INTEGER REFERENCES courses,lesson TEXT,body TEXT,updated INTEGER DEFAULT(unixepoch()),PRIMARY KEY(uid,cid,lesson));
 `);
  if (!one("SELECT 1 FROM migrations WHERE name='tickets-v4'")) {
    run("UPDATE tickets SET initiator=uid,updated=created");
    run("INSERT INTO replies(tid,body,created) SELECT id,answer,created FROM tickets WHERE answer!=''");
    run("INSERT INTO migrations VALUES('tickets-v4')");
  }
});
function publish(actor, ids, title, body, scope = "system", caption = "") {
  const id = run(
    "INSERT INTO announcements(actor,title,body,scope,caption) VALUES(?,?,?,?,?)",
    actor,
    title,
    body,
    scope,
    caption,
  ).lastInsertRowid;
  const add = db.prepare("INSERT INTO inbox(uid,notice) VALUES(?,?)");
  for (const uid of new Set(ids)) add.run(uid, id);
  return id;
}
function inbox(uid) {
  return all(
    "SELECT n.id,n.title,n.body,n.created,n.scope,i.seen FROM inbox i JOIN announcements n ON n.id=i.notice WHERE i.uid=? ORDER BY n.id DESC",
    uid,
  );
}
function tickets(uid) {
  let list = all(
    "SELECT t.*,u.name,u.name_en FROM tickets t JOIN users u ON u.id=t.uid " +
      (uid ? "WHERE t.uid=? " : "") +
      "ORDER BY t.updated DESC,t.id DESC",
    ...(uid ? [uid] : []),
  );
  const messages = all(
    "SELECT r.*,u.name,u.name_en FROM replies r LEFT JOIN users u ON r.actor=u.id JOIN tickets t ON t.id=r.tid " +
      (uid ? "WHERE t.uid=? " : "") +
      "ORDER BY r.id",
    ...(uid ? [uid] : []),
  );
  const by = Object.groupBy(messages, (m) => m.tid);
  return list.map((t) => ({ ...t, messages: by[t.id] || [] }));
}
function memberInfo(u) {
  return {
    tickets: tickets(u.id),
    inbox: inbox(u.id),
    bookmarks: all("SELECT cid FROM bookmarks WHERE uid=?", u.id).map((x) => x.cid),
    notes: all("SELECT * FROM notes WHERE uid=? ORDER BY updated DESC", u.id),
    devices: one("SELECT COUNT(*) AS n FROM sessions WHERE uid=? AND expires>?", u.id, Date.now()).n,
  };
}
function staffInfo() {
  return {
    tickets: tickets(),
    groups: all("SELECT * FROM groups_list ORDER BY id DESC").map((g) => ({
      ...g,
      ids: JSON.parse(g.ids),
    })),
    sent: all(
      "SELECT n.*,u.name,u.name_en,COUNT(i.uid) AS total,COUNT(i.seen) AS seen FROM announcements n JOIN users u ON n.actor=u.id JOIN inbox i ON i.notice=n.id WHERE n.scope!='system' GROUP BY n.id ORDER BY n.id DESC LIMIT 150",
    ),
    enrollments: all("SELECT uid,cid FROM orders WHERE status='paid'"),
  };
}
function action({
  route,
  user: u,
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
}) {
  const id = u.id;
  function recipients(ids) {
    valid(Array.isArray(ids) && ids.length > 0 && ids.length <= 10000, "اختار مستلم واحد على الأقل");
    const set = new Set(ids.map((x) => integer(x)));
    const good = all("SELECT id FROM users WHERE status!='blocked'")
      .filter((x) => set.has(x.id))
      .map((x) => x.id);
    valid(good.length === set.size, "راجع قائمة المستلمين");
    return good;
  }
  function verify() {
    throttle("pw" + id);
    check(
      typeof b.old === "string" &&
        b.old.length <= 128 &&
        match(b.old, one("SELECT hash FROM users WHERE id=?", id).hash),
      "كلمة المرور الحالية غير صحيحة",
    );
  }
  switch (route) {
    case "/api/account": {
      const name = str(b.name, 80, 2),
        nameEn = str(b.name_en || "", 80, 0),
        bio = str(b.bio || "", 240, 0),
        email = str(b.email || "", 160, 0) || null;
      const phone = normalize(b.phone || u.phone);
      valid(email ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) : owner, "راجع البريد الإلكتروني");
      if (phone !== u.phone || email !== u.email) {
        verify();
        if (phone !== u.phone) {
          check(!owner);
          valid(
            /^(01[0125]\d{8}|\+[1-9]\d{7,14})$/.test(phone) && !owners.includes(phone),
            "راجع رقم الموبايل وكود الدولة",
          );
        }
      }
      return tx(() => {
        run(
          "UPDATE users SET name=?,name_en=?,email=?,phone=?,bio=? WHERE id=?",
          name,
          nameEn,
          email,
          phone,
          bio,
          id,
        );
        if (phone !== u.phone || email !== u.email)
          run("DELETE FROM sessions WHERE uid=? AND hash<>?", id, sid);
        log("تحديث الملف الشخصي");
        return { ok: true };
      });
    }
    case "/api/other-sessions":
      run("DELETE FROM sessions WHERE uid=? AND hash<>?", id, sid);
      return { ok: true };
    case "/api/read": {
      if (b.all === true) run("UPDATE inbox SET seen=unixepoch() WHERE uid=? AND seen IS NULL", id);
      else
        check(
          run(
            "UPDATE inbox SET seen=COALESCE(seen,unixepoch()) WHERE uid=? AND notice=?",
            id,
            integer(b.id),
          ).changes,
        );
      return inbox(id);
    }
    case "/api/bookmark": {
      let c = course(b.id);
      check(c.published || owned(u, b.id));
      if (b.save === true) run("INSERT OR IGNORE INTO bookmarks VALUES(?,?)", id, c.id);
      else run("DELETE FROM bookmarks WHERE uid=? AND cid=?", id, c.id);
      return { ok: true };
    }
    case "/api/note": {
      const c = course(b.cid);
      check(owned(u, c.id) && lesson(c, b.file));
      let text = str(b.body, 4000, 0);
      if (text)
        run("INSERT OR REPLACE INTO notes(uid,cid,lesson,body) VALUES(?,?,?,?)", id, c.id, b.file, text);
      else run("DELETE FROM notes WHERE uid=? AND cid=? AND lesson=?", id, c.id, b.file);
      return { ok: true };
    }
    case "/api/ticket": {
      throttle("ticket" + id, 12);
      const uid = b.uid ? integer(b.uid) : id;
      check(uid === id || staff);
      valid(one("SELECT id FROM users WHERE id=? AND status!='blocked'", uid));
      return tx(() => {
        let question = str(b.question, 2000),
          subject = str(b.subject || "الدعم الفني", 110);
        const tid = run(
          "INSERT INTO tickets(uid,question,subject,initiator,updated,assigned) VALUES(?,?,?,?,unixepoch(),?)",
          uid,
          question,
          subject,
          id,
          uid === id ? null : id,
        ).lastInsertRowid;
        if (uid !== id) publish(id, [uid], "تذكرة جديدة", subject);
        else
          publish(
            id,
            all(
              "SELECT id FROM users WHERE role IN ('owner','admin') AND status='active' AND id<>?",
              id,
            ).map((x) => x.id),
            "تذكرة دعم جديدة",
            subject,
          );
        log("تذكرة #" + tid);
        return { id: tid };
      });
    }
    case "/api/reply":
    case "/api/ticket-status":
    case "/api/assign": {
      let t = one("SELECT * FROM tickets WHERE id=?", integer(b.id));
      check(t && (staff || t.uid === id));
      return tx(() => {
        let text;
        if (route === "/api/reply") {
          valid(!t.closed, "افتح التذكرة الأول");
          throttle("reply" + id, 60);
          const body = str(b.answer, 2000);
          run("INSERT INTO replies(tid,actor,body) VALUES(?,?,?)", t.id, id, body);
          run(
            "UPDATE tickets SET updated=unixepoch(),answer=? WHERE id=?",
            staff && id !== t.uid ? body : "",
            t.id,
          );
          text = "رد جديد على التذكرة";
        } else if (route === "/api/assign") {
          check(staff);
          valid(
            !b.uid ||
              one(
                "SELECT 1 FROM users WHERE id=? AND role!='student' AND status='active'",
                integer(b.uid),
              ),
          );
          run("UPDATE tickets SET assigned=? WHERE id=?", b.uid || null, t.id);
          log("تعيين مسؤول للتذكرة #" + t.id);
          return { ok: true };
        } else {
          valid(typeof b.closed === "boolean");
          run("UPDATE tickets SET closed=?,updated=unixepoch() WHERE id=?", +b.closed, t.id);
          text = b.closed ? "تم إغلاق التذكرة" : "تم فتح التذكرة";
        }
        const to =
          id !== t.uid
            ? [t.uid]
            : all("SELECT id FROM users WHERE role!='student' AND status='active' AND id<>?", id).map(
                (x) => x.id,
              );
        if (to.length) publish(id, to, text, t.subject + " #" + t.id);
        log(text + " #" + t.id);
        return { ok: true };
      });
    }
    case "/api/group": {
      check(staff);
      const name = str(b.name, 70),
        ids = JSON.stringify(recipients(b.ids));
      if (b.id)
        valid(run("UPDATE groups_list SET name=?,ids=? WHERE id=?", name, ids, integer(b.id)).changes);
      else run("INSERT INTO groups_list(name,ids,actor) VALUES(?,?,?)", name, ids, id);
      log("حفظ مجموعة " + name);
      return { ok: true };
    }
    case "/api/remove-group":
      check(staff);
      valid(run("DELETE FROM groups_list WHERE id=?", integer(b.id)).changes);
      log("إزالة مجموعة #" + b.id);
      return { ok: true };
    case "/api/announce": {
      check(staff);
      throttle("send" + id, 40);
      const scope = b.scope;
      let ids,
        caption = "";
      if (scope === "all") {
        ids = all("SELECT id FROM users WHERE status!='blocked'").map((x) => x.id);
      } else if (scope === "course") {
        let c = course(b.cid);
        caption = c.title;
        ids = all(
          "SELECT uid FROM orders JOIN users u ON u.id=orders.uid WHERE orders.status='paid' AND u.status='active' AND cid=?",
          c.id,
        ).map((x) => x.uid);
      } else if (scope === "group") {
        let group = one("SELECT * FROM groups_list WHERE id=?", integer(b.group));
        valid(group);
        caption = group.name;
        ids = JSON.parse(group.ids).filter((uid) =>
          one("SELECT 1 FROM users WHERE id=? AND status!='blocked'", uid),
        );
      } else if (scope === "selected") {
        ids = recipients(b.ids);
        caption = ids.length === 1 ? one("SELECT name FROM users WHERE id=?", ids[0]).name : "";
      } else valid(false);
      valid(ids.length > 0, "مفيش مستلمين متاحين");
      if (b.count != null) valid(b.count === ids.length, "عدد المستلمين اتغير، حدّث الصفحة");
      return tx(() => {
        const notice = publish(id, ids, str(b.title, 110), str(b.body, 2400), scope, caption);
        log("إرسال إشعار #" + notice + " · " + ids.length);
        return { id: notice, count: ids.length };
      });
    }
    case "/api/create-user": {
      check(owner);
      const phone = normalize(b.phone),
        email = str(b.email, 160);
      valid(
        /^(01[0125]\d{8}|\+[1-9]\d{7,14})$/.test(phone) && !owners.includes(phone),
        "راجع رقم الموبايل وكود الدولة",
      );
      valid(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "راجع البريد الإلكتروني");
      const pwd = token().slice(0, 18),
        role = b.role === "admin" ? "admin" : "student";
      const uid = run(
        "INSERT INTO users(name,email,phone,hash,role,status) VALUES(?,?,?,?,?,'active')",
        str(b.name, 80, 2),
        email,
        phone,
        hash(pwd),
        role,
      ).lastInsertRowid;
      log("إضافة حساب #" + uid);
      return { pwd };
    }
  }
}
module.exports = { action, memberInfo, staffInfo, inbox, publish };
