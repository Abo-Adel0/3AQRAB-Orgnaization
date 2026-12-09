const { owners } = require("./identity");
const { hash } = require("./utils");
const defaults = require("./prizes.json");
module.exports = async function seed({ one, run }) {
  if (!(await one("SELECT id FROM settings WHERE id=1"))) {
    await run(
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
      await run(
        "INSERT INTO courses(title,descr,teacher,price,art,levels,published) VALUES(?,?,?,?,?,?,1)",
        title,
        desc,
        "",
        0,
        String(i),
        JSON.stringify(levels.map((name) => ({ name, lessons: [] }))),
      );

    await run("INSERT INTO contests(published,content) VALUES(1,?)", JSON.stringify(defaults));
  }
  const creds = [process.env.OWNER_010_PASSWORD, process.env.OWNER_012_PASSWORD];
  const names = [
    ["ك/ رحمه محمد", "c/RAHMA mohamed"],
    ["Eng.Youssef Adel", "Eng.Youssef Adel"],
  ];
  for (let i = 0; i < 2; i++) {
    const prev = await one("SELECT role FROM users WHERE phone=?", owners[i]);
    if (prev) {
      if (prev.role !== "owner") throw Error("Owner number conflict");
      continue;
    }
    if (!creds[i] || creds[i].length < 12 || creds[i].length > 128 || creds[0] === creds[1])
      throw Object.assign(Error("Set two distinct owner passwords (12–128 characters)."), { status: 503 });
    await run(
      "INSERT INTO users(phone,name,name_en,hash,role,status) VALUES(?,?,?,?,'owner','active')",
      owners[i],
      ...names[i],
      hash(creds[i]),
    );
  }
};
