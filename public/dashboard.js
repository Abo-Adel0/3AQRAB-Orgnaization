const tabs = {
  summary: "نظرة عامة",
  people: "طلبات الانضمام والأعضاء",
  payments: "المدفوعات",
  courses: "إدارة الكورسات",
  competitions: "المسابقات والجوائز",
  tickets: "الدعم الفني",
  notifications: "مركز الإشعارات",
  account: "الملف الشخصي",
  security: "الأمان",
  team: "فريق الإدارة",
  settings: "إعدادات الموقع",
  logs: "سجل النشاط",
};
let draft = null;
const empty = (html) => html || '<div class="box">مفيش بيانات هنا حاليًا.</div>';
async function dashboard() {
  adminData = await api("admin");
  if (!isOwner() && ["team", "settings", "logs", "trash"].includes(activeTab)) activeTab = "summary";
  const items = Object.fromEntries(
    Object.entries(tabs).filter(([key]) => isOwner() || !["team", "settings", "logs", "trash"].includes(key)),
  );
  if (!Object.hasOwn(items, activeTab)) activeTab = "summary";
  shell(true, activeTab, items);
  adminView();
}
function adminView() {
  const { users, orders, courses, log, tickets } = adminData,
    students = users.filter((u) => u.role === "student"),
    pending = students.filter((u) => u.status === "pending"),
    review = orders.filter((o) => o.status === "review"),
    paid = orders.filter((o) => o.status === "paid"),
    view = $("#view");
  if (activeTab === "trash") return Management.bin();
  if (activeTab === "books") return Bookshop.manage();
  if (activeTab === "shipments") return Bookshop.orders(true);
  if(activeTab==="people") return Academy.students();
  if(activeTab==="grades") return Academy.grades();
  if(activeTab==="feedback") return Academy.moderation();
  if (activeTab === "competitions") return contestManager();
  if (activeTab === "notifications") return announcements();
  if (activeTab === "account") {
    view.innerHTML = accountForm();
    return;
  }
  if (activeTab === "security") {
    view.innerHTML = securityForm();
    return;
  }
  const money = paid.reduce((n, o) => n + o.price, 0);
  const entry = (
    u,
  ) => `<div class="box searchable"><div class="row spread"><h4>${display(u)} • #${u.id}</h4><em>${statusText(u.status)} · ${statusText(u.role)}</em></div><p><bdi>${esc(u.phone)}</bdi> · ${esc(u.email)} · ${fmt(u.created)}</p><div class="row">
${u.status !== "blocked" && u.id !== state.user.id ? btn("إشعار", "notifyUser", "", u.id) + btn("بدء تذكرة", "startTicket", "", u.id) : ""}
${["pending", "rejected"].includes(u.status) ? btn("قبول الانضمام", "accept", "primary", u.id) : ""}
${u.status === "pending" ? btn("رفض بالسبب", "decline", "danger", u.id) : ""}
${isOwner() && u.role === "student" && ["active", "blocked"].includes(u.status) ? btn(u.status === "active" ? "إيقاف الحساب" : "إعادة التفعيل", u.status === "active" ? "block" : "unblock", "", u.id) : ""}
${activeTab === "team" ? Management.userButton(u) : ""}
${activeTab === "team" && u.role !== "owner" && u.status === "active" ? btn(u.role === "student" ? "إضافة كأدمن" : "إزالة صلاحية الأدمن", u.role === "student" ? "promote" : "demote", "", u.id) : ""}</div></div>`;
  const payment = (o) =>
    `<div class="box searchable"><div class="row spread"><h4>#${o.id} · ${esc(o.title)} · ${price(o.price)}</h4><em>${statusText(o.status)}</em></div><p>${esc(o.name)} · <bdi>${esc(o.phone)}</bdi> · ${fmt(o.created)}</p>${o.proof ? `<p>${statusText(o.method)} · مرجع العملية <bdi>${esc(o.ref)}</bdi></p><div class="row"><a class="link" href="/api/receipt?id=${o.id}" target="_blank" rel="noopener">عرض الإيصال ↗</a>${o.status === "review" ? btn("تأكيد وصول المبلغ", "approve", "primary", o.id) + btn("رفض بالسبب", "reject", "danger", o.id) : ""}</div>` : ""}${o.note ? `<p>${esc(o.note)}</p>` : ""}${Management.controls("payment",o.id,o.status)}</div>`;
  const search = `<input type="search" placeholder="ابحث بالاسم أو الرقم أو الحالة" aria-label="بحث" id="query">`;
  if (activeTab === "summary") {
    let metrics = [
      ["الطلاب", students.length],
      ["طلبات انضمام", pending.length],
      ["إيصالات للمراجعة", review.length],
      ["اشتراكات مفعّلة", paid.length],
      ["الإيراد المؤكّد", price(money)],
      ["تذاكر مفتوحة", tickets.filter((t) => !t.closed).length],
    ];
    view.innerHTML = `<div class="stats">${metrics.map(([name, num]) => `<div class="metric"><small>${name}</small><b>${num}</b></div>`).join("")}</div><div class="notice">التسجيل ${state.clock.open ? "مفتوح" : "مغلق"} • ${esc($("#daily").textContent)}</div><h3>طلبات انضمام جديدة</h3>${empty(pending.slice(0, 5).map(entry).join(""))}<h3>تحويلات للمراجعة</h3>${empty(review.slice(0, 5).map(payment).join(""))}`;
  }
  if (activeTab === "team")
    view.innerHTML =
      topTitle("فريق الإدارة", btn("+ إضافة أدمن", "openAdmin", "primary")) +
      `<p>تقدر ترقّي حساب مقبول بعد التحقق من صاحبه. الأدمن يقدر يقبل الطلبات ويراجع المدفوعات ويدير الكورسات والدعم. إدارة الصلاحيات وإعدادات الموقع للأونرز فقط.</p>` +
      search +
      users
        .filter((u) => u.status === "active")
        .sort((a, b) => Number(a.role === "student") - Number(b.role === "student"))
        .map(entry)
        .join("");
  if (activeTab === "payments")
    view.innerHTML =
      `<h4>الإيراد المؤكد ${price(money)}</h4><p>راجع وصول المبلغ في حساب الاستلام وطابق رقم العملية. صورة الإيصال لوحدها ما تثبتش وصول التحويل.</p>` +
      search +
      empty([...review, ...orders.filter((o) => !o.removed_at && o.status !== "review")].map(payment).join(""));
  if (activeTab === "tickets") return ticketView(true);
  if (activeTab === "courses")
    view.innerHTML =
      btn("إضافة كورس جديد +", "edit", "primary") +
      courses
        .map(
          (c) =>
            `<div class="box row spread"><div><b>${esc(c.title)} · ${c.price ? price(c.price) : "بدون سعر"}</b><p>${c.published ? "منشور" : "مسودة"} · ${c.levels.length} مستويات · ${c.levels.flatMap((l) => l.lessons).length} درس</p></div><div class="row">${btn("تعديل الكورس والدروس", "edit", "", c.id)}${Management.controls("course",c.id)}</div></div>`,
        )
        .join("");
  if (activeTab === "logs")
    view.innerHTML = empty(
      log
        .map(
          (l) =>
            `<div class="box"><b>${esc(l.name)} · ${esc(l.action)}</b><br><small>${fmt(l.created)}</small></div>`,
        )
        .join(""),
    );
  if (activeTab === "settings") {
    const cfg = state.cfg;
    view.innerHTML =
      Academy.layoutCard() + serviceCard() +
      `<form class="box" data-form="settings"><h3>التسجيل بتوقيت القاهرة</h3><select name="mode" aria-label="وضع التسجيل">${Object.entries(
        { auto: "حسب الجدول اليومي", open: "فتح يدوي", closed: "إغلاق يدوي" },
      )
        .map(([k, v]) => `<option value="${k}" ${cfg.mode === k ? "selected" : ""}>${v}</option>`)
        .join(
          "",
        )}</select><div class="fields">${field("start", "ساعة الفتح بنظام 24 ساعة", "number", cfg.start, 'required min="0" max="23"')}${field("end", "ساعة الإغلاق", "number", cfg.end, 'required min="1" max="24"')}</div>${area("caption", "وصف المنصة في الرئيسية", cfg.caption)}<label>English description<textarea dir="ltr" name="captionEn">${esc(cfg.captionEn)}</textarea></label>
<hr><h3>روابط الفوتر</h3><p>سيب الخانة فاضية لتعطيل الرابط. استخدم رابط كامل يبدأ بـ https.</p><div class="fields">${Object.keys(
        linkNames,
      )
        .map((k) => field(k, linkNames[k], "url", cfg.links[k] || "", 'dir="ltr" placeholder="https://"'))
        .join("")}</div>${submit("حفظ التعديلات")}</form>`;
  }
  if ($("#query"))
    $("#query").oninput = (e) =>
      $$(".searchable").forEach(
        (x) => (x.hidden = !x.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase())),
      );
}
function editor(id) {
  draft = id
    ? structuredClone(adminData.courses.find((c) => c.id === id))
    : { id: 0, title: "", descr: "", teacher: "", art: "0", price: 0, published: 0, levels: [] };
  $("#view").innerHTML =
    `<form data-form="course" class="box"><div class="row spread"><h3>${id ? "تعديل الكورس" : "كورس جديد"}</h3>${btn("إلغاء", "cancel")}</div><div class="fields">${field("title", "اسم الكورس", "text", draft.title)}${field("teacher", "المحاضر", "text", draft.teacher, "")}</div>${area("descr", "وصف الكورس", draft.descr)}<div class="fields">${field("price", "السعر بالجنيه، صفر لتعطيل الشراء", "number", draft.price, 'required min="0" max="999999"')}<label>الغلاف<select name="art">${draft.art.startsWith("cover-") ? '<option value="current" selected>الغلاف الحالي</option>' : ""}${["كاميرا", "منشور ضوئي", "ميكروفون"].map((v, i) => `<option value="${i}" ${draft.art == i ? "selected" : ""}>${v}</option>`).join("")}</select></label></div>
<label>رفع غلاف مخصص اختياريًا · JPG أو PNG حتى 5 ميجا<input name="cover" type="file" accept="image/jpeg,image/png"></label><label><input name="published" type="checkbox" ${draft.published ? "checked" : ""}> نشر الكورس في الكتالوج</label><hr><h3>المستويات والدروس</h3><p>ارفع فيديو MP4 لكل درس بحد أقصى 1 جيجا. كل مستوى جديد بيتاح تلقائيًا لمشتركي الكورس. حذف الدرس من القائمة مش بيمسح الملف من القرص.</p><div id="levels"></div>${btn("+ إضافة مستوى", "addLevel")}${submit("حفظ الكورس")}</form>`;
  drawLevels();
}
function drawLevels() {
  $("#levels").innerHTML = draft.levels
    .map(
      (
        l,
        i,
      ) => `<section class="box" data-level="${i}"><div class="row spread"><b>مستوى ${i + 1}</b><div class="row">${i ? btn("نقل لأعلى", "upLevel", "", i) : ""}${btn("إزالة المستوى", "removeLevel", "danger", i)}</div></div>
${field("level" + i, "اسم المستوى", "text", l.name)}${l.lessons.map((x, j) => `<div data-index="${j}" class="box"><div class="row spread"><b>درس ${j + 1}</b>${j ? btn("نقل لأعلى", "upLesson", "", i) : ""}${btn("إزالة", "removeLesson", "danger", i)}</div>${field("lesson" + i + "-" + j, "عنوان الدرس", "text", x.title)}<label>${x.file ? "استبدال الفيديو" : "اختار فيديو"}<input type="file" accept="video/mp4" data-upload="${i}" ${x.file ? "" : "required"}></label><small>${x.file ? "تم رفع الفيديو" : "في انتظار ملف"}</small>${Academy.editorButton(x,i,j)}</div>`).join("")}${btn("+ إضافة درس", "addLesson", "", i)}</section>`,
    )
    .join("");
  $$("[data-level]").forEach((section) => {
    let i = +section.dataset.level,
      l = draft.levels[i];
    section.querySelector("input").oninput = (e) => (l.name = e.target.value);
    section.querySelectorAll("[data-index]").forEach((d) => {
      const x = l.lessons[+d.dataset.index];
      d.querySelector("input").oninput = (e) => (x.title = e.target.value);
      d.querySelector("[data-upload]").onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        let note = d.querySelector("small");
        note.textContent = "جاري رفع الملف…";
        const form = e.target.form;
        form.querySelectorAll("button,input,textarea,select").forEach((v) => (v.disabled = true));
        try {
          if (file.size > 1024 ** 3) throw Error("حجم الملف أكبر من جيجا");
          let data = await window.uploadAsset("upload", file, {}, (pct) => (note.textContent = pct + "%"));
          x.file = data.file;
          e.target.required = false;
          note.textContent = data.file.startsWith("lesson-r2-") ? "تم رفع الفيديو على Cloudflare R2، احفظ الكورس." : "تم رفع الفيديو على Bunny Stream، احفظ الكورس. المعالجة قد تستمر لبعض الوقت.";
        } catch (err) {
          note.textContent = err.message;
          e.target.value = "";
        } finally {
          form.querySelectorAll("button,input,textarea,select").forEach((v) => (v.disabled = false));
        }
      };
    });
  });
}
async function adminAction(a, id, el) {
  if (a === "serviceCheck") return serviceCheck();
  if (a === "tab") {
    activeTab = el.dataset.key;
    await dashboard();
    window.scrollTo({ top: 0, behavior: "instant" });
    return;
  }
  if (a === "cancel") return adminView();
  if (a === "edit") return editor(id);
  if (["addLevel", "addLesson", "removeLevel", "removeLesson", "upLevel", "upLesson"].includes(a)) {
    let list = draft.levels,
      l = list[id],
      j = +el.closest("[data-index]")?.dataset.index;
    if (a.startsWith("remove") && !confirm("إزالة العنصر من القائمة عند الحفظ؟")) return;
    if (a === "addLevel") list.push({ name: "", lessons: [] });
    if (a === "addLesson") l.lessons.push({ title: "", file: "" });
    if (a === "upLevel") [list[id - 1], list[id]] = [l, list[id - 1]];
    if (a === "upLesson") [l.lessons[j - 1], l.lessons[j]] = [l.lessons[j], l.lessons[j - 1]];
    if (a === "removeLevel") list.splice(id, 1);
    if (a === "removeLesson") l.lessons.splice(j, 1);
    return drawLevels();
  }
  const commands = {
    accept: ["member", { status: "active" }, "قبول طلب العضوية"],
    decline: ["member", { status: "rejected" }, "رفض طلب العضوية"],
    block: ["member", { status: "blocked" }, "إيقاف الحساب"],
    unblock: ["member", { status: "active" }, "إعادة تفعيل الحساب"],
    approve: ["decision", { approve: true }, "راجعت الحساب وتأكدت من استلام المبلغ وعايز أفعّل الكورس"],
    reject: ["decision", { approve: false }, "رفض الإيصال"],
    promote: ["role", { role: "admin" }, "تعيين العضو كأدمن بعد التأكد من هويته"],
    demote: ["role", { role: "student" }, "إلغاء صلاحيات الأدمن"],
  };
  if (!commands[a]) return;
  const [endpoint, payload, title] = commands[a];
  let target =
    endpoint === "decision"
      ? adminData.orders.find((o) => o.id === id)
      : adminData.users.find((u) => u.id === id);
  modal(
    title,
    `<form data-form="command"><p>${esc(target.name)} · ${esc(target.phone)} ${endpoint === "decision" ? " · " + esc(target.title) + " · " + price(target.price) : ""}</p>${["decline", "reject"].includes(a) ? area("note", "سبب الرفض اللي هيظهر للطالب") : ""}${submit("تأكيد")}</form>`,
  );
  $("form[data-form=command]").command = [endpoint, { ...payload, id }];
}
async function adminSubmit(a, b, form) {
  if (a === "command") {
    const [endpoint, payload] = form.command;
    await api(endpoint, { ...payload, note: b.note });
  }
  if (a === "reply") await api("reply", { id: +form.dataset.id, answer: b.answer });
  if (a === "settings")
    await api("settings", {
      start: +b.start,
      end: +b.end,
      mode: b.mode,
      caption: b.caption,
      captionEn: b.captionEn,
      links: Object.fromEntries(Object.keys(linkNames).map((k) => [k, b[k]])),
    });
  if (a === "course") {
    let art = b.art === "current" ? draft.art : b.art;
    if (b.cover?.size) {
      if (b.cover.size > 5242880) throw Error("الغلاف أكبر من 5 ميجا");
      art = (await api("upload-cover", b.cover)).file;
    }
    await api("course", {
      ...draft,
      title: b.title,
      teacher: b.teacher,
      price: +b.price,
      descr: b.descr,
      art,
      published: !!b.published,
    });
  }
  await refresh("تم الحفظ");
}
