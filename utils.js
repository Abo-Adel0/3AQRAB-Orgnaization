const crypto = require("node:crypto");
const token = () => crypto.randomBytes(32).toString("hex"),
  digest = (x) => crypto.createHash("sha256").update(x).digest("hex");
function hash(password, salt = token()) {
  return salt + "." + crypto.scryptSync(password, salt, 64).toString("hex");
}
const match = (password, h) =>
  crypto.timingSafeEqual(Buffer.from(hash(password, h.split(".")[0])), Buffer.from(h));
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
module.exports = { schedule, token, digest, hash, match };
