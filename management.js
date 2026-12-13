const { one, all, run } = require("./db");
const { hash, match } = require("./utils");

// SQL identifiers never come from the request.
const types = {
  course: {
    table: "courses",
    label: "كورس",
    title: "title",
    blocked:
      "EXISTS(SELECT 1 FROM orders WHERE cid=a.id) OR EXISTS(SELECT 1 FROM attempts WHERE cid=a.id)",
  },
  book: {
    table: "books",
    label: "كتاب",
    title: "title",
    blocked: "EXISTS(SELECT 1 FROM book_orders WHERE bid=a.id)",
  },
  ticket: { table: "tickets", label: "تذكرة", title: "subject" },
  notice: {
    table: "announcements",
    label: "إشعار",
    title: "title",
    scope: "scope <> 'system'",
  },
  payment: {
    table: "orders",
    label: "دفعة",
    title: "(SELECT title FROM courses WHERE id=a.cid)",
    settled: ["paid", "rejected"],
    blocked: "true",
  },
  shipment: {
    table: "book_orders",
    label: "طلب كتاب",
    title: "title",
    settled: ["cancelled", "returned", "delivered"],
    blocked: "true",
  },
};
const migration = Object.values(types)
  .map(
    ({ table }) =>
      `ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS removed_at BIGINT`,
  )
  .join(";");
async function trash() {
  const sql = Object.entries(types).map(
    ([kind, { table, title, scope, blocked }]) =>
      `SELECT '${kind}' AS kind,id,${title} AS title,removed_at,NOT (${blocked || "false"}) AS purge FROM ${table} a WHERE removed_at IS NOT NULL AND ${scope || "true"}`,
  );
  sql.push(
    `SELECT 'student',id,name,NULL::bigint,false FROM users WHERE archived AND role='student'`,
  );
  return {
    trash: await all(
      sql.join(" UNION ALL ") + " ORDER BY removed_at DESC NULLS LAST, id DESC",
    ),
  };
}
async function reset({ user, b, check, route, password, normalize, sid, log }) {
  const phone = normalize(b.phone),
    next = password(b.password),
    old = password(b.old);
  // Take both account locks in a consistent order before rechecking the actor and session.
  const locked = await all(
    "SELECT id,phone,hash,role,status FROM users WHERE NOT archived AND (id=? OR phone=?) ORDER BY id FOR UPDATE",
    user.id,
    phone,
  );
  const actor = locked.find((u) => u.id === user.id);
  check(
    actor?.role === "owner" &&
      actor.status === "active" &&
      (await one(
        "SELECT 1 FROM sessions WHERE uid=? AND hash=? AND expires>?",
        user.id,
        sid,
        Date.now(),
      )),
  );
  check(match(old, actor.hash), "كلمة مرور حسابك الحالي غير صحيحة");
  const target = locked.find((u) => u.phone === phone);
  check(
    target && ["owner", "admin", "student"].includes(target.role),
    "الحساب غير موجود",
    404,
  );
  if (route === "/api/student-update")
    check(target.role === "student", "الطالب مش موجود", 404);
  if (b.target != null)
    check(target.id === b.target, "بيانات الحساب اتغيرت، حدّث الصفحة", 409);
  await run("UPDATE users SET hash=? WHERE id=?", hash(next), target.id);
  await run("DELETE FROM sessions WHERE uid=? AND hash<>?", target.id, sid);
  await log("تغيير كلمة مرور حساب #" + target.id + " · " + target.role);
  if (target.id !== actor.id)
    await require("./community").publish(
      actor.id,
      [target.id],
      "تغيير كلمة المرور",
      "تم تغيير كلمة مرورك من لوحة الإدارة. تواصل مع الإدارة لو مش متوقع التغيير.",
    );
  return { ok: true };
}
async function edit({ b, user, check, str, valid, normalize }, item) {
  switch (b.kind) {
    case "ticket":
      if (b.question !== undefined) {
        const update = await run(
          "UPDATE tickets SET question=? WHERE id=? AND initiator=?",
          str(b.question, 2000),
          item.id,
          user.id,
        );
        check(update.changes);
      }
      await run(
        "UPDATE tickets SET subject=?,updated=floor(extract(epoch from now()))::bigint WHERE id=?",
        str(b.subject, 110),
        item.id,
      );
      break;
    case "notice":
      await run(
        "UPDATE announcements SET title=?,body=? WHERE id=?",
        str(b.title, 110),
        str(b.body, 2400),
        item.id,
      );
      break;
    case "payment":
      await run(
        "UPDATE orders SET note=? WHERE id=?",
        str(b.note, 400, 0),
        item.id,
      );
      break;
    case "shipment": {
      const phone = normalize(b.phone);
      valid(
        /^(01[0125]\d{8}|\+[1-9]\d{7,14})$/.test(phone),
        "راجع رقم الموبايل وكود الدولة",
      );
      await run(
        `UPDATE book_orders SET recipient=?,phone=?,province=?,city=?,address=?,carrier=?,tracking=?,updated=? WHERE id=?`,
        str(b.recipient, 100, 2),
        phone,
        str(b.province, 85, 2),
        str(b.city, 100, 2),
        str(b.address, 400, 6),
        str(b.carrier || "", 100, 0),
        str(b.tracking || "", 100, 0),
        Date.now(),
        item.id,
      );
      break;
    }
    default:
      valid(false);
  }
}
async function purge(kind, table, id, check) {
  if (kind === "course") {
    await run("DELETE FROM notes WHERE cid=?", id);
    await run("DELETE FROM progress WHERE cid=?", id);
    await run("DELETE FROM bookmarks WHERE cid=?", id);
  } else if (kind === "ticket")
    await run("DELETE FROM replies WHERE tid=?", id);
  else if (kind === "notice") await run("DELETE FROM inbox WHERE notice=?", id);
  else check(kind === "book");
  await run(`DELETE FROM ${table} WHERE id=? AND removed_at IS NOT NULL`, id);
}
async function action(ctx) {
  const { route, b, owner, staff, check, valid, integer, log } = ctx;
  check(staff && owner);
  if (route === "/api/manage-password" || route === "/api/student-update")
    return reset(ctx);
  if (route === "/api/manage-name") {
    const changed = await run(
      "UPDATE users SET name=?,name_en=? WHERE id=? AND NOT archived AND role IN ('owner','admin')",
      ctx.str(b.name, 80, 2),
      ctx.str(b.name_en || "", 80, 0),
      integer(b.id),
    );
    check(changed.changes, "الحساب غير موجود", 404);
    await log("تعديل اسم عضو إدارة #" + b.id);
    return { ok: true };
  }
  const op = route.slice("/api/manage-".length),
    id = integer(b.id);
  valid(["remove", "restore", "purge", "edit"].includes(op));
  if (op !== "edit") valid(b.confirm === true, "أكّد العملية الأول");
  if (b.kind === "student" && op === "restore") {
    check(
      (
        await run(
          "UPDATE users SET archived=false WHERE role='student' AND archived AND id=?",
          id,
        )
      ).changes,
      "الحساب غير موجود",
      404,
    );
    await log("استعادة حساب طالب موقوف #" + id);
    return { ok: true };
  }
  valid(typeof b.kind === "string" && Object.hasOwn(types, b.kind));
  const { table, label, scope, settled, blocked } = types[b.kind];
  const item = await one(
    `SELECT id,removed_at${settled ? ",status" : ""} FROM ${table} WHERE id=? AND ${scope || "true"} FOR UPDATE`,
    id,
  );
  check(item, "العنصر غير موجود", 404);
  const archived = ["restore", "purge"].includes(op);
  check(
    archived === (item.removed_at != null),
    "حالة العنصر اتغيّرت، حدّث الصفحة",
    409,
  );
  if (op === "edit") await edit(ctx, item);
  else if (op === "purge") {
    if (blocked)
      check(
        !(await one(
          `SELECT 1 FROM ${table} a WHERE a.id=? AND (${blocked})`,
          id,
        )),
        "السجلات المرتبطة بطلبات أو درجات محفوظة ولا يمكن حذفها نهائيًا",
        409,
      );
    await purge(b.kind, table, id, check);
  } else {
    if (op === "remove" && settled)
      check(settled.includes(item.status), "أكمل مراجعة الطلب قبل أرشفته", 409);
    await run(
      `UPDATE ${table} SET removed_at=?${b.kind === "book" ? ", revision=revision+1" : ""} WHERE id=?`,
      op === "restore" ? null : Date.now(),
      id,
    );
  }
  const msg = {
    edit: "تعديل",
    remove: "نقل للمحذوفات",
    restore: "استعادة",
    purge: "حذف نهائي",
  };
  await log(msg[op] + " · " + label + " #" + id);
  return { ok: true };
}
module.exports = { migration, trash, action };
