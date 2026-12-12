/* 3AQRAB Academy · home, lesson assessments and administration */
const Academy = (() => {
  const sections = {
    hero: t("واجهة التسجيل", "Registration"),
    movie: t("الفيديو التعريفي", "Intro video"),
    competitions: t("المسابقات", "Competitions"),
    courses: t("الكورسات", "Courses"),
    books: t("متجر الكتب", "Bookstore"),
    feedback: t("آراء الأعضاء", "Community reviews"),
    faq: t("الأسئلة الشائعة", "FAQ"),
  };
  Object.assign(tabs, {
    grades: t("درجات الامتحانات", "Exam grades"),
    feedback: sections.feedback,
    people: t("الطلاب وطلبات الانضمام", "Students and applications"),
  });
  myNav.grades = t("درجاتي", "My grades");
  const act = (key, label, attrs = "") =>
    `<button type="button" data-ac="${key}" ${attrs}>${label}</button>`;
  const box = (html) => `<div class="box acBox">${html}</div>`;
  const stars = (n) =>
    `<span class="acStars" dir="ltr" aria-label="${n}/5">${"★".repeat(n)}<span>${"☆".repeat(5 - n)}</span></span>`;
  const date = (ms) => (ms ? fmt(Number(ms) / 1000) : "—");
  const stats = (items) =>
    `<div class="acStats">${items.map(([label, value]) => `<div><small>${label}</small><strong>${value}</strong></div>`).join("")}</div>`;
  const table = (heads, rows, caption) =>
    `<div class="acTable" tabindex="0" role="region" aria-label="${caption}"><table><caption>${caption}</caption><thead><tr>${heads.map((h) => `<th scope="col">${h}</th>`).join("")}</tr></thead><tbody>${rows.length ? rows.map((row) => `<tr>${row.map((v) => `<td>${v}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${heads.length}">${t("مفيش نتائج مطابقة", "No matching results")}</td></tr>`}</tbody></table></div>`;
  const guardianField = (value = "") =>
    field(
      "guardian",
      t("رقم ولي الأمر (اختياري)", "Guardian phone (optional)"),
      "tel",
      value,
      'dir="ltr" maxlength="25"',
    );
  const saved = () => refresh(t("تم الحفظ", "Saved"));
  let reviewPage = 0,
    gradeExport,
    studentExport;
  function home() {
    const root = $("#home"),
      layout = state.homeLayout;
    // Only move out-of-order elements so an active video keeps its playback position.
    layout.sections.forEach((key, i) => {
      const el = document.getElementById(key);
      if (root.children[i] !== el)
        root.insertBefore(el, root.children[i] || null);
    });
    const section = $("#feedback");
    section.hidden = !layout.feedback;
    const link = $('nav [href="#feedback"]');
    link.hidden = !layout.feedback;
    if (!layout.feedback) return;
    const list = state.feedback,
      mean = list.length
        ? (list.reduce((n, r) => n + r.stars, 0) / list.length).toFixed(1)
        : "—";
    reviewPage = Math.max(
      0,
      Math.min(reviewPage, Math.ceil(list.length / 6) - 1),
    );
    const preview = list.slice(reviewPage * 6, reviewPage * 6 + 6);
    section.innerHTML = `<div class="acReviewHead"><div><div class="mini">3AQRAB COMMUNITY</div><h2>${t("آراء", "Community")} <em>${t("الأعضاء", "reviews")}</em></h2><p>${t("تجارب الأعضاء مع عقرب", "Members’ experiences with 3AQRAB")}</p></div><div class="acRating"><b>${mean}</b><span>★ / 5</span><small>${list.length} ${t("تقييم", "reviews")}</small></div></div>
    <div class="acReviews">${preview.map((r) => `<article>${stars(r.stars)}${r.body ? `<p dir="auto">${esc(r.body)}</p>` : ""}<footer><strong dir="auto">${display(r)}</strong><time>${date(r.updated)}</time></footer></article>`).join("") || box(t("لسه مفيش تقييمات. شاركنا تجربتك.", "Share the first review."))}</div>
    <div class="row">${act("write-review", state.myFeedback ? t("تعديل تقييمي", "Edit my review") : t("اكتب تقييمك", "Write a review"), 'class="primary"')}${state.myFeedback ? act("own-remove", t("حذف تقييمي", "Remove my review")) : ""}${list.length > 6 ? act("review-prev", "‹", 'aria-label="' + t("السابق", "Previous") + '" ' + (!reviewPage ? "disabled" : "")) + act("review-next", "›", 'aria-label="' + t("التالي", "Next") + '" ' + ((reviewPage + 1) * 6 >= list.length ? "disabled" : "")) : ""}</div>`;
  }
  function writeReview() {
    if (!state.user) return auth(false);
    if (state.user.status !== "active")
      return toast(
        t(
          "التقييم متاح بعد قبول عضويتك",
          "Reviews open after membership approval",
        ),
      );
    const mine = state.myFeedback;
    modal(
      t("تقييمك لعقرب", "Your review"),
      `<form data-acform="review"><fieldset class="acStarPick"><legend>${t("تقييمك من خمس نجوم", "Your rating out of five")}</legend><div dir="ltr">${[1, 2, 3, 4, 5].map((i) => `<label><input type="radio" name="stars" value="${i}" required ${mine?.stars === i ? "checked" : ""}><span aria-hidden="true">★</span><small>${i}</small></label>`).join("")}</div></fieldset><label>${t("اكتب تجربتك (اختياري)", "Write about your experience (optional)")}<textarea name="body" maxlength="1000" rows="4">${esc(mine?.body)}</textarea></label><p>${mine?.visible === false ? t("تقييمك مخفي بواسطة الإدارة.", "Your review is hidden by a moderator.") : t("هيظهر التقييم باسمك في الرئيسية.", "Your name will appear with your review on the homepage.")}</p>${submit(t("نشر التقييم", "Publish review"))}</form>`,
    );
  }
  function moderation() {
    $("#view").innerHTML =
      `<div class="acList">${adminData.feedback.map((r) => box(`<div class="row spread"><b>${esc(r.name)}</b>${stars(r.stars)}</div><p dir="auto">${esc(r.body)}</p><small>${date(r.updated)} · ${r.visible ? t("منشور", "Published") : t("مخفي", "Hidden")}</small><div class="row">${act("moderate", r.visible ? t("إخفاء", "Hide") : t("إظهار", "Show"), `data-id="${r.uid}" data-visible="${!r.visible}"`)}${act("remove-review", t("حذف", "Delete"), `class="danger" data-id="${r.uid}"`)}</div>`)).join("") || box(t("التقييمات هتظهر هنا لما الأعضاء ينشروها.", "Member reviews will appear here."))}</div>`;
  }
  function layoutCard() {
    const layout = state.homeLayout;
    return `<form class="box acLayout" data-acform="layout"><h3>${t("ترتيب أقسام الرئيسية", "Homepage section order")}</h3><p>${t("أول عنصر في القائمة هيظهر أعلى الصفحة. حرّك الأقسام واحفظ الترتيب.", "The first section appears at the top. Move sections and save your order.")}</p><ol>${layout.sections.map((k) => `<li data-section="${k}"><b>${sections[k]}</b><div>${act("move-up", "↑", `aria-label="${t("رفع", "Move up")} ${sections[k]}"`)}${act("move-down", "↓", `aria-label="${t("خفض", "Move down")} ${sections[k]}"`)}</div></li>`).join("")}</ol><label><input type="checkbox" name="visible" ${layout.feedback ? "checked" : ""}> ${t("إظهار قسم الفيدباك", "Show community reviews")}</label>${submit(t("حفظ ترتيب الأقسام", "Save section order"))}</form>`;
  }
  const editorButton = (x, i, j) =>
    act(
      "edit-exam",
      x.exam
        ? t("تعديل امتحان الدرس", "Edit lesson exam")
        : t("+ إضافة امتحان للدرس", "+ Add lesson exam"),
      `class="acExamBtn" data-level-no="${i}" data-lesson-no="${j}"`,
    );
  let editing, examRun;
  function questionRow(q) {
    const options = q.options;
    return `<fieldset class="acQuestion"><legend>${t("السؤال", "Question")}</legend><textarea data-text required maxlength="900" rows="2" aria-label="${t("نص السؤال", "Question text")}">${esc(q.text)}</textarea><small>${t("علّم الدائرة جنب الإجابة الصحيحة.", "Select the circle beside the correct answer.")}</small><div class="acOptions">${options.map((o, i) => optionRow(o, i === q.correct)).join("")}</div><div class="row">${act("add-option", t("+ اختيار", "+ Option"))}${act("drop-question", t("حذف السؤال", "Delete question"), 'class="danger"')}</div></fieldset>`;
  }
  function optionRow(value, correct) {
    return `<div class="acOption"><input type="radio" data-correct aria-label="${t("الإجابة الصحيحة", "Correct answer")}" ${correct ? "checked" : ""}><input type="text" data-option required maxlength="320" aria-label="${t("نص الاختيار", "Answer option")}" value="${esc(value)}">${act("drop-option", "×", `aria-label="${t("حذف الاختيار", "Remove option")}"`)}</div>`;
  }
  function numberQuestions() {
    $$(".acQuestion").forEach((q, i) => {
      q.querySelector("legend").textContent =
        t("السؤال ", "Question ") + (i + 1);
      q.querySelectorAll("[data-correct]").forEach(
        (r) => (r.name = "correct" + i),
      );
    });
  }
  function editExam(el) {
    editing = draft.levels[+el.dataset.levelNo].lessons[+el.dataset.lessonNo];
    const exam = editing.exam || {
      title: "",
      pass: 50,
      questions: [{ text: "", options: ["", ""], correct: 0 }],
    };
    modal(
      t("امتحان الدرس", "Lesson exam"),
      `<form data-acform="exam-edit">${field("title", t("اسم الامتحان", "Exam title"), "text", exam.title, 'required maxlength="140"')}${field("pass", t("نسبة النجاح من ١٠٠", "Pass mark (%)"), "number", exam.pass, 'required min="1" max="100"')}<div id="acQuestions">${exam.questions.map(questionRow).join("")}</div>${act("add-question", t("+ إضافة سؤال", "+ Add question"))}<p>${t("بعد تطبيق التعديل اضغط حفظ الكورس لنشر الامتحان.", "Apply these changes, then save the course to publish the exam.")}</p>${submit(t("تطبيق على الدرس", "Apply to lesson"))}${editing.exam ? act("drop-exam", t("إزالة الامتحان من الدرس", "Remove exam from lesson"), 'class="danger"') : ""}</form>`,
    );
    numberQuestions();
  }
  function saveExam(form, b) {
    const questions = [...form.querySelectorAll(".acQuestion")].map((q) => {
      const options = [...q.querySelectorAll("[data-option]")].map((o) =>
          o.value.trim(),
        ),
        correct = [...q.querySelectorAll("[data-correct]")].findIndex(
          (r) => r.checked,
        );
      if (correct < 0 || new Set(options).size !== options.length)
        throw Error(
          t(
            "راجع الاختيارات وحدد إجابة صحيحة لكل سؤال",
            "Use distinct options and choose one correct answer per question",
          ),
        );
      return {
        text: q.querySelector("[data-text]").value.trim(),
        options,
        correct,
      };
    });
    editing.exam = { title: b.title.trim(), pass: +b.pass, questions };
    panel.close();
    drawLevels();
  }
  const percent = (g) => Math.round((100 * g.score) / g.total);
  const passed = (g) => 100 * g.score >= g.pass * g.total;
  const outcome = (g) =>
    passed(g) ? t("ناجح", "Passed") : t("راسب", "Failed");
  function lesson(c, item) {
    if (!item.exam) return;
    const exam = item.exam,
      latest = state.myGrades.find((g) => g.exam === exam.id);
    const resume = state.openExams.includes(exam.id);
    $(".reading .row").insertAdjacentHTML(
      "afterend",
      box(
        `<h3>${esc(exam.title)}</h3><p>${exam.total} ${t("سؤال", "questions")} · ${t("نسبة النجاح", "Pass mark")} ${exam.pass}%</p>${latest ? `<p>${t("آخر نتيجة", "Latest result")} <b>${latest.score} / ${latest.total} · ${outcome(latest)}</b></p>` : ""}${!latest || latest.retry || resume ? act("start-exam", resume ? t("استكمال الامتحان", "Resume exam") : latest ? t("إعادة الامتحان", "Retake exam") : t("ابدأ الامتحان", "Start exam"), `class="primary" data-cid="${c.id}" data-file="${esc(item.file)}" data-exam="${exam.id}"`) : ""}`,
      ),
    );
  }
  async function startExam(el) {
    const { file, exam, cid } = el.dataset;
    const response = await api("exam-start", { file, exam, cid: +cid });
    examRun = { ...response, file, cid: +cid };
    modal(
      esc(examRun.title),
      `<form data-acform="take-exam">${examRun.questions.map((q, i) => `<fieldset class="acQuestion"><legend>${i + 1}. ${esc(q.text)}</legend>${q.options.map((v, j) => `<label class="acAnswer"><input type="radio" name="answer${i}" required value="${j}"> ${esc(v)}</label>`).join("")}</fieldset>`).join("")}${submit(t("تسليم الإجابات", "Submit answers"))}</form>`,
    );
    restoreAnswers();
  }
  function answerKey() {
    return "exam-answers-" + state.user.id + "-" + examRun.id;
  }
  function restoreAnswers() {
    const form = panel.querySelector("form");
    let answers = {};
    try {
      answers = JSON.parse(sessionStorage.getItem(answerKey()) || "{}");
    } catch {}
    for (const input of form.querySelectorAll("input[type=radio]"))
      input.checked = answers[input.name] === input.value;
    form.onchange = () =>
      sessionStorage.setItem(
        answerKey(),
        JSON.stringify(Object.fromEntries(new FormData(form))),
      );
  }
  function myGrades() {
    const heads = [
      t("الكورس", "Course"),
      t("الدرس", "Lesson"),
      t("الامتحان", "Exam"),
      t("الدرجة", "Score"),
      t("النتيجة", "Result"),
      t("وقت التسليم", "Submitted"),
    ];
    $("#view").innerHTML = table(
      heads,
      state.myGrades.map((g) => [
        esc(g.course_title),
        esc(g.lesson_title),
        esc(g.title),
        g.score + " / " + g.total,
        outcome(g) + " · " + percent(g) + "%",
        date(g.finished),
      ]),
      myNav.grades,
    );
  }
  const select = (id, label, options) =>
    `<label>${label}<select id="${id}">${options.map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join("")}</select></label>`;
  const search = (id, label) =>
    `<label>${label}<input type="search" id="${id}" autocomplete="off"></label>`;
  const exportButton = (kind) =>
    act("export-" + kind, t("تصدير Excel", "Export Excel"), 'class="primary"');
  function paged(target, items, heads, rows, caption) {
    let page = 0;
    function draw() {
      const pageCount = Math.max(1, Math.ceil(items.length / 25));
      target.innerHTML =
        table(
          heads,
          items.slice(page * 25, page * 25 + 25).map(rows),
          caption + ` · ${items.length}`,
        ) +
        `<div class="row acPages"><button type="button" data-prev ${page === 0 ? "disabled" : ""}>${t("السابق", "Previous")}</button><small>${page + 1} / ${pageCount}</small><button type="button" data-next ${page + 1 === pageCount ? "disabled" : ""}>${t("التالي", "Next")}</button></div>`;
      target.querySelector("[data-prev]").onclick = () => {
        page--;
        draw();
      };
      target.querySelector("[data-next]").onclick = () => {
        page++;
        draw();
      };
    }
    draw();
  }
  function grades() {
    const all = adminData.grades;
    const exams = new Map();
    adminData.courses.forEach((c) =>
      c.levels.forEach((l) =>
        l.lessons.forEach((x) => {
          if (x.exam) exams.set(x.exam.id, c.title + " · " + x.exam.title);
        }),
      ),
    );
    const current = new Set(exams.keys());
    all.forEach((g) => {
      if (!exams.has(g.exam))
        exams.set(g.exam, g.course_title + " · " + g.title);
    });
    const title = t("نتائج الامتحانات", "Exam results");
    const heads = [
      t("الطالب", "Student"),
      t("رقم الطالب", "Phone"),
      t("الكورس", "Course"),
      t("الدرس", "Lesson"),
      t("الامتحان", "Exam"),
      t("الدرجة", "Score"),
      t("من", "Out of"),
      t("النسبة %", "Percent"),
      t("صحيح", "Correct"),
      t("خطأ", "Incorrect"),
      t("الحالة", "Status"),
      t("إعادة", "Retake"),
      t("وقت البدء", "Started"),
      t("وقت التسليم", "Submitted"),
    ];
    const values = (g) => [
      g.name,
      g.phone,
      g.course_title,
      g.lesson_title,
      g.title,
      g.score,
      g.total,
      percent(g),
      g.score,
      g.total - g.score,
      outcome(g),
      g.retry ? t("مسموح", "Allowed") : "—",
      date(g.started),
      date(g.finished),
    ];
    $("#view").innerHTML =
      `<div class="row acTools">${exportButton("grades")}${isOwner() ? act("clear-grades", t("حذف جميع النتائج", "Delete all results"), 'class="danger"') : ""}</div><div id="gradeStats"></div><div class="box acFilters">${search("gradeStudent", t("اسم الطالب أو رقمه", "Student name or phone"))}${search("gradeCourse", t("اسم الكورس", "Course name"))}${select("gradeExam", t("الامتحان", "Exam"), [["", t("كل الامتحانات", "All exams")], ...exams])}${select(
        "gradeSort",
        t("الترتيب", "Sort"),
        [
          ["new", t("الأحدث أولًا", "Newest first")],
          ["old", t("الأقدم أولًا", "Oldest first")],
          ["high", t("أعلى درجة", "Highest score")],
          ["low", t("أقل درجة", "Lowest score")],
        ],
      )}</div><div id="gradeTable"></div><details class="box"><summary>${t("تحليل النتائج حسب الامتحان", "Results by exam")}</summary><div id="gradeAnalysis"></div></details>`;
    function filter() {
      const q = $("#gradeStudent").value.trim().toLowerCase(),
        name = $("#gradeCourse").value.trim().toLowerCase(),
        exam = $("#gradeExam").value,
        sort = $("#gradeSort").value;
      const list = all
        .filter(
          (g) =>
            (g.name + " " + g.phone).toLowerCase().includes(q) &&
            g.course_title.toLowerCase().includes(name) &&
            (!exam || g.exam === exam),
        )
        .sort((a, b) =>
          sort === "old"
            ? a.finished - b.finished
            : sort === "new"
              ? b.finished - a.finished
              : (sort === "high" ? -1 : 1) *
                (a.score / a.total - b.score / b.total),
        );
      const wins = list.filter(passed).length,
        avg = (rows) =>
          rows.length
            ? Math.round(
                rows.reduce((s, r) => s + (100 * r.score) / r.total, 0) /
                  rows.length,
              ) + "%"
            : "—";
      $("#gradeStats").innerHTML = stats([
        [t("إجمالي الامتحانات", "Exams"), exams.size],
        [
          t("نسبة النجاح", "Pass rate"),
          list.length ? Math.round((100 * wins) / list.length) + "%" : "—",
        ],
        [t("متوسط الدرجات", "Average score"), avg(list)],
        [t("محاولات ناجحة", "Passed attempts"), wins],
        [t("محاولات راسبة", "Failed attempts"), list.length - wins],
      ]);
      gradeExport = { heads, rows: list.map(values) };
      const latest = new Map();
      for (const r of all) {
        const key = r.uid + "/" + r.exam;
        if (!latest.has(key)) latest.set(key, r.id);
      }
      paged(
        $("#gradeTable"),
        list,
        [...heads, t("إجراءات", "Actions")],
        (g) => [
          ...values(g).map(esc),
          `<div class="row">${latest.get(g.uid + "/" + g.exam) === g.id && current.has(g.exam) && !g.retry ? act("retake", t("السماح بالإعادة", "Allow retake"), `data-id="${g.id}"`) : ""}${isOwner() ? act("delete-grade", t("حذف", "Delete"), `data-id="${g.id}" class="danger"`) : ""}</div>`,
        ],
        title,
      );
      const groups = {};
      for (const g of list) (groups[g.exam] ??= []).push(g);
      $("#gradeAnalysis").innerHTML = table(
        [
          heads[4],
          t("المحاولات", "Attempts"),
          t("متوسط الدرجة", "Average"),
          t("نسبة النجاح", "Pass rate"),
        ],
        Object.entries(groups).map(([key, rows]) => [
          esc(exams.get(key)),
          rows.length,
          avg(rows),
          Math.round((100 * rows.filter(passed).length) / rows.length) + "%",
        ]),
        t("تحليل النتائج", "Exam analysis"),
      );
    }
    $(".acFilters").oninput = filter;
    filter();
  }
  const passFields = () =>
    `<div class="fields">${field("password", t("كلمة المرور الجديدة", "New password"), "password", "", 'required minlength="10" maxlength="128" autocomplete="new-password"')}${field("confirm", t("تأكيد كلمة المرور", "Confirm password"), "password", "", 'required minlength="10" maxlength="128" autocomplete="new-password"')}</div>${act("show-password", t("إظهار كلمة المرور", "Show password"))}`;
  const resetForm = (phone = "") =>
    `<form class="box" data-acform="student-password"><h3>${t("تغيير كلمة سر طالب", "Reset a student password")}</h3>${field("phone", t("رقم الطالب", "Student phone"), "tel", phone, 'required dir="ltr" autocomplete="off"')}${passFields()}${submit(t("تغيير كلمة المرور", "Change password"))}</form>`;
  function studentActions(u) {
    const owner = isOwner(),
      id = `data-id="${u.id}"`;
    return `<div class="row acActions">${act("student-detail", t("تفاصيل", "Details"), id)}${owner ? act("student-edit", t("تعديل", "Edit"), id) + act("student-reset", t("تغيير السر", "Reset password"), id) : ""}
      ${["pending", "rejected"].includes(u.status) ? btn(t("قبول", "Approve"), "accept", "", u.id) : ""}${u.status === "pending" ? btn(t("رفض", "Decline"), "decline", "danger", u.id) : ""}
      ${owner && ["active", "blocked"].includes(u.status) ? btn(u.status === "active" ? t("حظر", "Block") : t("فك الحظر", "Unblock"), u.status === "active" ? "block" : "unblock", "", u.id) : ""}${owner ? act("student-delete", t("حذف", "Delete"), id + ' class="danger"') : ""}</div>`;
  }
  function students() {
    const list = adminData.users.filter((u) => u.role === "student"),
      enrollments = new Map();
    for (const e of adminData.enrollments)
      enrollments.set(e.uid, (enrollments.get(e.uid) || 0) + 1);
    const count = (fn) => list.filter(fn).length,
      subscribed = count((u) => enrollments.has(u.id));
    const heads = [
      "#",
      t("الاسم الكامل", "Full name"),
      t("رقم الطالب", "Student phone"),
      t("رقم ولي الأمر", "Guardian phone"),
      t("الحالة", "Status"),
      t("الكورسات", "Courses"),
      t("تاريخ الإنشاء", "Joined"),
    ];
    const vals = (u) => [
      u.id,
      u.name,
      u.phone,
      u.guardian || "—",
      statusText(u.status),
      enrollments.get(u.id) || 0,
      fmt(u.created),
    ];
    $("#view").innerHTML =
      `<div class="row acTools">${isOwner() ? btn(t("+ إضافة طالب", "+ Add student"), "openUser", "primary") : ""}${exportButton("students")}</div>${stats(
        [
          [t("إجمالي الطلاب", "Total students"), list.length],
          [t("نشطين", "Active"), count((u) => u.status === "active")],
          [t("محظورين", "Blocked"), count((u) => u.status === "blocked")],
          [t("مسجّل لهم ولي أمر", "With guardian"), count((u) => u.guardian)],
          [t("لديهم كورسات", "Enrolled"), subscribed],
          [t("بدون اشتراك", "Not enrolled"), list.length - subscribed],
          [
            t("جدد في ٧ أيام", "New in 7 days"),
            count((u) => Date.now() - u.created * 1000 < 7 * 86400000),
          ],
        ],
      )}${isOwner() ? resetForm() : ""}<div class="box acFilters">${search("studentSearch", t("ابحث بالاسم أو رقم الطالب أو ولي الأمر", "Search name, student or guardian phone"))}${select("studentStatus", t("حالة الحساب", "Account status"), [["", t("الكل", "All")], ...["pending", "active", "blocked", "rejected"].map((k) => [k, statusText(k)])])}</div><div id="studentTable"></div>`;
    function filter() {
      const q = $("#studentSearch").value.trim().toLowerCase(),
        status = $("#studentStatus").value;
      const rows = list.filter(
        (u) =>
          (!status || u.status === status) &&
          [u.name, u.name_en, u.phone, u.guardian, u.id]
            .join(" ")
            .toLowerCase()
            .includes(q),
      );
      studentExport = { heads, rows: rows.map(vals) };
      paged(
        $("#studentTable"),
        rows,
        [...heads, t("إجراءات", "Actions")],
        (u) => [...vals(u).map(esc), studentActions(u)],
        t("قائمة الطلاب", "Student directory"),
      );
    }
    $(".acFilters").oninput = filter;
    filter();
  }
  function studentDetail(u) {
    const courses = adminData.orders.filter(
      (o) => o.uid === u.id && o.status === "paid",
    );
    const results = adminData.grades.filter((g) => g.uid === u.id);
    modal(
      display(u),
      `<p><bdi>${esc(u.phone)}</bdi> · ${statusText(u.status)}</p><p>${esc(u.email)}</p><p>${t("ولي الأمر", "Guardian")} · <bdi>${esc(u.guardian || "—")}</bdi></p><h4>${t("الكورسات المفعلة", "Active courses")}</h4><p>${courses.map((o) => esc(o.title)).join(" · ") || "—"}</p><h4>${t("نتائج الامتحانات", "Exam results")}</h4>${results.map((g) => box(esc(g.title) + " · " + g.score + " / " + g.total)).join("") || "—"}${u.status !== "blocked" ? `<div class="row">${btn(t("إشعار", "Notify"), "notifyUser", "", u.id)}${btn(t("تذكرة دعم", "Support ticket"), "startTicket", "", u.id)}</div>` : ""}`,
    );
  }
  async function click(key, el) {
    const id = +el.dataset.id,
      student = () => adminData.users.find((u) => u.id === id);
    switch (key) {
      case "photo":
        return modal(
          t("صورة الحساب", "Profile picture"),
          `<img class="acFullPhoto" src="/api/avatar?v=${esc(state.user.avatar)}" alt="${display(state.user)}">`,
        );
      case "write-review":
        return writeReview();
      case "review-prev":
        reviewPage--;
        return home();
      case "review-next":
        reviewPage++;
        return home();
      case "moderate":
        await api("feedback-moderate", {
          uid: id,
          visible: el.dataset.visible === "true",
        });
        return saved();
      case "remove-review":
      case "own-remove":
        if (!confirm(t("حذف التقييم؟", "Delete this review?"))) return;
        await api("feedback-remove", key === "own-remove" ? {} : { uid: id });
        return saved();
      case "move-up":
      case "move-down": {
        const li = el.closest("li"),
          other =
            key === "move-up"
              ? li.previousElementSibling
              : li.nextElementSibling;
        if (other) {
          if (key === "move-up") other.before(li);
          else other.after(li);
          el.focus();
        }
        return;
      }
      case "edit-exam":
        return editExam(el);
      case "drop-exam":
        if (
          confirm(
            t(
              "إزالة امتحان الدرس عند حفظ الكورس؟",
              "Remove this exam when the course is saved?",
            ),
          )
        ) {
          editing.exam = null;
          panel.close();
          drawLevels();
        }
        return;
      case "add-question":
        if ($$(".acQuestion").length >= 80) return;
        $("#acQuestions").insertAdjacentHTML(
          "beforeend",
          questionRow({ text: "", options: ["", ""], correct: 0 }),
        );
        numberQuestions();
        return;
      case "drop-question":
        if ($$(".acQuestion").length > 1) {
          el.closest(".acQuestion").remove();
          numberQuestions();
        }
        return;
      case "add-option": {
        const row = el.closest(".acQuestion").querySelector(".acOptions");
        if (row.children.length < 6) {
          row.insertAdjacentHTML("beforeend", optionRow("", false));
          numberQuestions();
        }
        return;
      }
      case "drop-option": {
        const row = el.closest(".acOption");
        if (row.parentNode.children.length > 2) row.remove();
        return;
      }
      case "start-exam":
        return startExam(el);
      case "export-grades":
      case "export-students": {
        const grade = key === "export-grades",
          data = grade ? gradeExport : studentExport;
        return window.exportWorkbook(
          grade ? "3AQRAB-Grades" : "3AQRAB-Students",
          data.heads,
          data.rows,
          !en,
        );
      }
      case "retake":
        await api("exam-retake", { id });
        return saved();
      case "delete-grade":
      case "clear-grades": {
        modal(
          key === "clear-grades"
            ? t("حذف جميع نتائج الامتحانات", "Delete all exam results")
            : t("حذف نتيجة", "Delete result"),
          `<form data-acform="delete-grades" data-id="${id || 0}"><p>${key === "clear-grades" ? t("هيتم حذف كل النتائج، بما فيها النتائج خارج الفلاتر الحالية.", "This removes every result, including results outside the current filters.") : t("هيتم حذف النتيجة المختارة من درجات الطالب.", "This result will be removed from the student’s grades.")}</p><label><input type="checkbox" required> ${t("أؤكد الحذف", "Confirm deletion")}</label>${submit(t("حذف", "Delete"))}</form>`,
        );
        return;
      }
      case "student-detail":
        return studentDetail(student());
      case "student-reset":
        return modal(display(student()), resetForm(student().phone));
      case "student-edit": {
        const u = student();
        return modal(
          t("تعديل بيانات الطالب", "Edit student"),
          `<form data-acform="student-edit" data-id="${u.id}">${field("name", t("الاسم الكامل", "Full name"), "text", u.name, 'required minlength="2" maxlength="80"')}${guardianField(u.guardian)}${submit(t("حفظ", "Save"))}</form>`,
        );
      }
      case "student-delete": {
        const u = student();
        if (
          !confirm(
            t(
              "حذف الطالب من القائمة وإغلاق حسابه مع الاحتفاظ بسجلات درجاته ومدفوعاته؟",
              "Remove the student and close their account while retaining grades and payments?",
            ) +
              " " +
              u.name,
          )
        )
          return;
        await api("student-update", {
          action: "delete",
          phone: u.phone,
          confirm: true,
        });
        return saved();
      }
      case "show-password": {
        let reveal;
        el.form
          .querySelectorAll("[name=password],[name=confirm]")
          .forEach((f) => {
            reveal = f.type === "password";
            f.type = reveal ? "text" : "password";
          });
        el.textContent = reveal
          ? t("إخفاء كلمة المرور", "Hide password")
          : t("إظهار كلمة المرور", "Show password");
        return;
      }
    }
  }
  async function send(form, b) {
    switch (form.dataset.acform) {
      case "layout":
        await api("layout-save", {
          sections: [...form.querySelectorAll("[data-section]")].map(
            (x) => x.dataset.section,
          ),
          feedback: !!b.visible,
        });
        break;
      case "review":
        await api("feedback-save", { stars: +b.stars, body: b.body });
        reviewPage = 0;
        break;
      case "exam-edit":
        return saveExam(form, b);
      case "take-exam": {
        const result = await api("exam-submit", {
          id: examRun.id,
          answers: examRun.questions.map((_, i) => Number(b["answer" + i])),
        });
        sessionStorage.removeItem(answerKey());
        sessionStorage.setItem("lesson-" + examRun.cid, examRun.file);
        await refresh();
        return modal(
          t("نتيجة الامتحان", "Exam result"),
          box(
            `<h2>${result.score} / ${result.total}</h2><p>${outcome(result)} · ${percent(result)}%</p>`,
          ),
        );
      }
      case "delete-grades":
        await api("grades-delete", { id: +form.dataset.id, confirm: true });
        break;
      case "student-edit":
        await api("student-update", {
          phone: adminData.users.find((u) => u.id === +form.dataset.id).phone,
          action: "edit",
          name: b.name,
          guardian: b.guardian,
        });
        break;
      case "student-password":
        if (b.password !== b.confirm)
          throw Error(t("كلمتا المرور مختلفتين", "Passwords do not match"));
        await api("student-update", {
          action: "reset",
          phone: b.phone,
          password: b.password,
        });
        break;
    }
    return saved();
  }
  document.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-ac]");
    if (!el || el.dataset.pending) return;
    el.dataset.pending = "1";
    try {
      await click(el.dataset.ac, el);
    } catch (err) {
      error(err);
    } finally {
      delete el.dataset.pending;
    }
  });
  document.addEventListener(
    "submit",
    async (e) => {
      const form = e.target;
      if (!form.dataset.acform) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const button = form.querySelector("[type=submit]");
      if (button.disabled) return;
      button.disabled = true;
      try {
        await send(form, Object.fromEntries(new FormData(form)));
      } catch (err) {
        error(err, form);
      } finally {
        button.disabled = false;
      }
    },
    true,
  );
  return {
    home,
    layoutCard,
    moderation,
    lesson,
    editorButton,
    myGrades,
    grades,
    students,
    guardianField,
  };
})();
