const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { test, after, before } = require("node:test"),
  assert = require("node:assert/strict");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "aqrab-test-"));
process.env.DATA_DIR = temp;
process.env.NODE_ENV = "test";
delete process.env.PUBLIC_ORIGIN;
const { schedule, db, run, hash, owners, settings } = require("../db"),
  server = require("../server");
let base;
before(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = "http://127.0.0.1:" + server.address().port + "/api/";
});
after(async () => {
  await new Promise((r) => server.close(r));
  db.close();
  fs.rmSync(temp, { recursive: true });
});
test("Cairo registration boundaries in winter and summer", () => {
  for (const [day, start] of [
    ["2026-12-07", 17],
    ["2026-07-20", 16],
  ]) {
    const t = Date.parse(day + "T" + start + ":00:00Z"),
      cfg = settings();
    assert.equal(schedule(cfg, t - 1000).open, false);
    assert.equal(schedule(cfg, t - 1000).next, t);
    assert.equal(schedule(cfg, t).open, true);
    assert.equal(schedule(cfg, t).next, t + 10800000);
    assert.equal(schedule(cfg, t + 10800000).open, false);
    assert.equal(schedule(cfg, t + 10800000).next, t + 86400000);
  }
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
test("Approval, private media, payment review, course scope and owner controls", async () => {
  let admin = client(),
    owner = client(),
    student = client(),
    guest = client(),
    other = client(),
    password = "only-for-local-tests";
  for (const phone of owners)
    run(
      "INSERT INTO users(phone,name,hash,role,status) VALUES(?,?,?,'owner','active')",
      phone,
      "Owner",
      hash(password),
    );
  await owner("login", { phone: owners[0], password });
  let signup = { name: "Test Student", phone: "01111111111", email: "student@example.org", password };
  await owner("settings", { ...settings(), mode: "closed" });
  await student("signup", signup, 403);
  await owner("settings", { ...settings(), mode: "open" });
  await guest("signup", { ...signup, phone: "+2" + owners[0] }, 400);
  await student("signup", signup);
  const uid = (await student("state")).user.id;
  await student("order", { cid: 1, price: 100 }, 403);
  await student("admin", null, 403);
  await owner("member", { id: uid, status: "active" });
  let mp4 = fs.readFileSync(path.join(__dirname, "../public/images/intro.mp4"));
  let { file } = await owner("upload", mp4);
  let config = {
    title: "Test",
    teacher: "Teacher",
    descr: "Test course",
    price: 100,
    art: "0",
    levels: [{ name: "One", lessons: [{ file, title: "Video" }] }],
    published: true,
  };
  await owner("course", { ...config, id: 1 });
  await owner("course", { ...config, id: 2 });
  assert.ok(!JSON.stringify(await guest("state")).includes(file));
  await student("order", { cid: 1, price: 1 }, 403);
  await student("order", { cid: 1, price: 100 });
  const state = await student("state"),
    id = state.orders[0].id;
  assert.equal(state.payment.vodafone, owners[0]);
  assert.equal(state.payment.instapay, owners[1]);
  await student("order", { cid: 1, price: 100 }, 409);
  let proof = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(70)]);
  await student("proof?id=" + id, proof, 400, { "x-method": "bank", "x-reference": "TEST-1" });
  await student("proof?id=" + id, proof, 200, { "x-method": "instapay", "x-reference": "TEST-1" });
  await student("receipt?id=" + id, null, 403);
  await owner("receipt?id=" + id);
  const url = "lesson?id=1&file=" + file;
  await guest(url, null, 401);
  await student(url, null, 403);
  await student("decision", { id, approve: true }, 403);
  await owner("decision", { id, approve: true });
  await owner("decision", { id, approve: true }, 400);
  await owner("settings", { ...settings(), mode: "closed" });
  assert.equal((await student(url, null, 206, { range: "bytes=0-99" })).byteLength, 100);
  await student("lesson?id=2&file=" + file, null, 403);
  let extra = (await owner("upload", mp4)).file;
  await owner("course", {
    ...config,
    id: 1,
    levels: [...config.levels, { name: "Two", lessons: [{ file: extra, title: "New" }] }],
  });
  await student("lesson?id=1&file=" + extra, null, 206, { range: "bytes=0-20" });
  await student("progress", { cid: 1, file, seconds: 8, done: true });
  assert.equal((await student("state")).progress[0].done, 1);
  await owner("role", { id: uid, role: "admin" });
  await student("admin", null, 401);
  await admin("login", { phone: signup.phone, password });
  await admin("admin");
  await admin("role", { id: 1, role: "student" }, 403);
  await owner("role", { id: 2, role: "student" }, 403);
  await admin("settings", settings(), 403);
  await admin("member", { id: 1, status: "blocked" }, 403);
  await owner("role", { id: uid, role: "student" });
  await admin("admin", null, 401);
  await other("login", { phone: owners[1], password });
  await other("admin");
});
