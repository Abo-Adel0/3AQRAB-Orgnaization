const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const svg = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const arrow = svg('<path d="M20 12H4m7 7-7-7 7-7"/>'),
  person = svg('<circle cx="12" cy="7.5" r="4"/><path d="M4 21c0-8.5 16-8.5 16 0"/>');
const btn = (label, action, cls = "", id = "") =>
  `<button type="button" class="${cls}" data-do="${action}" data-id="${id}">${label}</button>`;
const field = (name, label, type = "text", v = "", attrs = "required") => {
  const input = `<input type="${type}" name="${name}" value="${esc(v)}" ${attrs}>`;
  return type==="password" ? Management.secret(label,input) : `<label>${label}${input}</label>`;
};
const area = (name, label, v = "") =>
  `<label>${label}<textarea required name="${name}">${esc(v)}</textarea></label>`;
const submit = (t) =>
  `<div class="error" role="alert"></div><button class="primary" type="submit">${t}</button>`;
const panel = $("#panel"),
  work = $("#workspace");
const labels = {
  pending: "في انتظار موافقة الإدارة",
  active: "مقبول",
  blocked: "موقوف",
  rejected: "مرفوض",
  awaiting: "بانتظار التحويل",
  review: "جاري مراجعة الإيصال",
  paid: "تم التفعيل",
  student: "طالب",
  admin: "أدمن",
  owner: "أونر",
  vodafone: "فودافون كاش",
  instapay: "إنستا باي",
};
let state,
  adminData,
  clockAt = 0,
  timerId,
  refreshing = false,
  activeTab = sessionStorage.getItem("adminSection") || "summary",
  wanted = null;
const courseBy = (id) => state.courses.find((c) => c.id === +id),
  isOwner = () => state.user?.role === "owner",
  isStaff = () => isOwner() || state.user?.role === "admin";
const statusText = (x) => labels[x] || "—",
  price = (x) => Number(x).toLocaleString("en-US") + " ج.م",
  fmt = (x) =>
    new Date(x * 1000).toLocaleString(en ? "en-GB" : "ar-EG", {
      timeZone: "Africa/Cairo",
      dateStyle: "medium",
      timeStyle: "short",
    });
const linkNames = {
  contact: "تواصل معنا",
  terms: "الشروط والأحكام",
  privacy: "سياسة الخصوصية",
  refund: "سياسة الاسترداد",
  facebook: "Facebook",
  instagram: "Instagram",
  youtube: "YouTube",
  telegram: "Telegram",
  whatsapp: "WhatsApp",
  tiktok: "TikTok",
  developer: "رابط المطور",
};
async function api(name, body, headers = {}) {
  const binary = body instanceof File;
  if (binary) return window.uploadAsset(name, body, headers);
  let r = await fetch(
    "/api/" + name,
    body == null
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: {
            "X-Aqrab": "1",
            "Content-Type": binary ? "application/octet-stream" : "application/json",
            ...headers,
          },
          body: binary ? body : JSON.stringify(body),
        },
  );
  let result = await r.json().catch(() => ({ error: "تعذّر قراءة رد السيرفر" }));
  if (!r.ok || result.error) throw new Error(result.error || "تعذّر الاتصال");
  return result;
}
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(timerId);
  timerId = setTimeout(() => (el.hidden = true), 3900);
}
function modal(title, html) {
  panel.innerHTML = `<button type="button" class="x" data-do="hide" aria-label="إغلاق">×</button><h3>${title}</h3>${html}<div class="error general" role="alert"></div>`;
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
}
function error(e, form) {
  let el = form?.querySelector(".error") || (panel.open ? $(".general") : null);
  if (el) {
    el.textContent = e.message;
    el.scrollIntoView({ block: "nearest" });
  } else toast(e.message);
}
function hour(h) {
  return (h % 12 || 12) + " " + (h % 24 < 12 ? "صباحًا" : "مساءً");
}
function scheduleUI() {
  const { cfg, clock, user } = state;
  $("#status").textContent = clock.open ? "التسجيل مفتوح الآن" : "التسجيل مغلق حاليًا";
  $("#countLabel").textContent = clock.next
    ? clock.open
      ? "التسجيل هيقفل بعد"
      : "التسجيل هيفتح بعد"
    : clock.open
      ? "تقدر تسجّل دلوقتي"
      : "تابعنا عشان تعرف الميعاد الجديد";
  $(".timer").hidden = !clock.next;
  let times = `يوميًا من ${hour(cfg.start)} إلى ${hour(cfg.end)} بتوقيت القاهرة`;
  $("#daily").textContent = clock.next ? times : "مواعيد التسجيل اتغيّرت مؤقتًا";
  $("#hours").textContent =
    `التسجيل ${times}، إلا لو الإدارة غيّرت المواعيد مؤقتًا. أنشئ حسابك واستنى موافقة الإدارة، وبعد القبول اختار الكورس وكمّل الدفع.`;
  let primary = $("#mainAction");
  primary.innerHTML =
    (user
      ? user.status === "active"
        ? "كورساتي"
        : "تابع طلبك"
      : clock.open
        ? "قدّم طلب انضمام"
        : "تصفّح الكورسات") + arrow;
  primary.dataset.do = user
    ? user.status === "active"
      ? "myCourses"
      : "profile"
    : clock.open
      ? "signup"
      : "catalog";
}
function tick() {
  if (state) updateCountdowns();
  if (!state?.clock.next) return;
  let left = Math.max(
    0,
    Math.ceil((state.clock.next - state.clock.now - performance.now() + clockAt) / 1000),
  );
  $$(".timer b").forEach(
    (el, i) =>
      (el.textContent = String(
        [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60][i],
      ).padStart(2, "0")),
  );
  if (!left && !refreshing) syncClock();
}
async function syncClock() {
  if (refreshing || !state) return;
  refreshing = true;
  try {
    let data = await api("clock");
    state.clock = data;
    clockAt = performance.now();
    Object.assign(state.cfg, { start: data.start, end: data.end, mode: data.mode });
    scheduleUI();
    tick();
  } catch {
    await new Promise((r) => setTimeout(r, 4000));
  } finally {
    refreshing = false;
  }
}
setInterval(tick, 500);
setInterval(syncClock, 30000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) syncClock();
});
function footer() {
  const links = state.cfg.links,
    item = (k) =>
      links[k]
        ? `<a href="${esc(links[k])}" target="_blank" rel="noopener noreferrer">${linkNames[k]}</a>`
        : `<span aria-disabled="true">${linkNames[k]}</span>`;
  $("#footer").innerHTML =
    `<div class="footgrid"><div><a class="brand" href="#home"><img src="/images/logo.webp" alt="عقرب"></a><p>منصة عقرب التعليمية<br>اختار مجالك، وكمّل كل مستوى في وقتك.</p></div>
<div><h4>المنصة</h4><a href="#home">الرئيسية</a><a href="#competitions">المسابقات</a><a href="#courses">الكورسات</a>${btn("اتعرّف علينا", "intro", "link")}${btn(state.user ? "حسابي" : "تسجيل الدخول", state.user ? "profile" : "login", "link")}<a href="#books">الكتب</a><a href="#faq">الأسئلة الشائعة</a></div>
<div><h4>الدعم والسياسات</h4>${btn("الدعم الفني", "support", "link")}${["contact", "terms", "privacy", "refund"].map(item).join("")}</div>
<div><h4>تابعنا</h4>${["facebook", "instagram", "telegram", "youtube", "whatsapp", "tiktok"].map(item).join("")}</div></div>
<div class="footnote"><span>© ${new Date().getFullYear()} 3AQRAB Organization • جميع الحقوق محفوظة</span><span dir="ltr">Developed by ${links.developer ? `<a href="${esc(links.developer)}" target="_blank" rel="noopener">Eng. Youssef Adel</a>` : "<b>Eng. Youssef Adel</b>"}</span></div>`;
}
const ready = (c) => c.price > 0 && c.levels.length && c.levels.every((l) => l.count > 0);
function catalog() {
  $("#catalog").innerHTML =
    state.courses
      .filter((c) => c.published)
      .map(
        (
          c,
          i,
        ) => `<article class="course"><div role="img" aria-label="غلاف ${esc(c.title)}" class="cover art${c.art}" ${c.art.startsWith("cover-") ? 'style="background-image:url(/api/cover?file=' + c.art + ');background-size:cover;background-position:center"' : ""}></div><div><div class="row spread"><div class="tag">${c.access ? "مشترك" : ready(c) ? "وصول مدى الحياة" : "قريبًا"}</div>${bookmark(c)}</div><h3>${esc(c.title)}</h3>
<div class="meta">${c.teacher ? esc(c.teacher) + " · " : ""}${c.levels.length} مستويات ${c.levels.some((l) => l.count) ? " · " + c.levels.reduce((n, l) => n + l.count, 0) + " درس" : ""}</div>
<p>${esc(c.descr)}</p><div class="row spread"><b>${c.price ? price(c.price) : "السعر يُعلن قريبًا"}</b>${btn((c.access ? "افتح الكورس" : "تفاصيل الكورس") + arrow, c.access ? "learn" : "detail", "", c.id)}</div></div></article>`,
      )
      .join("") || '<p class="center">الكورسات الجديدة قيد التجهيز.</p>';
}
function detail(id) {
  const c = courseBy(id);
  wanted = c.id;
  let order = state.orders.find((x) => x.cid === c.id && x.status !== "rejected");
  let action = order
    ? btn(order.status === "awaiting" ? "كمّل الدفع" : "تابع حالة الطلب", "myOrders", "primary wide")
    : !ready(c)
      ? '<p class="notice">التسجيل في الكورس ده هيتاح بعد تجهيز الدروس والسعر.</p>'
      : !state.user
        ? btn("سجّل الدخول عشان تشترك", "login", "primary wide")
        : state.user.status !== "active"
          ? btn("تابع طلب الانضمام", "profile", "primary wide")
          : btn("اختار طريقة التحويل · " + price(c.price), "order", "primary wide", id);
  modal(
    esc(c.title),
    `<p>${esc(c.descr)}</p>${c.levels.map((l, i) => `<div class="row spread"><b>${i + 1}. ${esc(l.name)}</b><small>${l.count ? l.count + " درس" : "قريبًا"}</small></div><hr>`).join("")}<p>الدفع مرة واحدة لكل مستويات الكورس ده. المحتوى بيتفتح بعد مراجعة التحويل.</p>${action}`,
  );
}
function auth(signup = false) {
  if (signup && !state.clock.open)
    return modal(
      "التسجيل مغلق",
      `<p>${esc($("#daily").textContent)}</p>${btn("تسجيل الدخول", "login", "primary")}`,
    );
  modal(
    signup ? "طلب انضمام" : "تسجيل الدخول",
    `<p>${signup ? "بعد التسجيل الإدارة هتراجع طلبك قبل ما تدفع." : "ادخل برقم الموبايل اللي سجّلت بيه."}</p><form data-form="${signup ? "signup" : "login"}">
${signup ? field("name", "الاسم بالكامل") + field("email", "البريد الإلكتروني", "email") + Academy.guardianField() : ""}
${field("phone", "رقم الموبايل", "tel", "", 'required dir="ltr" autocomplete="tel" placeholder="01XXXXXXXXX"')}<small>لو من خارج مصر اكتب الرقم بكود الدولة (+).</small>
${field("password", "كلمة المرور", "password", "", `required minlength="10" maxlength="128" autocomplete="${signup ? "new" : "current"}-password"`)}
${signup ? field("confirm", "تأكيد كلمة المرور", "password", "", 'required minlength="10" autocomplete="new-password"') : ""}
${submit(signup ? "ابعت الطلب" : "دخول")}</form>${btn(signup ? "عندي حساب بالفعل" : "أول مرة هنا؟ قدّم طلب انضمام", signup ? "login" : "signup", "link")}`,
  );
}
function checkout(id) {
  const o = state.orders.find((x) => x.id === +id);
  modal(
    "تحويل قيمة الكورس",
    `<h4>${esc(courseBy(o.cid)?.title)} · ${price(o.price)}</h4><p>طلب رقم ${id} · راجع اسم المستلم والمبلغ قبل التحويل، وابعت الإيصال مرة واحدة.</p>
<form data-form="proof" data-id="${id}"><label>طريقة التحويل<select name="method"><option value="vodafone">فودافون كاش</option><option value="instapay">إنستا باي</option><option disabled>حساب بنكي — قريبًا</option></select></label>
<div class="row spread bank"><b dir="ltr" id="number">${state.payment.vodafone}</b>${btn("نسخ الرقم", "copy")}</div>
${field("ref", "رقم العملية", "text", "", 'dir="ltr" required pattern="[A-Za-z0-9_.\\-]{4,80}"')}
${field("proof", "صورة الإيصال · PNG أو JPG حتى 5 ميجا", "file", "", 'required accept="image/jpeg,image/png"')}<small>اخفِ أي بيانات شخصية مش لازمة لمراجعة التحويل. متشاركش أي رقم سري.</small>${submit("إرسال للمراجعة")}</form>`,
  );
  $("select[name=method]").onchange = (e) => ($("#number").textContent = state.payment[e.target.value]);
}
let playerLibrary;
function loadPlayerLibrary() {
  if (window.playerjs?.Player) return Promise.resolve();
  if (!playerLibrary) playerLibrary = new Promise((resolve) => {
    const tag = document.createElement("script");
    tag.src = "https://assets.mediadelivery.net/playerjs/player-0.1.0.min.js";
    tag.onload = resolve;
    tag.onerror = () => { playerLibrary = null; resolve(); };
    document.head.appendChild(tag);
  });
  return Promise.race([playerLibrary, new Promise(resolve => setTimeout(resolve, 5000))]);
}
function learn(id, idx) {
  const c = courseBy(id);
  if (!c?.access) return go("profile");
  let list = c.levels.flatMap((l) => l.lessons),
    progress = state.progress.filter((x) => x.cid === c.id);
  if (!list.length) {
    work.innerHTML = "<p>مفيش دروس متاحة حاليًا.</p>";
    return;
  }
  let current = idx != null ? list[idx] : list.find((x) => x.file === progress[0]?.lesson) || list[0];
  const jump = sessionStorage.getItem("lesson-" + id);
  if (jump) {
    current = list.find((l) => l.file === jump) || current;
    sessionStorage.removeItem("lesson-" + id);
  }
  const source = "/api/lesson?id=" + id + "&file=" + encodeURIComponent(current.file);
  const streamed = current.file.startsWith("lesson-bunny-");
  work.innerHTML = `<div class="reading">${btn("رجوع لكورساتي", "myCourses", "link")}<h3>${esc(c.title)}</h3><lesson-player class="player">
    <div class="lesson-stage">
      ${streamed ? '<div class="stream-slot" role="status"></div>' : `<video playsinline controls controlslist="nodownload nofullscreen noremoteplayback" disablepictureinpicture disableremoteplayback src="${source}"></video>`}
      <div class="viewer-area" aria-hidden="true">
        <div class="viewer-mark"><bdi dir="auto">${esc(state.user.name)}</bdi><bdi dir="ltr">${esc(state.user.phone)}</bdi></div>
      </div>
    </div>
    <button type="button" class="lesson-expand" aria-pressed="false">
      <svg aria-hidden="true" viewBox="0 0 24 24" stroke-linejoin="round" stroke-linecap="round">
        <path class="expand-icon" d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>
        <path class="shrink-icon" d="M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5"/>
      </svg>
    </button>
  </lesson-player><div class="row spread box"><b>${esc(current.title)}</b>${btn("تحديد كمكتمل", "complete")}</div>${c.levels.map((l) => `<h4>${esc(l.name)}</h4>${l.lessons.map((x) => btn(esc(x.title) + (progress.some((p) => p.lesson === x.file && p.done) ? " ✓" : ""), "lesson", "lesson " + (x === current ? "on" : ""), list.indexOf(x))).join("")}`).join("")}</div>`;
  $(".reading .row").insertAdjacentHTML(
    "afterend",
    `<form class="box" data-form="note" data-id="${id}" data-file="${current.file}"><label>${t("ملاحظات الدرس", "Lesson notes")}<textarea name="body" maxlength="4000">${esc(state.notes.find((n) => n.cid === +id && n.lesson === current.file)?.body)}</textarea></label>${submit(t("حفظ الملاحظة", "Save note"))}</form>`,
  );
  Academy.lesson(c,current);
  if (progress.some((x) => x.done && x.lesson === current.file))
    $("[data-do=complete]").textContent = t("مكتمل ✓", "Completed ✓");
  const panelPlayer = $(".reading .player");
  const v = panelPlayer.querySelector("video");
  let last = 0, seconds = progress.find(x => x.lesson === current.file)?.seconds || 0, ended = false, player;
  let switching = false;
  const update = value => {
    if (Number.isFinite(Number(value))) seconds = Math.max(0, Number(value));
    if (!switching && Date.now() - last > 7000 && seconds > 1) save();
  };
  async function save(done = false) {
    last = Date.now();
    const item = { cid: c.id, file: current.file, seconds: Math.floor(v ? v.currentTime || seconds : seconds), done };
    try {
      await api("progress", item);
      state.progress = [
        { ...item, lesson: item.file, updated: Date.now(), done: done || state.progress.find(x => x.cid === c.id && x.lesson === current.file)?.done },
        ...state.progress.filter(p => p.lesson !== current.file || p.cid !== c.id),
      ];
      if (done && panelPlayer.isConnected) {
        $(".lesson.on")?.classList.add("finished");
        toast("تم إكمال الدرس");
        $("[data-do=complete]").textContent = "مكتمل ✓";
      }
    } catch (e) { if (panelPlayer.isConnected) error(e); }
  }
  if (v) {
    v.onloadedmetadata = () => {
      const p = progress.find(x => x.lesson === current.file);
      if (p && !p.done) v.currentTime = Math.min(p.seconds, v.duration || 0);
    };
    v.ontimeupdate = () => update(v.currentTime);
    v.onpause = () => { if (!switching) save(v.ended); };
    v.onended = () => { ended = true; save(true); };
  } else {
    const slot = panelPlayer.querySelector(".stream-slot");
    const mount = async () => {
      slot.textContent = t("جاري تجهيز الفيديو…", "Loading video…");
      try {
        const [data] = await Promise.all([api(source.slice(5) + "&player=1"), loadPlayerLibrary()]);
        if (!slot.isConnected || switching) return;
        const url = new URL(data.url);
        if (data.provider !== "bunny" || url.origin !== "https://player.mediadelivery.net") throw Error("Invalid video player");
        const frame = document.createElement("iframe");
        frame.title = current.title;
        frame.referrerPolicy = "origin";
        frame.allow = "autoplay; encrypted-media; fullscreen 'none'; picture-in-picture 'none'; display-capture 'none'";
        frame.src = url.href;
        slot.replaceChildren(frame);
        if (!window.playerjs?.Player) return;
        player = new window.playerjs.Player(frame);
        player.on("ready", () => {
          if (!frame.isConnected || switching) return;
          const p = progress.find(x => x.lesson === current.file);
          if (p && !p.done && p.seconds > 0) player.setCurrentTime(p.seconds);
        });
        player.on("timeupdate", data => {
          if (!frame.isConnected || switching) return;
          try { if (typeof data === "string") data = JSON.parse(data); update(data?.seconds); } catch {}
        });
        player.on("pause", () => { if (frame.isConnected && !switching) save(ended); });
        player.on("ended", () => { if (frame.isConnected && !switching) { ended = true; save(true); } });
      } catch (e) {
        if (!slot.isConnected || switching) return;
        slot.textContent = e.message;
        const retry = document.createElement("button");
        retry.type = "button";
        retry.textContent = t("إعادة المحاولة", "Retry");
        retry.onclick = mount;
        slot.append(retry);
      }
    };
    mount();
  }
  $("[data-do=complete]").onclick = () => save(true);
  $$("[data-do=lesson]").forEach(b => b.onclick = async () => {
    if (switching) return;
    switching = true;
    if (v) v.pause();
    else if (player) { try { player.pause(); } catch {} }
    await save(v ? v.ended : ended);
    if (player) for (const event of ["ready", "timeupdate", "pause", "ended"]) { try { player.off(event); } catch {} }
    if (panelPlayer.isConnected) learn(id, +b.dataset.id);
  });
}

async function loadState() {
  state = await api("state");
  if (en) translateCatalog(state.courses);
  clockAt = performance.now();
  $("#caption").textContent = en
    ? state.cfg.captionEn ||
      "Pick a course and learn at your own pace. One payment gives you lifetime access to all its levels."
    : state.cfg.caption;
  controls();
  scheduleUI();
  tick();
  catalog();

  footer();
  drawContests();
  Academy.home();
  Bookshop.home();
}
function go(hash) {
  panel.close();
  $(".bar").classList.remove("expanded");
  if (location.hash === "#" + hash) route();
  else location.hash = hash;
}
async function route() {
  if (!state) return;
  let hash = location.hash.slice(1) || "home";
  $(".bar").classList.remove("expanded");
  $$("nav a").forEach((a) => a.classList.toggle("active", a.hash === "#" + hash));
  const account =
    hash.startsWith("profile/") || ["profile", "admin"].includes(hash) || /^learn-\d+$/.test(hash);
  if (account && !state.user) {
    go("home");
    auth();
    return;
  }
  if (account) $("#intro").pause();
  work.hidden = !account;
  $("#home").hidden = account;
  if (!account) {
    work.innerHTML = "";
    if (["faq", "courses", "movie", "competitions","feedback","hero","books"].includes(hash)) $("#" + hash).scrollIntoView();
    else window.scrollTo(0, 0);
    return;
  }
  window.scrollTo(0, 0);
  try {
    if (hash === "admin" && isStaff()) await dashboard();
    else if (hash.startsWith("learn-")) learn(+hash.split("-")[1]);
    else profile();
  } catch (e) {
    error(e);
  }
}
async function refresh(msg) {
  panel.close();
  await loadState();
  await route();
  if (msg) toast(msg);
}
async function doAction(a, id, el) {
  switch (a) {
    case "login":
      return auth();
    case "signup":
      return auth(true);
    case "menu":
      return $(".bar").classList.toggle("expanded");
    case "hide":
      panel.close();
      return;
    case "intro":
      if ($("#home").hidden) {
        location.hash = "movie";
        work.hidden = true;
        $("#home").hidden = false;
      }
      $("#movie").scrollIntoView({ block: "center" });
      $(".poster").hidden = true;
      return $("#intro").play();
    case "catalog":
      return go("courses");
    case "myOrders":
      return go("profile/orders");
    case "myCourses":
      return go("profile/learn");
    case "profile":
    case "admin":
      await loadState();
      return go(a === "profile" ? "profile/home" : a);
    case "learn":
      return go("learn-" + id);
    case "detail":
      return detail(id);
    case "logout":
      await api("logout", {});
      await loadState();
      return go("home");
    case "reload":
      return refresh("تم تحديث البيانات");
    case "password":
      return go("profile/lock");
    case "support":
      return state.user ? startTicket(false) : auth();
    case "reapply":
      await api("reapply", {});
      return refresh("تم إرسال الطلب");
    case "order":
      await api("order", { cid: id, price: courseBy(id).price });
      await loadState();
      return checkout(state.orders.find((o) => o.cid === id && o.status === "awaiting").id);
    case "checkout":
      return checkout(id);
    case "copy":
      await navigator.clipboard.writeText($("#number").textContent);
      el.textContent = "تم النسخ";
      return;
    case "lesson":
    case "complete":
      return;
    default:
      return extraAction(a, id, el);
  }
}
document.addEventListener("click", async (e) => {
  let el = e.target.closest("[data-do]");
  if (!el) {
    if (e.target.closest("nav")) $(".bar").classList.remove("expanded");
    return;
  }
  if (el.dataset.busy) return;
  el.dataset.busy = "1";
  try {
    await doAction(el.dataset.do, +el.dataset.id, el);
  } catch (e) {
    error(e);
  } finally {
    delete el.dataset.busy;
  }
});
$("#intro").onended = () => ($(".poster").hidden = false);
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  let form = e.target,
    data = new FormData(form),
    b = Object.fromEntries(data),
    a = form.dataset.form,
    button = form.querySelector("button[type=submit]");
  if (!button || button.disabled) return;
  button.disabled = true;
  form.querySelector(".error").textContent = "";
  try {
    if (["signup", "login"].includes(a)) {
      if (a === "signup" && b.confirm !== b.password) throw Error("كلمتا المرور مختلفتين");
      await api(a, b);
      panel.close();
      await loadState();
      if (Bookshop.resumeOrder()) return;
      if (wanted && state.user.status === "active" && courseBy(wanted) && !courseBy(wanted).access) {
        detail(wanted);
        wanted = null;
      } else {
        wanted = null;
        go(isStaff() ? "admin" : "profile");
      }
    } else if (a === "proof") {
      if (!b.proof?.size || b.proof.size > 5 * 1024 * 1024) throw Error("اختار صورة لحد 5 ميجا");
      await api("proof?id=" + form.dataset.id, b.proof, {
        "X-Method": b.method,
        "X-Reference": b.ref.trim(),
      });
      panel.close();
      await loadState();
      go("profile/orders");
      toast("الإيصال اتبعت للإدارة");
    } else await extraSubmit(a, b, form);
  } catch (e) {
    error(e, form);
  } finally {
    button.disabled = false;
  }
});
let stopScene;
function animate(switched=false) {
  stopScene?.();
  const daylight=document.documentElement.dataset.theme==="light";
  const source = $(daylight ? ".gateDay" : ".gateNight");
  source.loading="eager";
  if ((daylight && switched) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let canvas = $(".scene canvas"),
    g = canvas.getContext("2d");
  canvas.width = 1200;
  canvas.height = 800;
  let start = performance.now(),
    last = 0,
    visible = true;
  // Draw a brief layer of silver contours from the actual entrance and crowd.
  const edges = document.createElement("canvas");
  edges.width = 900;
  edges.height = 600;
  if(!switched)source.classList.add("drawing");
  let cancelled=false, raf=0, decoded=false;
  const mask = document.createElement("canvas");
  mask.width = 300;
  mask.height = 200;
  const brush = mask.getContext("2d");
  const soft = document.createElement("canvas");
  soft.width = 300;
  soft.height = 200;
  const fade = soft.getContext("2d");
  const glow = g.createRadialGradient(600, 440, 10, 600, 440, 640);
  glow.addColorStop(0, "#d3fff5");
  glow.addColorStop(0.18, "#94d7bb");
  glow.addColorStop(0.5, "#285845");
  glow.addColorStop(1, "#030706");
  const reflection = g.createLinearGradient(510, 0, 690, 0);
  for (const [offset, colour] of [
    [0, "#8afcc400"],
    [0.35, "#baffdf85"],
    [0.5, "#eafffaea"],
    [0.65, "#baffdf85"],
    [1, "#8afcc400"],
  ])
    reflection.addColorStop(offset, colour);
  if(!switched)source
    .decode()
    .then(() => {
      if(cancelled)return;
      decoded=true;
      const ctx = edges.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(source, 0, 0, 900, 600);
      const frame = ctx.getImageData(0, 0, 900, 600),
        a = frame.data;
      for (let i = 0; i < a.length - 3604; i += 4) {
        const lum = a[i + 1];
        const delta = Math.abs(lum - a[i + 5]) + Math.abs(lum - a[i + 3601]);
        a[i] = daylight?110:190;
        a[i + 1] = daylight?84:255;
        a[i + 2] = daylight?52:234;
        a[i + 3] = Math.min(225, Math.max(0, delta - 14) * 2);
      }
      ctx.clearRect(0, 0, 900, 600);
      ctx.putImageData(frame, 0, 0, 0, 0, 899, 599);
      start = performance.now();
    })
    .catch(() => { if(!cancelled)source.classList.remove("drawing"); });

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
  });
  observer.observe(canvas);
  stopScene=()=>{
    cancelled=true;
    cancelAnimationFrame(raf);
    observer.disconnect();
    source.classList.remove("drawing");
    g.clearRect(0,0,1200,800);
  };
  let particles = Array.from({ length: 135 }, () => [
    Math.random() * 1200,
    Math.random() * 800,
    Math.random() * 1.5,
    Math.random() * 6,
  ]);
  function frame(t) {
    raf=requestAnimationFrame(frame);
    if (!decoded && source.classList.contains("drawing"))return;
    if (!visible || t - last < 33) return;
    last = t;
    g.clearRect(0, 0, 1200, 800);
    let f = (t - start) / 1000;
    if (source.classList.contains("drawing")) {
      // The distant groups appear first. Use overlapping feathered masks to avoid vertical seams.

      brush.clearRect(0, 0, 300, 200);
      const sweep = (x, y, width, end, alpha) => {
        const grad = brush.createLinearGradient(0, end - 9, 0, end);
        grad.addColorStop(0, "rgba(255,255,255," + alpha + ")");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        brush.fillStyle = grad;
        brush.fillRect(x, y, width, Math.max(0, end - y));
      };
      sweep(-10, -10, 320, Math.min(126, Math.max(0, f * 56)), 1);
      const groups = [
        [570, 632, 4.65],
        [495, 570, 2.12],
        [632, 708, 2.34],
        [407, 495, 2.68],
        [708, 807, 2.91],
        [322, 407, 3.17],
        [807, 892, 3.42],
        [222, 322, 3.72],
        [892, 984, 3.98],
        [0, 222, 4.26],
        [984, 1200, 4.47],
      ];
      for (const [left, right, delay] of groups) {
        const step = Math.max(0, Math.min(1, (f - delay) / 0.96));
        if (!step) continue;
        sweep(
          Math.floor(left / 4),
          114,
          Math.ceil(right / 4) - Math.floor(left / 4),
          114 + 96 * (1 - Math.pow(1 - step, 2)),
          Math.min(1, step * 1.8),
        );
      }
      g.save();
      g.drawImage(source, 0, 0, 1200, 800);
      g.globalAlpha = Math.min(0.72, Math.max(0, (5.65 - f) * 0.76));
      g.drawImage(edges, 0, 0, 1200, 800);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "destination-in";
      fade.clearRect(0, 0, 300, 200);
      fade.filter = "blur(3px)";
      fade.drawImage(mask, 0, 0);
      g.drawImage(soft, 0, 0, 1200, 800);
      g.restore();
      if (!daylight && f > 1.92) {
        g.save();
        g.globalCompositeOperation = "destination-over";
        g.globalAlpha = Math.min(1, (f - 1.92) * 2.6, Math.max(0, (5.7 - f) * 3));
        g.fillStyle = reflection;
        g.fillRect(510, 450, 180, 350);
        g.fillStyle = glow;
        g.fillRect(0, 448, 1200, 352);
        g.restore();
      }
      if (f >= 5.7) source.classList.remove("drawing");
    }
    if(daylight){
      if(!source.classList.contains("drawing"))stopScene();
      return;
    }
    for (let [x, y, r, p] of particles) {
      g.fillStyle = "rgba(156,255,214," + (0.38 + 0.32 * Math.sin(f + p)) + ")";
      g.beginPath();
      g.arc(x + 10 * Math.sin(f * 0.2 + p), (y + 800 - ((f * (5 + r * 6)) % 800)) % 800, r, 0, Math.PI * 2);
      g.fill();
    }
    let halo = g.createRadialGradient(600, 475, 0, 600, 475, 187);
    halo.addColorStop(0, "rgba(151,255,225," + (0.28 + 0.15 * Math.sin(f * 1.4)) + ")");
    halo.addColorStop(1, "transparent");
    g.fillStyle = halo;
    g.fillRect(390, 275, 420, 415);
    if (!switched && f < 2.25) {
      g.strokeStyle = "#beffea";
      g.globalAlpha = Math.min(1, (2.25 - f) * 2);
      g.lineWidth = 1.4;
      g.setLineDash([1600 * Math.min(f / 1.85, 1), 3000]);
      for (let s of [-1, 1]) {
        g.beginPath();
        g.moveTo(600, 24);
        for (let [x, y] of [
          [26, 40],
          [26, 66],
          [36, 66],
          [42, 100],
          [73, 100],
          [89, 160],
          [119, 160],
          [135, 247],
          [205, 260],
          [217, 333],
          [200, 333],
          [190, 530],
          [81, 530],
          [81, 370],
          [0, 370],
        ])
          g.lineTo(600 + x * s, y);
        g.stroke();
      }
      g.globalAlpha = 1;
      g.setLineDash([]);
    }
  }
  raf=requestAnimationFrame(frame);
}
window.addEventListener("hashchange", route);
window.addEventListener("DOMContentLoaded", async () => {
  sessionStorage.removeItem("adminSection");
  animate();
  try {
    await loadState();
    await route();
  } catch (e) {
    toast(e.message || "تعذّر فتح المنصة، شغّل السيرفر وحدّث الصفحة");
  }
});
