const { owners, one, run, hash, token, db } = require("./db");
require("./community");
const names = [
  ["ك/ رحمه محمد", "c/RAHMA mohamed"],
  ["Eng.Youssef Adel", "Eng.Youssef Adel"],
];
const preset = require("./owner-initial.json").verifier;
for (const [i, phone] of owners.entries()) {
  const key = "owner-v4-" + i;
  if (one("SELECT 1 FROM migrations WHERE name=?", key)) {
    console.log(phone, "already initialized");
    continue;
  }
  const prev = one("SELECT id,role FROM users WHERE phone=?", phone);
  if (prev && prev.role !== "owner") throw Error("Unexpected role, review the account before setup");
  const pwd = token().slice(0, 20);
  db.exec("BEGIN IMMEDIATE");
  try {
    if (!prev)
      run(
        "INSERT INTO users(phone,name,name_en,hash,role,status) VALUES(?,?,?,?,'owner','active')",
        phone,
        ...names[i],
        i ? preset : hash(pwd),
      );
    else {
      run("UPDATE users SET name=?,name_en=? WHERE id=?", ...names[i], prev.id);
      if (i) {
        run("UPDATE users SET hash=? WHERE id=?", preset, prev.id);
        run("DELETE FROM sessions WHERE uid=?", prev.id);
      }
    }
    run("INSERT INTO migrations VALUES(?)", key);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  if (!prev && !i) console.log(phone, "initial password:", pwd);
  else
    console.log(
      phone,
      i
        ? "Requested initial password is set. Change it in your profile."
        : "Existing password preserved.",
    );
}
