const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { test, after, before } = require("node:test"),
  assert = require("node:assert/strict");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "aqrab-test-"));
process.env.DATA_DIR = temp;
process.env.NODE_ENV = "test";
delete process.env.PUBLIC_ORIGIN;
const { db, one, run, hash, owners, match, token } = require("../db");
const password = token().slice(0, 15),
  phones = [...owners, "01100000001", "01100000002", "01100000003"];
let server;
let base;
before(async () => {
  seedV3();
  setup();
  server = require("../server");
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + server.address().port + "/api/";
});
after(async () => {
  if (server) await new Promise((r) => server.close(r));
  db.close();
  fs.rmSync(temp, { recursive: true });
});
function client() {
  let cookie = "";
  return async (url, b, status = 200, headers = {}) => {
    let bin = Buffer.isBuffer(b);
    let r = await fetch(base + url, {
      method: b ? "POST" : "GET",
      headers: {
        cookie,
        "x-aqrab": "1",
        "content-type": bin ? "application/octet-stream" : "application/json",
        ...headers,
      },
      body: !b ? undefined : bin ? b : JSON.stringify(b),
    });
    if (r.headers.get("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
    let data = r.headers.get("content-type")?.includes("json") ? await r.json() : await r.arrayBuffer();
    assert.equal(r.status, status, url + " " + JSON.stringify(data).slice(0, 120));
    return data;
  };
}

function setup() {
  require("node:child_process").execFileSync(process.execPath, [path.join(__dirname, "../owners.js")]);
}
function seedV3() {
  const h = hash(password);
  phones.forEach((phone, i) =>
    run(
      "INSERT INTO users(name,phone,role,status,hash) VALUES(?,?,?,?,?)",
      "Before",
      phone,
      i < 2 ? "owner" : "student",
      i === 4 ? "blocked" : "active",
      h,
    ),
  );
  run("INSERT INTO tickets(uid,question,answer) VALUES(3,'Legacy question','Legacy answer')");
  run("INSERT INTO orders(uid,cid,status,price) VALUES(3,1,'paid',80)");
  run("INSERT INTO sessions VALUES('session-before-v4',2,?)", Date.now() + 3600000);
  run(
    "UPDATE courses SET levels=? WHERE id=1",
    JSON.stringify([{ name: "Level 1", lessons: [{ title: "Lesson", file: "demo.mp4" }] }]),
  );
}
async function login(index, pw = password) {
  const c = client();
  await c("login", { phone: phones[index], password: pw });
  return c;
}
test("V3 migration preserves owner 1, rotates owner 2 once, and retains old replies", async () => {
  const first = one("SELECT * FROM users WHERE id=1"),
    second = one("SELECT * FROM users WHERE id=2");
  assert.ok(match(password, first.hash));
  assert.equal(first.name, "ك/ رحمه محمد");
  assert.equal(first.name_en, "c/RAHMA mohamed");
  assert.equal(second.name, "Eng.Youssef Adel");
  assert.ok(second.hash === require("../owner-initial.json").verifier);
  assert.equal(one("SELECT COUNT(*) AS n FROM sessions WHERE uid=2").n, 0);
  const old = token(),
    changed = token();
  run("UPDATE users SET hash=? WHERE id=2", hash(old));
  const account = await login(1, old),
    otherDevice = await login(1, old);
  await account("password", { old, password: changed });
  await otherDevice("inbox", null, 401);
  await account("account", { name: "Updated Name" });
  setup();
  const updated = one("SELECT * FROM users WHERE id=2");
  assert.equal(updated.name, "Updated Name");
  assert.ok(match(changed, updated.hash));
  assert.equal(one("SELECT COUNT(*) AS n FROM replies WHERE tid=1").n, 1);
  assert.equal((await (await login(2))("state")).tickets[0].messages[0].body, "Legacy answer");
});
test("Only authorized recipients can read notices. Group membership and paid courses filter delivery", async () => {
  const staff = await login(0),
    a = await login(2),
    b = await login(3);
  const message = { title: "Meeting", body: "A reminder", scope: "selected", ids: [3, 3] };
  await a("announce", message, 403);
  await b("group", { name: "Test", ids: [3] }, 403);
  const first = await staff("announce", message);
  assert.equal(first.count, 1);
  await b("read", { id: first.id }, 403);
  assert.equal((await b("inbox")).length, 0);
  await a("read", { id: first.id });
  await staff("group", { name: "Team", ids: [3, 4] });
  const group = (await staff("admin")).groups[0].id;
  assert.equal((await staff("announce", { ...message, scope: "group", group })).count, 2);
  await staff("group", { name: "Team", id: group, ids: [4] });
  await staff("announce", { ...message, scope: "group", group, count: 2 }, 400);
  assert.equal((await staff("announce", { ...message, scope: "group", group })).count, 1);
  assert.equal((await staff("announce", { ...message, scope: "course", cid: 1 })).count, 1);
  assert.equal((await staff("announce", { ...message, scope: "all" })).count, 4);
  assert.equal(one("SELECT COUNT(*) AS n FROM inbox WHERE uid=5").n, 0);
  assert.deepEqual(
    (await b("inbox")).map((x) => x.scope),
    ["all", "group", "group"],
  );
  assert.equal((await staff("admin")).sent.find((s) => s.id === first.id).seen, 1);
});
test("Ticket threads, lesson notes, and saved courses are private to the right account", async () => {
  const staff = await login(0),
    a = await login(2),
    b = await login(3);
  const { id } = await staff("ticket", { uid: 3, subject: "Contact", question: "Hello" });
  await b("reply", { id, answer: "Forbidden" }, 403);
  await b("ticket-status", { id, closed: true }, 403);
  await a("assign", { id, uid: 1 }, 403);
  await staff("assign", { id, uid: 1 });
  await a("reply", { id, answer: "Hi" });
  await staff("ticket-status", { id, closed: true });
  await a("reply", { id, answer: "More" }, 400);
  await a("ticket-status", { id, closed: false });
  await staff("reply", { id, answer: "How are you?" });
  const note = { cid: 1, file: "demo.mp4", body: "Private note" };
  await a("note", note);
  await b("note", note, 403);
  await a("bookmark", { id: 1, save: true });
  const member = await a("state"),
    stranger = await b("state");
  assert.equal(member.tickets.find((t) => t.id === id).messages.length, 2);
  assert.equal(member.notes[0].body, note.body);
  assert.deepEqual(member.bookmarks, [1]);
  for (const key of ["notes", "bookmarks", "tickets"]) assert.equal(stranger[key].length, 0);
});
