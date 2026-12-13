const { before, after, test } = require("node:test"),
  assert = require("node:assert/strict");
const { owners } = require("../identity");
const { token, hash, schedule } = require("../utils");
const { one, run, transaction, ready } = require("../db");
const { inCairo } = require("../contests");
const server = require("node:http").createServer(require("../api/[endpoint].js"));
const password = token(),
  pw2 = token(),
  phones = [...owners, "01100000001", "01100000002", "01100000003"];
process.env.NODE_ENV = "test";
delete process.env.PUBLIC_ORIGIN;
delete process.env.VERCEL;
Object.assign(process.env, {
  VIDEO_PROVIDER: "bunny",
  OWNER_010_PASSWORD: password,
  OWNER_012_PASSWORD: pw2,
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SECRET_KEY: token(),
  CLOUDINARY_API_KEY: "test",
  CLOUDINARY_CLOUD_NAME: "example",
  CLOUDINARY_API_SECRET: token(),
  BUNNY_STREAM_LIBRARY_ID: "123",
  BUNNY_STREAM_API_KEY: token(),
  BUNNY_STREAM_TOKEN_KEY: token(),
});
const local = require("../local-db")();
const original = global.fetch;
const bunnyGuid = "12345678-abcd-4321-9876-123456789abc";
let bunnyStatus = 6;
// Only the third-party storage endpoints are simulated. The real SDK builds signed-URL requests.
global.fetch = async (input, init) => {
  const url = new URL(input.url || String(input));
  if (url.hostname === "127.0.0.1") return original(input, init);
  const file = url.pathname.split("/").pop(),
    video = file.endsWith("mp4");
  if (url.hostname === "api.cloudinary.com" && url.pathname.endsWith("/ping"))
    return Response.json({ status: "ok" });
  if (url.hostname === "api.cloudinary.com")
    return Response.json({ public_id: decodeURIComponent(file), format: "jpg", bytes: 256 });
  if (url.hostname === "video.bunnycdn.com") {
    assert.equal(init.headers.AccessKey, process.env.BUNNY_STREAM_API_KEY);
    if (init.method === "POST") return Response.json({ guid: bunnyGuid });
    if (url.pathname.endsWith("/videos")) return Response.json({ items: [] });
    assert.equal(file, bunnyGuid);
    return Response.json({ guid: bunnyGuid, status: bunnyStatus, length: 30 });
  }
  assert.equal(url.hostname, "example.supabase.co");
  if (url.pathname.includes("/bucket/")) return Response.json({ public: false, name: "aqrab-private" });
  if (url.pathname.includes("/upload/sign/"))
    return Response.json({ url: "/object/upload/sign/aqrab-private/" + file + "?token=temp" });
  if (url.pathname.includes("/info/"))
    return Response.json({
      size: 256,
      metadata: { size: 256, mimetype: video ? "video/mp4" : "image/png" },
    });
  if (init?.method === "POST")
    return Response.json({ signedURL: "/object/sign/aqrab-private/" + file + "?token=test" });
  return new Response(Buffer.from(video ? "0000001866747970" : "89504e470d0a1a0a", "hex"), { status: 206 });
};
let base;
before(async () => {
  await ready();
  await transaction(async () => {
    for (const [i, phone] of phones.entries())
      if (i >= 2)
        await run(
          "INSERT INTO users(name,email,phone,status,hash) VALUES(?,?,?,?,?)",
          "Student",
          i + "@example.org",
          phone,
          i === 4 ? "blocked" : "active",
          hash(password),
        );
    await run(
      "UPDATE courses SET levels=? WHERE id=1",
      JSON.stringify([{ name: "Level 1", lessons: [{ title: "Lesson", file: "demo.mp4" }] }]),
    );
    await run("INSERT INTO orders(uid,cid,status,price) VALUES(3,1,'paid',80)");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = "http://127.0.0.1:" + server.address().port + "/api/";
});
after(async () => {
  global.fetch = original;
  await new Promise((resolve) => server.close(resolve));
  await local.close();
});
function client() {
  let cookie = "";
  return async (url, b, status = 200, headers = {}) => {
    const r = await original(base + url, {
      method: b ? "POST" : "GET",
      redirect: "manual",
      headers: { cookie, "x-aqrab": "1", "content-type": "application/json", ...headers },
      body: b ? JSON.stringify(b) : undefined,
    });
    if (r.headers.get("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
    const data = r.status === 302 ? r.headers.get("location") : await r.json();
    assert.equal(r.status, status, url + " " + (data.error || ""));
    return data;
  };
}
async function login(i, pw = i === 1 ? pw2 : password) {
  const c = client();
  await c("login", { phone: phones[i], password: pw });
  return c;
}
test("Cairo contest timers and signup boundaries in winter and summer", () => {
  for (const [day, h] of [
    ["2026-07-20", 16],
    ["2026-12-07", 17],
  ]) {
    const start = Date.parse(day + "T" + h + ":00:00Z"),
      cfg = { mode: "auto", start: 19, end: 22 };
    assert.equal(inCairo(day + "T19:00", assert.ok), start);
    assert.equal(schedule(cfg, start - 1000).open, false);
    assert.equal(schedule(cfg, start).open, true);
    assert.equal(schedule(cfg, start + 10800000).open, false);
  }
});
test("Published prizes, member restrictions, draft visibility, edits and deletion", async () => {
  const admin = await login(0),
    student = await login(2),
    guest = client();
  const first = (await guest("state")).contests[0];
  assert.equal(first.prizes.length, 4);
  const draft = {
    title: "Test",
    published: false,
    prizes: first.prizes,
    starts: "2027-06-01T19:00",
    ends: "2027-06-02T19:00",
  };
  await student("contest", draft, 403);
  await admin("contest", { ...draft, ends: draft.starts }, 400);
  const { id } = await admin("contest", draft);
  assert.equal((await guest("state")).contests.length, 1);
  const update = { ...draft, id, revision: 1, published: true, prizes: [first.prizes[2]] };
  await admin("contest", update);
  await admin("contest", update, 409);
  const current = (await guest("state")).contests[0];
  assert.equal(current.starts, Date.parse("2027-06-01T16:00Z"));
  assert.equal(current.prizes.length, 1);
  await student("remove-contest", { id, revision: 2 }, 403);
  await admin("remove-contest", { id, revision: 2 });
  assert.equal((await guest("state")).contests.length, 1);
});
test("Public image signing and private uploads with simulated storage, order reviews and permanent access", async () => {
  const o = await login(0),
    s = await login(3),
    g = client();
  const req = { kind: "lesson", type: "video/mp4", bytes: 256 };
  await s("sign-upload", req, 403);
  const art = await o("sign-upload", { kind: "prize", type: "image/jpeg", bytes: 256 });
  assert.equal(art.provider, "cloudinary");
  assert.ok(!JSON.stringify(art).includes(process.env.CLOUDINARY_API_SECRET));
  await o("upload-cover", { kind: "prize", file: art.file });
  const upload = await o("sign-upload", req);
  assert.ok(!JSON.stringify(upload).includes(process.env.SUPABASE_SECRET_KEY));
  assert.equal(upload.provider, "bunny");
  assert.ok(!JSON.stringify(upload).includes(process.env.BUNNY_STREAM_API_KEY));
  assert.ok(!JSON.stringify(upload).includes(process.env.BUNNY_STREAM_TOKEN_KEY));
  assert.equal((await o("upload", { file: upload.file })).pending, true);
  bunnyStatus = 3;
  const { file } = await o("upload", { file: upload.file });
  await o("upload", { file }, 400);
  const config = {
    title: "Lesson",
    teacher: "Teacher",
    descr: "Description",
    price: 50,
    art: "0",
    levels: [{ name: "L1", lessons: [{ title: "Intro", file }] }],
    published: true,
  };
  await o("course", { ...config, id: 2 });
  assert.ok(!JSON.stringify(await g("state")).includes(file));
  await s("order", { cid: 2, price: 1 }, 403);
  await s("order", { cid: 2, price: 50 });
  const member = await s("state"),
    id = member.orders[0].id;
  assert.equal(member.payment.instapay, owners[1]);
  const proof = await s("sign-upload", { kind: "proof", bytes: 256, type: "image/png", order: id });
  await s("proof?id=" + id, { file: proof.file }, 200, {
    "x-method": "instapay",
    "x-reference": "TEST-101",
  });
  await s("receipt?id=" + id, null, 403);
  await o("receipt?id=" + id, null, 302);
  const url = "lesson?id=2&file=" + file;
  await g(url, null, 401);
  await s(url, null, 403);
  await s("decision", { id, approve: true }, 403);
  await o("decision", { id, approve: true });
  await o("decision", { id, approve: true }, 400);
  assert.match(await s(url, null, 302), /^https:\/\/player\.mediadelivery\.net\/embed\/123\//);
  assert.equal((await s(url + "&player=1")).provider, "bunny");
  await g(url + "&player=1", null, 401);
  bunnyStatus = 2;
  await s(url + "&player=1", null, 409);
  bunnyStatus = 3;
  await s("lesson?id=1&file=demo.mp4", null, 403);
  await s("progress", { cid: 2, file, seconds: 4, done: true });
  assert.equal((await s("state")).progress[0].done, 1);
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
  assert.equal(
    (await b("inbox")).some((n) => n.id === first.id),
    false,
  );
  await a("read", { id: first.id });
  await staff("group", { name: "Team", ids: [3, 4] });
  const group = (await staff("admin")).groups[0].id;
  assert.equal((await staff("announce", { ...message, scope: "group", group })).count, 2);
  await staff("group", { name: "Team", id: group, ids: [4] });
  await staff("announce", { ...message, scope: "group", group, count: 2 }, 400);
  assert.equal((await staff("announce", { ...message, scope: "group", group })).count, 1);
  assert.equal((await staff("announce", { ...message, scope: "course", cid: 1 })).count, 1);
  assert.equal((await staff("announce", { ...message, scope: "all" })).count, 4);
  assert.equal((await transaction(() => one("SELECT COUNT(*) AS n FROM inbox WHERE uid=5"))).n, 0);
  assert.deepEqual(
    (await b("inbox")).filter((x) => x.scope !== "system").map((x) => x.scope),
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
test("An owner can reset another owner with reauthentication and the new password can be changed normally",async()=>{
 const actor=await login(1), original=await login(0),member=await login(3), next=token();
 const payload={phone:owners[0],target:1,old:pw2,password:next};
 await member("manage-password",payload,403);
 await actor("manage-password",{...payload,old:token()},403);
 await actor("manage-password",{...payload,target:2},409);
 await original("admin");
 await actor("manage-password",payload);
 await original("admin",null,401);
 const updated=await login(0,next);
 assert.equal((await updated("state")).user.role,"owner");
 const audit=JSON.stringify((await actor("admin")).log);
 assert.ok(![next,pw2,password].some(secret=>audit.includes(secret)));
 await updated("password",{old:next,password});
});

test("Owners can change credentials and revoke older sessions without bootstrap resetting them", async () => {
  const a = await login(1),
    older = await login(1);
  const next = token();
  await a("password", { old: pw2, password: next });
  await older("inbox", null, 401);
  await ready();
  await client()("login", { phone: owners[1], password: pw2 }, 401);
  const verified = await login(1, next);
  assert.equal((await verified("state")).user.name, "Eng.Youssef Adel");
});
test("Approval, admin delegation and blocked access", async () => {
  const o = await login(0),
    person = client();
  const user = {
    name: "Test Student",
    email: "signup@example.org",
    phone: "01111111111",
    password: token(),
  };
  const cfg = (await o("state")).cfg;
  await o("settings", { ...cfg, mode: "closed" });
  await person("signup", user, 403);
  await o("settings", { ...cfg, mode: "open" });
  await person("signup", user);
  const member = (await person("state")).user;
  assert.equal(member.status, "pending");
  await person("order", { price: 50, cid: 2 }, 403);
  await o("member", { id: member.id, status: "active" });
  await o("role", { id: member.id, role: "admin" });
  await person("admin", null, 401);
  await person("login", user);
  await person("admin");
  await person("settings", cfg, 403);
  await person("manage-password",{phone:owners[0],password:token(),old:user.password},403);
  await person("manage-remove",{kind:"course",id:1,confirm:true},403);
  await person("manage-name",{id:member.id,name:"Staff"},403);
  await o("manage-name",{id:member.id,name:"Staff member"});
  assert.equal((await person("state")).user.name,"Staff member");
  assert.ok(!("trash" in await person("admin")));
  const next=token();
  await o("manage-password",{phone:user.phone,password:next,old:password});
  await person("admin",null,401);
  user.password=next;
  await person("login",user);
  await person("role", { id: 1, role: "student" }, 403);
  await o("role", { id: member.id, role: "student" });
  await person("admin", null, 401);
  await o("member", { id: member.id, status: "blocked" });
  await person("login", user, 403);
});

test("Service check is owner-only and reports no keys", async () => {
  const o = await login(0),
    student = await login(3);
  await student("services", {}, 403);
  assert.deepEqual(await o("services", {}), { database: true, storage: true, images: true, video: true, provider: "bunny" });
});

test("Reviews, moderation and homepage order survive new sessions", async()=>{
  const owner=await login(0), student=await login(2), guest=client();
  const original=(await guest("state")).homeLayout;
  const body={stars:4,body:"A useful course"};
  await guest("feedback-save",body,401);
  await student("feedback-save",{...body,stars:0},400);
  await student("feedback-save",body);
  const list=(await guest("state")).feedback;
  assert.equal(list.length,1);assert.equal(list[0].stars,4);assert.ok(!("phone" in list[0]));
  await owner("feedback-moderate",{uid:3,visible:false});await student("feedback-save",{...body,stars:5});
  assert.equal((await guest("state")).feedback.length,0);
  await student("feedback-moderate",{uid:3,visible:true},403);
  await owner("feedback-moderate",{uid:3,visible:true});
  const next={sections:original.sections.toReversed(),feedback:false};
  await student("layout-save",next,403);await owner("layout-save",{sections:["movie"],feedback:true},400);
  await owner("layout-save",next);assert.deepEqual((await guest("state")).homeLayout,next);
  await student("feedback-save",body,403);await owner("layout-save",original);
  await student("feedback-remove",{});assert.equal((await guest("state")).feedback.length,0);
});
test("Lesson exam authoring, entitlement, server grading, retakes and historical scores",async()=>{
  const owner=await login(0),member=await login(3),other=await login(2),guest=client();
  const c=(await owner("admin")).courses.find(x=>x.id===2),lesson=c.levels[0].lessons[0];
  lesson.exam={title:"Lesson quiz",pass:70,questions:[{text:"First?",options:["A","B"],correct:0},{text:"Second?",options:["C","D"],correct:1}]};
  await owner("course",c);
  const read=async()=> (await member("state")).courses.find(x=>x.id===2).levels[0].lessons[0];
  const exam=(await read()).exam;
  assert.ok(!("questions" in exam));
  assert.equal((await guest("state")).courses.find(x=>x.id===2).levels[0].lessons,undefined);
  const request={cid:2,file:lesson.file,exam:exam.id};
  await other("exam-start",request,403);
  const take=await member("exam-start",request);
  assert.ok(take.questions.every(q=>!("correct" in q)));assert.equal((await member("exam-start",request)).id,take.id);
  await other("exam-submit",{id:take.id,answers:[0,1]},403);
  await member("exam-submit",{id:take.id,answers:[0,2]},400);
  assert.equal((await member("exam-submit",{id:take.id,answers:[1,1],score:99})).score,1);
  assert.equal((await member("exam-submit",{id:take.id,answers:[0,1]})).score,1);
  assert.equal((await member("state")).myGrades[0].score,1);
  assert.deepEqual((await other("state")).myGrades,[]);await member("exam-start",request,409);
  await member("exam-retake",{id:take.id},403);await owner("exam-retake",{id:take.id});
  const retry=await member("exam-start",request);
  assert.notEqual(retry.id,take.id);assert.ok((await member("state")).openExams.includes(exam.id));
  await member("exam-submit",{id:retry.id,answers:[0,1]});
  await owner("course",c);assert.equal((await read()).exam.id,exam.id);
  lesson.exam.pass=90;await owner("course",c);assert.notEqual((await read()).exam.id,exam.id);
  await owner("exam-retake",{id:retry.id},400);
  assert.equal((await owner("admin")).grades.filter(a=>a.exam===exam.id).length,2);
  await member("grades-delete",{id:retry.id,confirm:true},403);
  await owner("grades-delete",{id:retry.id,confirm:true});
  await owner("grades-delete",{confirm:false},400);
  await owner("grades-delete",{confirm:true});
  assert.deepEqual((await member("state")).myGrades,[]);
});
test("Student directory changes, longer bio, session revocation and closed accounts",async()=>{
  const owner=await login(0),student=await login(2),phone=phones[2], next=token();
  const details=(await student("state")).user;
  await student("account",{...details,bio:"s".repeat(1500),guardian:"01122222222"});
  assert.equal((await student("state")).user.bio.length,1500);
  await student("account",{...details,bio:"s".repeat(1501)},400);
  await student("student-update",{phone,action:"edit",name:"No"},403);
  await owner("student-update",{phone,action:"edit",name:"Student Name",guardian:"01122222444"});
  assert.equal((await owner("admin")).users.find(u=>u.phone===phone).guardian,"01122222444");
  await owner("student-update",{phone:owners[0],action:"reset",password:next,old:password},404);
  await owner("student-update",{phone,action:"reset",password:next},400);
  await owner("manage-password",{phone,password:next,old:password});
  await student("inbox",null,401);
  const logged=await login(2,next);
  await owner("student-update",{phone,action:"delete",confirm:true});
  assert.ok(!(await owner("admin")).users.some(u=>u.phone===phone));
  await logged("inbox",null,401);await logged("login",{phone,password:next},403);
});

test("Physical books preserve the old layout and isolate buyer information", async () => {
 const owner=await login(0), shopper=await login(3), guest=client();
 const old=["faq","hero","feedback","courses","competitions","movie"];
 await transaction(()=>run("INSERT INTO home_layout(id,sections,feedback) VALUES(1,?,true) ON CONFLICT(id) DO UPDATE SET sections=EXCLUDED.sections",JSON.stringify(old)));
 assert.deepEqual((await guest("state")).homeLayout.sections,["faq","hero","feedback","courses","books","competitions","movie"]);
 const input={title:"Hardcover",author:"Test",pages:238,stock:4,price:275,shipping:35,color:"#610039",description:"Printed edition",published:false};
 const front="data:image/jpeg;base64,"+Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(100),Buffer.from([255,217])]).toString("base64");
 await shopper("book-save",{...input,front},403);
 await owner("book-save",{...input,front:"data:text/html,invalid"},400);
 const {id}=await owner("book-save",{...input,front,back:front});
 assert.equal((await guest("state")).books.length,0);
 await owner("book-save",{...input,id,revision:1,published:true});
 const item=(await guest("state")).books[0];
 assert.equal(item.has_back,true);assert.equal(item.front,undefined);
 const order={bid:id,request:token(),quantity:2,price:275,shipping:35,recipient:"Test Buyer",phone:phones[3],province:"Test",city:"Town",address:"Test street 12"};
 await guest("book-order",order,401);
 await shopper("book-order",{...order,price:15},409);
 await shopper("book-order",{...order,shipping:0},409);
 await shopper("book-order",{...order,quantity:0},400);
 const receipt=await shopper("book-order",order);
 assert.equal((await shopper("book-order",order)).id,receipt.id);
 assert.equal((await guest("state")).books[0].stock,2);
 assert.deepEqual((await guest("state")).bookOrders,[]);
 assert.deepEqual((await owner("state")).bookOrders,[]);
 assert.equal((await owner("admin")).bookOrders[0].address,order.address);
 await owner("book-save",{...input,id,revision:2,published:true},409);
 await shopper("book-order",{...order,request:token(),quantity:3},409);
 await shopper("book-status",{id:receipt.id,status:"confirmed"},403);
 await owner("book-status",{id:receipt.id,status:"delivered"},400);
 await shopper("book-status",{id:receipt.id,status:"cancelled"});
 await owner("book-status",{id:receipt.id,status:"cancelled"},400);
 assert.equal((await guest("state")).books[0].stock,4);
 const second=await shopper("book-order",{...order,request:token()});
 await owner("book-status",{id:second.id,status:"confirmed"});
 await shopper("book-status",{id:second.id,status:"cancelled"},403);
 await owner("book-status",{id:second.id,status:"shipped",carrier:"Courier",tracking:"A1234"});
 assert.equal((await shopper("state")).bookOrders[0].tracking,"A1234");
 await owner("book-status",{id:second.id,status:"returned"});
 assert.equal((await guest("state")).books[0].stock,4);
 const latest=(await owner("admin")).books[0];
 await owner("book-save",{...latest,removeBack:true,published:false});
 assert.equal((await guest("state")).books.length,0);
 assert.equal((await shopper("state")).bookOrders[0].unit_price,275);
});
test("Owners manage catalog, shipments, support and notices without deleting purchases or changing access",async()=>{
 const o=await login(0), s=await login(3), g=client();
 const course={kind:"course",id:2,confirm:true};
 await s("manage-remove",course,403);
 await o("manage-remove",{...course,confirm:false},400);
 await o("manage-remove",{...course,kind:"constructor"},400);
 await o("manage-purge",course,409);
 const state=await o("admin");
 const active=state.courses.find(c=>c.id===2);
 const entry=state.orders.find(order=>order.cid===2&&order.uid===4);
 const payment={kind:"payment",id:entry.id,confirm:true};
 await o("manage-edit",{...payment,note:"Confirmed"});
 await o("manage-remove",payment);
 assert.equal((await s("state")).orders.find(x=>x.id===entry.id).note,"Confirmed");
 await o("manage-purge",payment,409);
 await o("manage-remove",course);
 assert.ok(!(await o("admin")).courses.some(c=>c.id===2));
 assert.ok(!(await g("state")).courses.some(c=>c.id===2));
 assert.ok((await o("admin")).trash.some(x=>x.id===2&&x.kind==="course"&&!x.purge));
 const purchased=(await s("state")).courses.find(c=>c.id===2);
 assert.equal(purchased.access,true);
 assert.equal(purchased.published,0);
 await o("order",{cid:2,price:active.price},403);
 await o("manage-purge",course,409);
 await o("manage-restore",course);
 await o("manage-restore",payment);
 assert.ok((await g("state")).courses.some(c=>c.id===2));
 const book={kind:"book",id:state.books[0].id,confirm:true};
 const item=state.books[0];
 await o("book-save",{...item,published:true});
 assert.ok((await g("state")).books.length);
 await o("manage-remove",book);
 assert.equal((await g("state")).books.length,0);
 await o("manage-purge",book,409);
 await o("manage-restore",book);
 assert.equal((await g("state")).books[0].stock,item.stock);
 const shipment={kind:"shipment",id:state.bookOrders[0].id,confirm:true};
 await o("manage-edit",{...state.bookOrders[0],...shipment,address:"New St 123"});
 assert.equal((await s("state")).bookOrders[0].address,"New St 123");
 await o("manage-remove",shipment);
 assert.ok(!(await o("admin")).bookOrders.some(b=>b.id===shipment.id));
 assert.equal((await s("state")).bookOrders[0].address,"New St 123");
 await o("manage-restore",shipment);
 const {id}=await s("ticket",{subject:"First",question:"Original question"});
 const ticket={kind:"ticket",id,confirm:true};
 await o("reply",{id,answer:"Reply"});
 await o("manage-edit",{...ticket,subject:"Changed",question:"Overwrite student text"},403);
 await o("manage-edit",{...ticket,subject:"Edited"});
 await o("manage-remove",ticket);
 assert.ok(!(await s("state")).tickets.some(t=>t.id===id));
 await s("reply",{id,answer:"Other"},403);
 await o("manage-restore",ticket);
 const restored=(await s("state")).tickets.find(t=>t.id===id);
 assert.equal(restored.subject,"Edited");assert.equal(restored.question,"Original question");
 assert.equal(restored.messages.at(-1).body,"Reply");
 await o("manage-remove",ticket);await o("manage-purge",ticket);
 await o("manage-restore",ticket,404);
 const sent=await o("announce",{title:"Original",body:"Body",scope:"selected",ids:[4]});
 const notice={kind:"notice",id:sent.id,confirm:true};
 await o("manage-edit",{...notice,title:"Corrected",body:"Message"});
 assert.equal((await s("inbox")).find(i=>i.id===sent.id).title,"Corrected");
 await o("manage-remove",notice);
 assert.ok(!(await s("inbox")).some(i=>i.id===sent.id));
 await o("manage-restore",notice);
 assert.equal((await s("inbox")).filter(i=>i.id===sent.id).length,1);
 await o("manage-remove",notice);await o("manage-purge",notice);
 assert.ok(!(await s("inbox")).some(i=>i.id===sent.id));
 await o("manage-restore",{kind:"student",id:3,confirm:true});
 assert.equal((await o("admin")).users.find(u=>u.id===3).status,"blocked");
});

