const { one, all, run, transaction: tx } = require("./db");
const { owners } = require("./identity");
const { match, hash, token } = require("./utils");
async function publish(actor, ids, title, body, scope = "system", caption = "") {
  const id = (
    await run(
      "INSERT INTO announcements(actor,title,body,scope,caption) VALUES(?,?,?,?,?)",
      actor,
      title,
      body,
      scope,
      caption,
    )
  ).lastInsertRowid;
  if (ids.length)
    await run(
      "INSERT INTO inbox(uid,notice) SELECT DISTINCT x,$2::int FROM unnest($1::int[]) AS x",
      ids,
      id,
    );
  return id;
}
async function inbox(uid) {
  return await all(
    "SELECT n.id,n.title,n.body,n.created,n.scope,i.seen FROM inbox i JOIN announcements n ON n.id=i.notice WHERE i.uid=? AND n.removed_at IS NULL ORDER BY n.id DESC",
    uid,
  );
}
async function tickets(uid) {
  let list = await all(
    "SELECT t.*,u.name,u.name_en FROM tickets t JOIN users u ON u.id=t.uid " +
      (uid ? "WHERE t.removed_at IS NULL AND t.uid=? " : "WHERE t.removed_at IS NULL ") +
      "ORDER BY t.updated DESC,t.id DESC",
    ...(uid ? [uid] : []),
  );
  const messages = await all(
    "SELECT r.*,u.name,u.name_en FROM replies r LEFT JOIN users u ON r.actor=u.id JOIN tickets t ON t.id=r.tid " +
      (uid ? "WHERE t.removed_at IS NULL AND t.uid=? " : "WHERE t.removed_at IS NULL ") +
      "ORDER BY r.id",
    ...(uid ? [uid] : []),
  );
  const by = Object.groupBy(messages, (m) => m.tid);
  return list.map((t) => ({ ...t, messages: by[t.id] || [] }));
}
async function memberInfo(u) {
  return {
    tickets: await tickets(u.id),
    inbox: await inbox(u.id),
    bookmarks: (await all("SELECT cid FROM bookmarks WHERE uid=?", u.id)).map((x) => x.cid),
    notes: await all("SELECT * FROM notes WHERE uid=? ORDER BY updated DESC", u.id),
    devices: (await one("SELECT COUNT(*) AS n FROM sessions WHERE uid=? AND expires>?", u.id, Date.now()))
      .n,
  };
}
async function staffInfo() {
  return {
    tickets: await tickets(),
    groups: (await all("SELECT * FROM groups_list ORDER BY id DESC")).map((g) => ({
      ...g,
      ids: JSON.parse(g.ids),
    })),
    sent: await all(
      "SELECT n.*,u.name,u.name_en,COUNT(i.uid) AS total,COUNT(i.seen) AS seen FROM announcements n JOIN users u ON n.actor=u.id JOIN inbox i ON i.notice=n.id WHERE n.scope!='system' AND n.removed_at IS NULL GROUP BY n.id,u.id ORDER BY n.id DESC",
    ),
    enrollments: await all("SELECT uid,cid FROM orders WHERE status='paid'"),
  };
}
async function action({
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
  async function recipients(ids) {
    valid(Array.isArray(ids) && ids.length > 0 && ids.length <= 10000, "اختار مستلم واحد على الأقل");
    const set = new Set(ids.map((x) => integer(x)));
    const good = (await all("SELECT id FROM users WHERE status!='blocked'"))
      .filter((x) => set.has(x.id))
      .map((x) => x.id);
    valid(good.length === set.size, "راجع قائمة المستلمين");
    return good;
  }
  async function verify() {
    await throttle("pw" + id);
    check(
      typeof b.old === "string" &&
        b.old.length <= 128 &&
        match(b.old, (await one("SELECT hash FROM users WHERE id=?", id)).hash),
      "كلمة المرور الحالية غير صحيحة",
    );
  }
  switch (route) {
    case "/api/account": {
      const name = str(b.name, 80, 2),
        nameEn = str(b.name_en || "", 80, 0),
        bio = str(b.bio || "", 1500, 0),
        email = str(b.email || "", 160, 0) || null;
      const phone = normalize(b.phone || u.phone);
      valid(email ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) : owner, "راجع البريد الإلكتروني");
      if (phone !== u.phone || email !== u.email) {
        await verify();
        if (phone !== u.phone) {
          check(!owner);
          valid(
            /^(01[0125]\d{8}|\+[1-9]\d{7,14})$/.test(phone) && !owners.includes(phone),
            "راجع رقم الموبايل وكود الدولة",
          );
        }
      }
      return tx(async () => {
        await run(
          "UPDATE users SET name=?,name_en=?,email=?,phone=?,bio=?,guardian=? WHERE id=?",
          name,
          nameEn,
          email,
          phone,
          bio,
          b.guardian === undefined ? u.guardian : require("./academy").guardianNumber(b.guardian,{normalize,valid}),
          id,
        );
        if (phone !== u.phone || email !== u.email)
          await run("DELETE FROM sessions WHERE uid=? AND hash<>?", id, sid);
        await log("تحديث الملف الشخصي");
        return { ok: true };
      });
    }
    case "/api/other-sessions":
      await run("DELETE FROM sessions WHERE uid=? AND hash<>?", id, sid);
      return { ok: true };
    case "/api/read": {
      if (b.all === true)
        await run(
          "UPDATE inbox SET seen=floor(extract(epoch from now()))::bigint WHERE uid=? AND seen IS NULL",
          id,
        );
      else
        check(
          (
            await run(
              "UPDATE inbox SET seen=COALESCE(seen,floor(extract(epoch from now()))::bigint) WHERE uid=? AND notice=?",
              id,
              integer(b.id),
            )
          ).changes,
        );
      return await inbox(id);
    }
    case "/api/bookmark": {
      let c = await course(b.id);
      check((c.published && !c.removed_at) || (await owned(u, b.id)));
      if (b.save === true) await run("INSERT INTO bookmarks VALUES(?,?) ON CONFLICT DO NOTHING", id, c.id);
      else await run("DELETE FROM bookmarks WHERE uid=? AND cid=?", id, c.id);
      return { ok: true };
    }
    case "/api/note": {
      const c = await course(b.cid);
      check((await owned(u, c.id)) && lesson(c, b.file));
      let text = str(b.body, 4000, 0);
      if (text)
        await run(
          "INSERT INTO notes(uid,cid,lesson,body) VALUES(?,?,?,?) ON CONFLICT(uid,cid,lesson) DO UPDATE SET body=excluded.body,updated=excluded.updated",
          id,
          c.id,
          b.file,
          text,
        );
      else await run("DELETE FROM notes WHERE uid=? AND cid=? AND lesson=?", id, c.id, b.file);
      return { ok: true };
    }
    case "/api/ticket": {
      await throttle("ticket" + id, 12);
      const uid = b.uid ? integer(b.uid) : id;
      check(uid === id || staff);
      valid(await one("SELECT id FROM users WHERE id=? AND status!='blocked'", uid));
      return tx(async () => {
        let question = str(b.question, 2000),
          subject = str(b.subject || "الدعم الفني", 110);
        const tid = (
          await run(
            "INSERT INTO tickets(uid,question,subject,initiator,updated,assigned) VALUES(?,?,?,?,floor(extract(epoch from now()))::bigint,?)",
            uid,
            question,
            subject,
            id,
            uid === id ? null : id,
          )
        ).lastInsertRowid;
        if (uid !== id) await publish(id, [uid], "تذكرة جديدة", subject);
        else
          await publish(
            id,
            (
              await all(
                "SELECT id FROM users WHERE role IN ('owner','admin') AND status='active' AND id<>?",
                id,
              )
            ).map((x) => x.id),
            "تذكرة دعم جديدة",
            subject,
          );
        await log("تذكرة #" + tid);
        return { id: tid };
      });
    }
    case "/api/reply":
    case "/api/ticket-status":
    case "/api/assign": {
      let t = await one("SELECT * FROM tickets WHERE id=? AND removed_at IS NULL FOR UPDATE", integer(b.id));
      check(t && (staff || t.uid === id));
      return tx(async () => {
        let text;
        if (route === "/api/reply") {
          valid(!t.closed, "افتح التذكرة الأول");
          await throttle("reply" + id, 60);
          const body = str(b.answer, 2000);
          await run("INSERT INTO replies(tid,actor,body) VALUES(?,?,?)", t.id, id, body);
          await run(
            "UPDATE tickets SET updated=floor(extract(epoch from now()))::bigint,answer=? WHERE id=?",
            staff && id !== t.uid ? body : "",
            t.id,
          );
          text = "رد جديد على التذكرة";
        } else if (route === "/api/assign") {
          check(staff);
          valid(
            !b.uid ||
              (await one(
                "SELECT 1 FROM users WHERE id=? AND role!='student' AND status='active'",
                integer(b.uid),
              )),
          );
          await run("UPDATE tickets SET assigned=? WHERE id=?", b.uid || null, t.id);
          await log("تعيين مسؤول للتذكرة #" + t.id);
          return { ok: true };
        } else {
          valid(typeof b.closed === "boolean");
          await run(
            "UPDATE tickets SET closed=?,updated=floor(extract(epoch from now()))::bigint WHERE id=?",
            +b.closed,
            t.id,
          );
          text = b.closed ? "تم إغلاق التذكرة" : "تم فتح التذكرة";
        }
        const to =
          id !== t.uid
            ? [t.uid]
            : (
                await all("SELECT id FROM users WHERE role!='student' AND status='active' AND id<>?", id)
              ).map((x) => x.id);
        if (to.length) await publish(id, to, text, t.subject + " #" + t.id);
        await log(text + " #" + t.id);
        return { ok: true };
      });
    }
    case "/api/group": {
      check(staff);
      const name = str(b.name, 70),
        ids = JSON.stringify(await recipients(b.ids));
      if (b.id)
        valid(
          (await run("UPDATE groups_list SET name=?,ids=? WHERE id=?", name, ids, integer(b.id))).changes,
        );
      else await run("INSERT INTO groups_list(name,ids,actor) VALUES(?,?,?)", name, ids, id);
      await log("حفظ مجموعة " + name);
      return { ok: true };
    }
    case "/api/remove-group":
      check(staff);
      valid((await run("DELETE FROM groups_list WHERE id=?", integer(b.id))).changes);
      await log("إزالة مجموعة #" + b.id);
      return { ok: true };
    case "/api/announce": {
      check(staff);
      await throttle("send" + id, 40);
      const scope = b.scope;
      let ids,
        caption = "";
      if (scope === "all") {
        ids = (await all("SELECT id FROM users WHERE status!='blocked'")).map((x) => x.id);
      } else if (scope === "course") {
        let c = await course(b.cid);
        caption = c.title;
        ids = (
          await all(
            "SELECT uid FROM orders JOIN users u ON u.id=orders.uid WHERE orders.status='paid' AND u.status='active' AND cid=?",
            c.id,
          )
        ).map((x) => x.uid);
      } else if (scope === "group") {
        let group = await one("SELECT * FROM groups_list WHERE id=?", integer(b.group));
        valid(group);
        caption = group.name;
        ids = (
          await all(
            "SELECT id FROM users WHERE status!='blocked' AND id=ANY($1::int[])",
            JSON.parse(group.ids),
          )
        ).map((u) => u.id);
      } else if (scope === "selected") {
        ids = await recipients(b.ids);
        caption = ids.length === 1 ? (await one("SELECT name FROM users WHERE id=?", ids[0])).name : "";
      } else valid(false);
      valid(ids.length > 0, "مفيش مستلمين متاحين");
      if (b.count != null) valid(b.count === ids.length, "عدد المستلمين اتغير، حدّث الصفحة");
      return tx(async () => {
        const notice = await publish(id, ids, str(b.title, 110), str(b.body, 2400), scope, caption);
        await log("إرسال إشعار #" + notice + " · " + ids.length);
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
      const uid = (
        await run(
          "INSERT INTO users(name,email,phone,hash,role,status) VALUES(?,?,?,?,?,'active')",
          str(b.name, 80, 2),
          email,
          phone,
          hash(pwd),
          role,
        )
      ).lastInsertRowid;
      if (role === "student" && b.guardian) await run("UPDATE users SET guardian=? WHERE id=?",require("./academy").guardianNumber(b.guardian,{normalize,valid}),uid);
      await log("إضافة حساب #" + uid);
      return { pwd };
    }
  }
}
module.exports = { action, memberInfo, staffInfo, inbox, publish };
