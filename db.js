const { DatabaseSync } = require("node:sqlite"),
  path = require("node:path"),
  fs = require("node:fs"),
  crypto = require("node:crypto");
const root = path.resolve(process.env.DATA_DIR || path.join(__dirname, "data"));
fs.mkdirSync(root, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path.join(root, "academy.sqlite"));
db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,phone TEXT UNIQUE,name TEXT,email TEXT COLLATE NOCASE UNIQUE,hash TEXT,role TEXT DEFAULT 'student',status TEXT DEFAULT 'pending',note TEXT DEFAULT '',created INTEGER DEFAULT (unixepoch()));
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,uid INTEGER REFERENCES users,expires INTEGER);
CREATE TABLE IF NOT EXISTS courses(id INTEGER PRIMARY KEY,title TEXT,descr TEXT,teacher TEXT,price INTEGER,art TEXT,levels TEXT,published INTEGER);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY,uid INTEGER REFERENCES users,cid INTEGER REFERENCES courses,price INTEGER,status TEXT DEFAULT 'awaiting',method TEXT,ref TEXT,proof TEXT,note TEXT DEFAULT '',created INTEGER DEFAULT(unixepoch()),paid INTEGER,reviewer INTEGER REFERENCES users);
CREATE UNIQUE INDEX IF NOT EXISTS oneOrder ON orders(uid,cid) WHERE status!='rejected';
CREATE UNIQUE INDEX IF NOT EXISTS uniqueRef ON orders(method,ref) WHERE status!='rejected';
CREATE TABLE IF NOT EXISTS progress(uid INTEGER REFERENCES users,cid INTEGER REFERENCES courses,lesson TEXT,seconds INTEGER,done INTEGER,updated INTEGER,PRIMARY KEY(uid,cid,lesson));
CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY,actor INTEGER,action TEXT,created INTEGER DEFAULT(unixepoch()));
CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY,value TEXT);
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY,uid INTEGER REFERENCES users,question TEXT,answer TEXT DEFAULT '',created INTEGER DEFAULT(unixepoch()));`);
const one = (q, ...p) => db.prepare(q).get(...p),
  all = (q, ...p) => db.prepare(q).all(...p),
  run = (q, ...p) => db.prepare(q).run(...p);
const owners = ["01060998883", "01280522844"];
const token = () => crypto.randomBytes(32).toString("hex"),
  digest = (x) => crypto.createHash("sha256").update(x).digest("hex");
function hash(password, salt = token()) {
  return salt + "." + crypto.scryptSync(password, salt, 64).toString("hex");
}
const match = (password, h) =>
  crypto.timingSafeEqual(Buffer.from(hash(password, h.split(".")[0])), Buffer.from(h));
const settings = () => JSON.parse(one("SELECT value FROM settings").value);
if (!one("SELECT id FROM settings")) {
  db.exec("BEGIN IMMEDIATE");
  run(
    "INSERT INTO settings VALUES(1,?)",
    JSON.stringify({
      mode: "auto",
      start: 19,
      end: 22,
      caption: "اختار الكورس اللي يناسبك، واتعلّم على مهلك. كل مستوياته معاك باشتراك واحد مدى الحياة.",
      links: {},
    }),
  );
  for (const [i, title, desc, levels] of [
    [
      0,
      "صناعة الفيديو",
      "من أول اختيار للكادر لحد تصدير فيديو كامل. جرّب الإضاءة والتصوير والمونتاج في مشروع واحد.",
      ["تكوين الكادر", "توزيع الإضاءة", "المونتاج والتصدير"],
    ],
    [
      1,
      "أساسيات التصميم البصري",
      "اختار ألوان متناسقة، وابني هوية بصرية متكاملة من أول لوحة الأفكار لحد تطبيقها على تصميمك.",
      ["نظرية الألوان", "الخطوط والتكوين", "مشروع الهوية"],
    ],
    [
      2,
      "فن الإلقاء والتقديم",
      "رتّب أفكارك قبل التسجيل، واتدرّب على مخارج الحروف والإيقاع وقدّم فكرتك بوضوح.",
      ["كتابة النص", "تمارين الإلقاء", "تسجيل العرض"],
    ],
  ])
    run(
      "INSERT INTO courses(title,descr,teacher,price,art,levels,published) VALUES(?,?,?,?,?,?,1)",
      title,
      desc,
      "",
      0,
      String(i),
      JSON.stringify(levels.map((name) => ({ name, lessons: [] }))),
    );
  db.exec("COMMIT");
}
const cairo = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Africa/Cairo",
  hourCycle: "h23",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
function schedule(cfg, now = Date.now()) {
  const hour = (t) => Number(cairo.format(t).slice(0, 2)),
    isOpen = (t) => hour(t) >= cfg.start && hour(t) < cfg.end;
  const open = cfg.mode === "auto" ? isOpen(now) : cfg.mode === "open";
  let next = null;
  if (cfg.mode === "auto") {
    let a = Math.floor(now / 1000),
      b = a + 27 * 3600;
    for (let i = 1; i <= 27; i++) {
      if (isOpen((a + i * 3600) * 1000) !== open) {
        b = a + i * 3600;
        break;
      }
    }
    while (b - a > 1) {
      let m = Math.floor((a + b) / 2);
      if (isOpen(m * 1000) === open) a = m;
      else b = m;
    }
    next = b * 1000;
  }
  return { open, now, next };
}
module.exports = { root, one, all, run, owners, token, digest, hash, match, settings, schedule, db };
