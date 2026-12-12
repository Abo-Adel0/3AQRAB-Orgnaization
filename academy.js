const { one, all, run, bump } = require("./db");
const { hash, token } = require("./utils");

const sections = [
  "hero",
  "movie",
  "competitions",
  "courses",
  "books",
  "feedback",
  "faq",
];
const migration = `
ALTER TABLE users ADD COLUMN IF NOT EXISTS guardian TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS home_layout(id INTEGER PRIMARY KEY, sections TEXT NOT NULL, feedback BOOLEAN NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS feedback(uid INTEGER PRIMARY KEY REFERENCES users, stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5), body TEXT NOT NULL, visible BOOLEAN NOT NULL DEFAULT true, updated BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS attempts(id SERIAL PRIMARY KEY,uid INTEGER NOT NULL REFERENCES users,cid INTEGER NOT NULL REFERENCES courses,exam TEXT NOT NULL,file TEXT NOT NULL,course_title TEXT NOT NULL,lesson_title TEXT NOT NULL,title TEXT NOT NULL,pass INTEGER NOT NULL,total INTEGER NOT NULL,score INTEGER,started BIGINT NOT NULL,finished BIGINT, retry BOOLEAN NOT NULL DEFAULT false,questions TEXT NOT NULL, answers TEXT);
CREATE INDEX IF NOT EXISTS attempts_student_exam ON attempts(uid,exam,id DESC);
ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE home_layout ENABLE ROW LEVEL SECURITY
`;
const resultFields =
  "a.id,a.uid,a.cid,a.exam,a.course_title,a.lesson_title,a.title,a.pass,a.total,a.score,a.started,a.finished,a.retry";
async function layout() {
  const row = await one("SELECT sections,feedback FROM home_layout WHERE id=1");
  if (!row) return { sections, feedback: true };
  const saved=JSON.parse(row.sections);
  if(!saved.includes("books")) saved.splice(saved.indexOf("courses")+1,0,"books");
  return { sections:saved, feedback:row.feedback };
}
async function publicData(user) {
  const homeLayout = await layout();
  return {
    homeLayout,
    feedback: homeLayout.feedback
      ? await all(
          "SELECT f.stars,f.body,f.updated,u.name,u.name_en FROM feedback f JOIN users u ON u.id=f.uid WHERE f.visible AND u.status='active' ORDER BY f.updated DESC,f.uid",
        )
      : [],
    myFeedback: user
      ? await one(
          "SELECT stars,body,visible FROM feedback WHERE uid=?",
          user.id,
        )
      : null,
    openExams: user
      ? (
          await all(
            "SELECT DISTINCT exam FROM attempts WHERE uid=? AND finished IS NULL",
            user.id,
          )
        ).map((a) => a.exam)
      : [],
    myGrades: user
      ? await all(
          "SELECT " +
            resultFields +
            " FROM attempts a WHERE a.uid=? AND a.finished IS NOT NULL ORDER BY a.id DESC",
          user.id,
        )
      : [],
  };
}
async function adminData() {
  return {
    feedback: await all(
      "SELECT f.*,u.name FROM feedback f JOIN users u ON u.id=f.uid WHERE NOT u.archived ORDER BY f.updated DESC",
    ),
    grades: await all(
      "SELECT " +
        resultFields +
        ",u.name,u.phone FROM attempts a JOIN users u ON u.id=a.uid WHERE a.finished IS NOT NULL ORDER BY a.id DESC",
    ),
  };
}
function examDraft(input, old, { str, integer, valid }) {
  if (!input) return undefined;
  valid(
    Array.isArray(input.questions) &&
      input.questions.length >= 1 &&
      input.questions.length <= 80,
    "اختار من سؤال واحد إلى 80 سؤال",
  );
  const exam = {
    title: str(input.title, 140),
    pass: integer(input.pass, 100, 1),
    questions: input.questions.map((q) => {
      valid(
        q &&
          Array.isArray(q.options) &&
          q.options.length >= 2 &&
          q.options.length <= 6,
        "كل سؤال محتاج من اختيارين لست اختيارات",
      );
      const options = q.options.map((o) => str(o, 320));
      valid(
        new Set(options).size === options.length,
        "اختيارات السؤال لازم تكون مختلفة",
      );
      return {
        text: str(q.text, 900),
        options,
        correct: integer(q.correct, options.length - 1, 0),
      };
    }),
  };
  const same =
    old &&
    old.pass === exam.pass &&
    JSON.stringify(old.questions) === JSON.stringify(exam.questions);
  return { ...exam, id: same ? old.id : token() };
}
function publicLesson({ title, file, exam }) {
  return {
    title,
    file,
    ...(exam
      ? {
          exam: {
            id: exam.id,
            title: exam.title,
            total: exam.questions.length,
            pass: exam.pass,
          },
        }
      : {}),
  };
}
function guardianNumber(value, { normalize, valid }) {
  if (!value || !String(value).trim()) return "";
  const number = normalize(value);
  valid(/^(01[0125]\d{8}|\+[1-9]\d{7,14})$/.test(number), "راجع رقم ولي الأمر");
  return number;
}
async function action({
  route,
  b,
  user,
  staff,
  owner,
  check,
  valid,
  str,
  integer,
  password,
  normalize,
  owned,
  course,
  lesson,
  log,
}) {
  switch (route) {
    case "/api/layout-save":
      check(staff && owner);
      valid(
        Array.isArray(b.sections) &&
          b.sections.length === sections.length &&
          new Set(b.sections).size === sections.length &&
          b.sections.every((k) => sections.includes(k)) &&
          typeof b.feedback === "boolean",
      );
      await run(
        "INSERT INTO home_layout VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET sections=excluded.sections,feedback=excluded.feedback",
        JSON.stringify(b.sections),
        b.feedback,
      );
      await log("تحديث ترتيب أقسام الرئيسية");
      break;
    case "/api/feedback-save":
      check(user.status === "active" && (await layout()).feedback);
      await bump("feedback:" + user.id, 15);
      await run(
        "INSERT INTO feedback(uid,stars,body,updated) VALUES(?,?,?,?) ON CONFLICT(uid) DO UPDATE SET stars=excluded.stars,body=excluded.body,updated=excluded.updated",
        user.id,
        integer(b.stars, 5),
        str(b.body || "", 1000, 0),
        Date.now(),
      );
      break;
    case "/api/feedback-remove":
      if (b.uid != null) check(staff);
      await run(
        "DELETE FROM feedback WHERE uid=?",
        b.uid == null ? user.id : integer(b.uid),
      );
      break;
    case "/api/feedback-moderate":
      check(staff);
      valid(typeof b.visible === "boolean");
      await run(
        "UPDATE feedback SET visible=? WHERE uid=?",
        b.visible,
        integer(b.uid),
      );
      await log("مراجعة تقييم " + b.uid);
      break;
    case "/api/exam-start": {
      await one("SELECT id FROM users WHERE id=? FOR UPDATE", user.id);
      check(await owned(user, integer(b.cid)));
      const c = await course(b.cid),
        item = lesson(c, str(b.file)),
        exam = item?.exam;
      check(exam && exam.id === b.exam, "الامتحان اتغير، حدّث الصفحة", 409);
      const last = await one(
        "SELECT id,finished,retry FROM attempts WHERE uid=? AND exam=? ORDER BY id DESC LIMIT 1",
        user.id,
        exam.id,
      );
      check(!last?.finished || last.retry, "تم تسليم الامتحان قبل كده", 409);
      if (last?.retry)
        await run("UPDATE attempts SET retry=false WHERE id=?", last.id);
      const row =
        last && !last.finished
          ? last
          : await one(
              "INSERT INTO attempts(uid,cid,exam,file,course_title,lesson_title,title,pass,total,started,questions) VALUES(?,?,?,?,?,?,?,?,?,?,?) RETURNING id",
              user.id,
              c.id,
              exam.id,
              item.file,
              c.title,
              item.title,
              exam.title,
              exam.pass,
              exam.questions.length,
              Date.now(),
              JSON.stringify(exam.questions),
            );
      return {
        id: row.id,
        title: exam.title,
        questions: exam.questions.map(({ text, options }) => ({
          text,
          options,
        })),
      };
    }
    case "/api/exam-submit": {
      const a = await one(
        "SELECT * FROM attempts WHERE id=? AND uid=? FOR UPDATE",
        integer(b.id),
        user.id,
      );
      check(a && (await owned(user, a.cid)));
      if (a.finished) return { score: a.score, total: a.total, pass: a.pass };
      check(
        lesson(await course(a.cid), a.file)?.exam?.id === a.exam,
        "الامتحان اتغير، حدّث الصفحة",
        409,
      );
      const questions = JSON.parse(a.questions);
      valid(
        Array.isArray(b.answers) && b.answers.length === questions.length,
        "جاوب على كل الأسئلة",
      );
      const score = questions.reduce(
        (n, q, i) =>
          n +
          Number(integer(b.answers[i], q.options.length - 1, 0) === q.correct),
        0,
      );
      await run(
        "UPDATE attempts SET score=?,finished=?,answers=? WHERE id=?",
        score,
        Date.now(),
        JSON.stringify(b.answers),
        a.id,
      );
      return { score, total: a.total, pass: a.pass };
    }
    case "/api/exam-retake": {
      check(staff);
      const a = await one(
        "SELECT uid,cid,file,exam FROM attempts WHERE id=? AND finished IS NOT NULL",
        integer(b.id),
      );
      valid(a);
      valid(
        lesson(await course(a.cid), a.file)?.exam?.id === a.exam,
        "الامتحان ده اتغيّر أو اتشال من الدرس",
      );
      await one("SELECT id FROM users WHERE id=? FOR UPDATE", a.uid);
      const last = await one(
        "SELECT id FROM attempts WHERE uid=? AND exam=? ORDER BY id DESC LIMIT 1",
        a.uid,
        a.exam,
      );
      valid(last.id === b.id, "اختار آخر محاولة للطالب");
      await run("UPDATE attempts SET retry=true WHERE id=?", b.id);
      await log("السماح بإعادة محاولة " + b.id);
      break;
    }
    case "/api/grades-delete": {
      check(staff && owner);
      valid(b.confirm === true);
      const n = await run(
        b.id
          ? "DELETE FROM attempts WHERE finished IS NOT NULL AND id=?"
          : "DELETE FROM attempts WHERE finished IS NOT NULL",
        ...(b.id ? [integer(b.id)] : []),
      );
      await log("حذف نتائج امتحانات " + n.changes);
      break;
    }
    case "/api/student-update": {
      check(staff && owner);
      const target = await one(
        "SELECT id FROM users WHERE role='student' AND NOT archived AND phone=? FOR UPDATE",
        normalize(b.phone),
      );
      check(target, "الطالب مش موجود", 404);
      if (b.action === "reset") {
        await run(
          "UPDATE users SET hash=? WHERE id=?",
          hash(password(b.password)),
          target.id,
        );
      } else if (b.action === "edit") {
        await run(
          "UPDATE users SET name=?,guardian=? WHERE id=?",
          str(b.name, 80, 2),
          guardianNumber(b.guardian, { normalize, valid }),
          target.id,
        );
      } else if (b.action === "delete") {
        valid(b.confirm === true);
        await run(
          "UPDATE users SET archived=true,status='blocked' WHERE id=?",
          target.id,
        );
      } else valid(false);
      if (b.action !== "edit")
        await run("DELETE FROM sessions WHERE uid=?", target.id);
      await log("إدارة طالب #" + target.id + " · " + b.action);
      break;
    }
    default:
      return;
  }
  return { ok: true };
}
module.exports = {
  migration,
  layout,
  publicData,
  adminData,
  examDraft,
  publicLesson,
  action,
  guardianNumber,
};
