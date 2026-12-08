const { all, run } = require("./db");
const media = require("./media");
const dateFmt = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Africa/Cairo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
function inCairo(value, valid) {
  if (!value) return null;
  valid(typeof value === "string" && /^(20\d\d)-\d\d-\d\dT\d\d:\d\d$/.test(value), "راجع التاريخ والوقت");
  const stamp = Date.parse(value + ":00Z");
  valid(Number.isFinite(stamp));
  const candidates = [2, 3]
    .map((h) => stamp - 3600000 * h)
    .filter((x) => dateFmt.format(x).replace(" ", "T") === value);
  valid(
    candidates.length === 1,
    "الساعة دي مش متاحة أو متكررة بسبب تغيير التوقيت في القاهرة، اختار ساعة تانية",
  );
  return candidates[0];
}
const slots = ["umrah", "mac", "iphone", "dahab", "trophy"];
async function list(admin) {
  const rows = await all(
    "SELECT * FROM contests " + (admin ? "" : "WHERE published=1 ") + "ORDER BY id DESC",
  );
  return rows.map(({ content, ...row }) => ({ ...row, ...JSON.parse(content) }));
}
async function save({ route, b, valid, check, str, integer, log }) {
  const conflict = "المسابقة اتعدّلت أو اتحذفت. حدّث الصفحة وراجع التعديل.";
  if (route === "/api/remove-contest") {
    check(
      (await run("DELETE FROM contests WHERE id=? AND revision=?", integer(b.id), integer(b.revision)))
        .changes,
      conflict,
      409,
    );
    await log("حذف مسابقة #" + b.id);
    return { ok: true };
  }
  const starts = inCairo(b.starts, valid),
    ends = inCairo(b.ends, valid);
  valid(
    (!starts && !ends) || (starts && ends && starts < ends),
    "حدّد البداية والنهاية معًا، والنهاية بعد البداية",
  );
  valid(
    Array.isArray(b.prizes) && b.prizes.length <= 40 && (!b.published || b.prizes.length > 0),
    "أضف جائزة واحدة على الأقل قبل النشر",
  );
  const data = {
    title: str(b.title, 110),
    titleEn: str(b.titleEn || "", 110, 0),
    summary: str(b.summary || "", 300, 0),
    summaryEn: str(b.summaryEn || "", 300, 0),
    rules: str(b.rules || "", 4000, 0),
    rulesEn: str(b.rulesEn || "", 4000, 0),
    prizes: [],
  };
  for (const item of b.prizes) {
    const art = str(item.art, 120);
    valid(
      slots.includes(art) ||
        (/^prize-[a-f0-9]{64}\.(png|jpg)$/.test(art) && (await media.exists(art, "prize"))),
      "راجع صورة الجائزة",
    );
    data.prizes.push({
      title: str(item.title, 90),
      titleEn: str(item.titleEn || "", 90, 0),
      detail: str(item.detail || "", 500, 0),
      detailEn: str(item.detailEn || "", 500, 0),
      art,
    });
  }
  valid(typeof b.published === "boolean");
  const values = [+b.published, starts, ends, JSON.stringify(data)];
  let id = b.id;
  if (id)
    check(
      (
        await run(
          "UPDATE contests SET published=?,starts=?,ends=?,content=?,revision=revision+1 WHERE id=? AND revision=?",
          ...values,
          integer(id),
          integer(b.revision),
        )
      ).changes,
      conflict,
      409,
    );
  else
    id = (await run("INSERT INTO contests(published,starts,ends,content) VALUES(?,?,?,?)", ...values))
      .lastInsertRowid;
  await log("حفظ مسابقة #" + id + " · " + data.title);
  return { id };
}
module.exports = { list, save, inCairo };
