const slotNames = {
  umrah: t("العمرة", "Umrah"),
  mac: "MacBook",
  iphone: "iPhone",
  dahab: t("دهب", "Dahab"),
  trophy: t("كأس", "Trophy"),
};
const wording = (item, key) => esc((en && item[key + "En"]) || item[key] || item[key + "En"] || "");
function prizeArt(art) {
  const remote = /^prize-[a-f0-9]{64}\.(jpg|png)$/.test(art);
  return `<div class="prizePhoto">${remote ? `<img alt="" src="/api/prize?file=${art}" loading="lazy">` : `<span class="sprite ${esc(art)}">${art === "trophy" ? ic("trophy") : ""}</span>`}</div>`;
}
function countdown(c) {
  return `<div class="competitionClock" data-start="${c.starts || 0}" data-end="${c.ends || 0}" data-pub="${+c.published}"></div>`;
}
function updateCountdowns() {
  const now = state.clock.now + performance.now() - clockAt;
  $$(".competitionClock").forEach((el) => {
    const start = +el.dataset.start,
      end = +el.dataset.end;
    const mode = !+el.dataset.pub
      ? "draft"
      : !start
        ? "soon"
        : now < start
          ? "next"
          : now < end
            ? "open"
            : "ended";
    const labels = {
      draft: t("مسودة", "Draft"),
      soon: t("قريبًا", "Coming soon"),
      next: t("تبدأ بعد", "Starts in"),
      open: t("تنتهي بعد", "Ends in"),
      ended: t("انتهت المسابقة", "Ended"),
    };
    const seconds = Math.max(0, Math.ceil(((mode === "next" ? start : end) - now) / 1000));
    const show = ["next", "open"].includes(mode);
    if (el.dataset.state !== mode) {
      el.dataset.state = mode;
      el.innerHTML = `<span class="statusPip"><i></i>${labels[mode]}</span>${show ? `<div class="digits" dir="ltr">${[t("يوم", "Days"), t("ساعة", "Hours"), t("دقيقة", "Min"), t("ثانية", "Sec")].map((v) => `<span><b></b><small>${v}</small></span>`).join("")}</div>` : ""}`;
    }
    if (show)
      el.querySelectorAll("b").forEach((node, i) => {
        const next = String(
          [
            Math.floor(seconds / 86400),
            Math.floor(seconds / 3600) % 24,
            Math.floor(seconds / 60) % 60,
            seconds % 60,
          ][i],
        ).padStart(2, "0");
        if (node.textContent !== next) node.textContent = next;
      });
  });
}
function drawContests() {
  const target = $("#competitions"),
    list = state.contests || [];
  target.hidden = !list.length;
  $$('a[href="#competitions"]').forEach((x) => (x.hidden = target.hidden));
  target.innerHTML = list
    .map(
      (c) => `<article class="challenge">
 <div class="challengeHead"><div><div class="prizeKicker">${ic("trophy")} 3AQRAB CHALLENGES</div>
 <h2 dir="auto">${wording(c, "title")}</h2>${c.summary ? `<p dir="auto">${wording(c, "summary")}</p>` : ""}</div>${countdown(c)}</div>
 <div class="prizeGrid" style="--cards:${Math.min(c.prizes.length, 4)}">${c.prizes
   .map(
     (
       p,
       i,
     ) => `<button type="button" class="prizeCard" data-do="contestShow" data-id="${c.id}" data-pos="${i}">
 ${prizeArt(p.art)}<span class="prizeName"><bdi>${wording(p, "title")}</bdi>${ic("arrowPrize")}</span></button>`,
   )
   .join("")}</div>
 <div class="contestEnd"><small>${c.starts ? esc(fmt(c.starts / 1000)) + " — " + esc(fmt(c.ends / 1000)) + " · " + t("بتوقيت القاهرة", "Cairo time") : t("المواعيد هتتعلن قريبًا", "Dates to be announced")}</small>
 ${btn(t("تفاصيل المسابقة", "Competition details") + arrow, "contestShow", "link", c.id)}</div></article>`,
    )
    .join("");
  updateCountdowns();
}
iconPaths.arrowPrize = "M6 18 18 6M6 6h12v12";
function showPrize(id, pos) {
  const c = state.contests.find((x) => x.id === id),
    p = c.prizes[pos];
  modal(
    wording(c, "title"),
    `<div class="contestDetail">${p ? prizeArt(p.art) + `<h4 dir="auto">${wording(p, "title")}</h4><p class="preserve" dir="auto">${wording(p, "detail")}</p>` : ""}
 ${countdown(c)}${c.starts ? `<p>${t("البداية", "Start")} · ${fmt(c.starts / 1000)}<br>${t("النهاية", "End")} · ${fmt(c.ends / 1000)}<br>${t("بتوقيت القاهرة", "Cairo time")}</p>` : ""}
 <h4>${t("شروط التحدّي ومعايير التقييم", "Challenge rules and judging criteria")}</h4>
 <p dir="auto" class="preserve">${wording(c, "rules") || t("الإدارة هتعلن تفاصيل التحدّي هنا قريبًا.", "The team will publish the challenge details here soon.")}</p></div>`,
  );
  updateCountdowns();
}
function contestManager() {
  $("#view").innerHTML =
    topTitle(
      t("كل المسابقات", "All competitions"),
      btn(t("+ مسابقة جديدة", "+ New competition"), "contestEdit", "primary"),
    ) +
      adminData.contests
        .map(
          (
            c,
          ) => `<div class="box adminContest"><div class="row spread"><h3>${wording(c, "title")}</h3>${countdown(c)}</div>
 <div class="prizeThumbs">${c.prizes.map((p) => `<div>${prizeArt(p.art)}<small>${wording(p, "title")}</small></div>`).join("")}</div>
 <div class="row">${btn(t("تعديل المسابقة والجوائز", "Edit competition and prizes"), "contestEdit", "primary", c.id)}
 ${btn(c.published ? t("إخفاء", "Unpublish") : t("نشر", "Publish"), "contestToggle", "", c.id)}
 ${btn(t("حذف المسابقة", "Delete competition"), "contestDelete", "danger", c.id)}</div></div>`,
        )
        .join("") || "";
  updateCountdowns();
}
function wallTime(ms) {
  return ms
    ? new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Africa/Cairo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .format(ms)
        .replace(" ", "T")
    : "";
}
const textBox = (name, title, value, max = 4000) =>
  `<label>${title}<textarea dir="auto" name="${name}" maxlength="${max}">${esc(value)}</textarea></label>`;
function prizeRow(p = {}) {
  let art = p.art || "trophy";
  const row = document.createElement("div");
  row.className = "prizeRow";
  row.innerHTML = `<div class="prizeHead"><div class="rowPreview">${prizeArt(art)}</div><div class="row">
 ${btn(t("لأعلى", "Up"), "contestUp") + btn(t("لأسفل", "Down"), "contestDown") + btn(t("حذف", "Delete"), "contestDrop", "danger")}</div></div>
 <div class="fields">${field("prizeName", t("اسم الجائزة", "Prize name"), "text", p.title, 'required maxlength="90"') + field("prizeEnglish", t("الاسم بالإنجليزي", "English name"), "text", p.titleEn, 'dir="ltr" maxlength="90"')}
 ${textBox("prizeDetail", t("تفاصيل الجائزة", "Prize details"), p.detail, 500) + textBox("prizeDetailEn", t("التفاصيل بالإنجليزي", "Details in English"), p.detailEn, 500)}
 <label>${t("صورة الجائزة", "Prize image")}<select name="graphic">${Object.entries(slotNames)
   .map(([k, v]) => `<option value="${k}">${v}</option>`)
   .join(
     "",
   )}${art.startsWith("prize-") ? `<option value="${art}">${t("الصورة الحالية", "Current upload")}</option>` : ""}</select></label>
 <label>${t("أو ارفع صورة جديدة", "Or upload a new image")} · JPG/PNG<input type="file" accept="image/jpeg,image/png" name="uploadImage"></label></div>`;
  const pick = row.querySelector("select"),
    upload = row.querySelector("[type=file]"),
    preview = row.querySelector(".rowPreview");
  pick.value = art;
  pick.onchange = () => {
    upload.value = "";
    preview.innerHTML = prizeArt(pick.value);
  };
  upload.onchange = () => {
    const f = upload.files[0];
    if (!f) return pick.onchange();
    if (f.size > 5242880 || !["image/jpeg", "image/png"].includes(f.type)) {
      pick.onchange();
      return toast(t("اختار صورة JPG أو PNG حتى 5 ميجا", "Use a JPG or PNG up to 5 MB"));
    }
    const r = new FileReader();
    r.onload = () => {
      preview.innerHTML = '<div class="prizePhoto"><img alt=""></div>';
      preview.querySelector("img").src = r.result;
    };
    r.readAsDataURL(f);
  };
  return row;
}
function contestEditor(c = {}) {
  $("#view").innerHTML =
    `<form class="box contestForm" data-form="contestSave" data-id="${c.id || 0}" data-rev="${c.revision || 0}">
 <div class="row spread"><h3>${c.id ? t("تعديل المسابقة", "Edit competition") : t("مسابقة جديدة", "New competition")}</h3>${btn(t("رجوع", "Back"), "contestBack", "link")}</div>
 <div class="fields">${field("title", t("اسم المسابقة", "Competition name"), "text", c.title, 'required maxlength="110"') + field("titleEn", t("الاسم بالإنجليزي", "English name"), "text", c.titleEn, 'dir="ltr" maxlength="110"')}
 ${field("summary", t("وصف مختصر", "Short description"), "text", c.summary, 'maxlength="300"') + field("summaryEn", t("الوصف بالإنجليزي", "Description in English"), "text", c.summaryEn, 'dir="ltr" maxlength="300"')}
 ${textBox("rules", t("المطلوب ومعايير التقييم", "Task and judging criteria"), c.rules) + textBox("rulesEn", t("التفاصيل بالإنجليزي", "Details in English"), c.rulesEn)}
 </div><h4>${t("العدّ التنازلي · توقيت القاهرة", "Countdown · Cairo time")}</h4>
 <small>${t("سيب التاريخين فاضيين لعرض «قريبًا».", "Leave both dates blank to show “Coming soon”.")}</small>
 <div class="fields">${field("starts", t("البداية", "Start"), "datetime-local", wallTime(c.starts), 'dir="ltr"') + field("ends", t("النهاية", "End"), "datetime-local", wallTime(c.ends), 'dir="ltr"')}</div>
 <label><input type="checkbox" name="published" ${c.published ? "checked" : ""}> ${t("نشر على الصفحة الرئيسية", "Publish on the homepage")}</label>
 <h3>${t("الجوائز", "Prizes")}</h3><div id="prizeRows"></div>${btn(t("+ إضافة جائزة", "+ Add prize"), "contestAdd", "minor")}
 ${submit(t("حفظ المسابقة والجوائز", "Save competition and prizes"))}</form>`;
  for (const p of c.prizes || [{}]) $("#prizeRows").append(prizeRow(p));
  window.scrollTo(0, 0);
}
async function contestAction(a, id, el) {
  if (a === "contestShow") return showPrize(id, el.dataset.pos);
  const c = adminData.contests.find((x) => x.id === id);
  const row = el.closest(".prizeRow");
  if (a === "contestEdit") return contestEditor(c);
  if (a === "contestBack") {
    contestManager();
    window.scrollTo(0, 0);
    return;
  }
  if (a === "contestAdd") {
    const next = prizeRow();
    $("#prizeRows").append(next);
    next.querySelector("input").focus();
    return;
  }
  if (a === "contestDrop") {
    if (confirm(t("إزالة الجائزة عند الحفظ؟", "Remove prize when saved?"))) row.remove();
    return;
  }
  if (a === "contestUp") {
    row.previousElementSibling?.before(row);
    return;
  }
  if (a === "contestDown") {
    row.nextElementSibling?.after(row);
    return;
  }
  if (a === "contestDelete") {
    if (!confirm(t("حذف المسابقة وجوائزها نهائيًا؟", "Permanently delete the competition and its prizes?")))
      return;
    await api("remove-contest", { id, revision: c.revision });
  } else if (a === "contestToggle")
    await api("contest", {
      ...c,
      published: !c.published,
      starts: wallTime(c.starts),
      ends: wallTime(c.ends),
    });
  else return;
  return refresh(t("تم الحفظ", "Saved"));
}
async function saveContest(form) {
  const data = {
    id: +form.dataset.id,
    revision: +form.dataset.rev,
    published: form.elements.published.checked,
    prizes: [],
  };
  for (const k of ["title", "titleEn", "summary", "summaryEn", "starts", "ends", "rules", "rulesEn"])
    data[k] = form.elements[k].value;
  if (!!data.starts !== !!data.ends || (data.starts && data.starts >= data.ends))
    throw Error(t("راجع وقت البداية والنهاية", "Check the start and end times"));
  const fields = [...form.querySelectorAll("button,input,textarea,select")].filter((el) => !el.disabled);
  fields.forEach((el) => (el.disabled = true));
  try {
    for (const row of form.querySelectorAll(".prizeRow")) {
      const get = (k) => row.querySelector('[name="' + k + '"]');
      const upload = get("uploadImage").files[0];
      const art = upload ? (await api("upload-prize", upload)).file : get("graphic").value;
      data.prizes.push({
        title: get("prizeName").value,
        titleEn: get("prizeEnglish").value,
        detail: get("prizeDetail").value,
        detailEn: get("prizeDetailEn").value,
        art,
      });
    }
    await api("contest", data);
    await refresh(t("اتحفظت المسابقة والجوائز", "Competition saved"));
  } finally {
    fields.forEach((el) => (el.disabled = false));
  }
}

function serviceCard() {
  return `<section class="box"><div class="row spread"><h3>${t("اتصال المنصة", "Service connections")}</h3>${btn(t("فحص الاتصال", "Check connections"), "serviceCheck", "minor")}</div><div id="serviceResults" aria-live="polite"><p>${t("افحص قاعدة البيانات وتخزين الملفات والصور والفيديو.", "Check database, private storage, images and video.")}</p></div></section>`;
}
async function serviceCheck() {
  const target = $("#serviceResults");
  target.textContent = t("جاري الفحص…", "Checking…");
  try {
    const data = await api("services", {});
    target.innerHTML = [
      ["database", "PostgreSQL"],
      ["storage", "Supabase Storage"],
      ["video", data.provider === "r2" ? "Cloudflare R2" : "Bunny Stream"],
      ["images", "Cloudinary"],
    ]
      .map(
        ([k, label]) =>
          `<div class="row spread"><bdi>${label}</bdi><b style="color:${data[k] ? "var(--mint)" : "#cf724c"}">${data[k] ? t("متصل", "Connected") : t("راجع الإعدادات", "Check configuration")}</b></div>`,
      )
      .join("");
  } catch (e) {
    target.textContent = e.message;
  }
}
