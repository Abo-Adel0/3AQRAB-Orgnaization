const en = document.documentElement.lang === "en";
const t = (ar, english) => (en ? english : ar);
const iconPaths = {
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  trophy: "M6 3h12v5c0 10-12 10-12 0z M6 5H2v2q0 6 6 6 M18 5h4v2q0 6-6 6 M12 16v5M7 21h10",
  home: "M3 10 12 3l9 7v11h-6v-7H9v7H3z",
  learn: "M2 8l10-5 10 5-10 5L2 8zm4 3v6q6 5 12 0v-6m4-3v8",
  save: "M6 3h12v18l-6-4-6 4z",
  orders: "M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6M9 12h5",
  bell: "M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zm5 10q2 2 4 0",
  help: "M3 12a9 9 0 1 1 18 0v5a4 4 0 0 1-4 4h-4M3 11h4v6H3zm14 0h4v6h-4z",
  profile: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a8 6 0 0 1 16 0v2",
  lock: "M6 10h12v11H6zM8 10V6a4 4 0 1 1 8 0v4m-4 4v3",
  notes: "M4 3h16v13l-5 5H4zm11 18v-5h5M8 8h8M8 12h6",
  logout: "M10 4H4v16h6M9 12h12m-5-5 5 5-5 5",
  sun: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
  moon: "M20 15A9 9 0 0 1 9 3a9.2 9.2 0 1 0 11 12Z",
  team: "M10 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6M3 20v-2c0-6 14-6 14 0v2M16 4q6 3 0 6M18 14q4 1 4 6",
  gear: "M5 7h14M5 17h14M9 4v6m6 4v6",
  refresh: "M20 10a8 8 0 1 0-1 7M20 4v6h-6",
  check: "M4 12l5 5L20 6",
  send: "M3 4l19 8-19 8 3-8zm3 8h16",
  chart: "M4 20V9m8 11V4m8 16v-7",
};
const ic = (k) => svg(`<path d="${iconPaths[k] || iconPaths.home}"/>`);
const display = (u) => esc((en && u?.name_en) || u?.name || t("الدعم الفني", "Support"));
const iconButton = (a, txt, html) =>
  `<button type="button" data-do="${a}" class="ib" aria-label="${txt}" title="${txt}">${html}</button>`;
const myNav = {
  home: t("نظرة عامة", "Overview"),
  learn: t("كورساتي", "My courses"),
  save: t("المحفوظات", "Saved courses"),
  notes: t("ملاحظاتي", "Notes"),
  orders: t("طلباتي", "Orders"),
  bell: t("الإشعارات", "Notifications"),
  help: t("الدعم الفني", "Support"),
  profile: t("الملف الشخصي", "Edit profile"),
  lock: t("الأمان", "Security"),
};
const badge = () => state.inbox.filter((n) => !n.seen).length;
const countBadge = (n) => (n ? `<b class="bubble">${n > 99 ? "99+" : n}</b>` : "");
const stamp = (u) =>
  `<div class="avatar">${
    u.avatar
      ? `<button type="button" class="photoZoom" data-ac="photo" aria-label="${t("تكبير الصورة","Enlarge photo")}"><img src="/api/avatar?v=${esc(u.avatar.slice(8, 20))}" alt=""></button>`
      : display(u)
          .replace(/^Eng\.|^ك\/ |^c\//, "")
          .slice(0, 1)
          .toUpperCase()
  }</div>`;
const userTab = () => location.hash.split("/")[1] || "home";
const emptyPage = (icon, title, copy, cta = "") =>
  `<div class="empty"><i>${ic(icon)}</i><h4>${title}</h4><p>${copy}</p>${cta}</div>`;
const topTitle = (title, action = "") =>
  `<div class="row spread sectionHead"><h3>${title}</h3>${action}</div>`;
function controls() {
  const light = document.documentElement.dataset.theme === "light";
  $("#account").innerHTML =
    iconButton(
      "theme",
      light ? t("الوضع الداكن", "Dark mode") : t("الوضع الفاتح", "Light mode"),
      ic(light ? "moon" : "sun"),
    ) +
    iconButton("language", en ? "العربية" : "English", en ? "ع" : "EN") +
    (state.user ? iconButton("inbox", myNav.bell, ic("bell") + countBadge(badge())) : "") +
    (isStaff() ? btn(t("الإدارة", "Admin"), "admin", "link topAdmin") : "") +
    btn(
      person + `<span>${state.user ? t("حسابي", "Account") : t("تسجيل الدخول", "Log in")}</span>`,
      state.user ? "profile" : "login",
      "silver",
    );
  $("nav")
    .querySelectorAll(".mobileRoute")
    .forEach((el) => el.remove());
  if (state.user)
    $("nav").insertAdjacentHTML(
      "beforeend",
      `<a class="mobileRoute" href="#profile/home">${t("حسابي", "My account")}</a>${isStaff() ? '<a class="mobileRoute" href="#admin">' + t("الإدارة", "Admin") + "</a>" : ""}`,
    );
  $(".silver").setAttribute("aria-label", $(".silver").textContent);
}
function shell(admin, active, items) {
  let u = state.user;
  const icons = {
    summary: "home",
    books: "books", shipments: "orders",
    competitions: "trophy",
    people: "profile",
    courses: "learn",
    payments: "orders",
    tickets: "help",
    team: "team",
    logs: "notes",
    trash:"trash",
    settings: "gear", grades:"chart", feedback:"notes",
    notifications: "bell",
    account: "profile",
    security: "lock",
  };
  const heading = admin ? t("لوحة الإدارة", "Administration") : t("لوحة الطالب", "Student dashboard");
  work.innerHTML = `<div class="portal"><aside><div class="identity">${stamp(u)}<div><strong dir="auto">${display(u)}</strong><small>${statusText(u.role)} &nbsp; • &nbsp; #${u.id}</small></div></div>
<label class="jumpNav">${ic("gear")}<select aria-label="${t("أقسام اللوحة", "Dashboard sections")}">${Object.entries(
    items,
  )
    .map(([key, label]) => `<option value="${key}" ${key === active ? "selected" : ""}>${label}</option>`)
    .join("")}</select></label>
<div class="rail">${Object.entries(items)
    .map(
      ([k, v]) =>
        `<button data-do="${admin ? "tab" : "studentTab"}" data-key="${k}" class="${active === k ? "current" : ""}">${ic(admin ? icons[k] : k)}${v}${!admin && k === "bell" ? countBadge(badge()) : admin && k === "tickets" ? countBadge(adminData.tickets.filter((x) => !x.closed && !x.answer).length) : ""}</button>`,
    )
    .join("")}</div>
<div class="railFoot">${isStaff() ? btn(ic("gear") + (admin ? t("حسابي", "My account") : t("الإدارة", "Admin")), admin ? "profile" : "admin", "link") : ""}${btn(ic("logout") + t("تسجيل الخروج", "Sign out"), "logout", "link")}</div></aside>
<section class="portalMain"><div class="row spread pageTop"><div><small>3AQRAB &nbsp; / &nbsp; ${heading}</small><h2>${items[active]}</h2></div><div class="row">${iconButton("reload", t("تحديث", "Refresh"), ic("refresh"))}${admin ? btn(t("حسابي", "Account"), "profile", "minor") : btn(t("تصفّح الكورسات", "Explore courses") + arrow, "catalog", "minor")}</div></div><div id="view"></div></section></div>`;
  $(".jumpNav select").onchange = (e) => $('.rail [data-key="' + e.target.value + '"]').click();
  $(".rail .current")?.scrollIntoView({ behavior: "instant", inline: "center", block: "nearest" });
}
function courseStats(c) {
  const files = c.levels.flatMap((l) => l.lessons || []),
    past = state.progress.filter((p) => p.cid === c.id && files.some((x) => x.file === p.lesson)),
    done = past.filter((p) => p.done).length;
  return {
    done,
    total: files.length,
    percent: Math.round((done / Math.max(1, files.length)) * 100),
    last: past[0],
    files,
  };
}
function artwork(c) {
  return `<div class="cover art${c.art}" ${c.art.startsWith("cover-") ? 'style="background-image:url(/api/cover?file=' + c.art + ');background-size:cover;background-position:center"' : ""}></div>`;
}
function bookmark(c) {
  return iconButton(
    "bookmark",
    state.bookmarks.includes(c.id)
      ? t("إزالة من المحفوظات", "Remove bookmark")
      : t("حفظ الكورس", "Save course"),
    ic("save"),
  ).replace(
    'class="ib"',
    `data-id="${c.id}" class="ib bookmark ${state.bookmarks.includes(c.id) ? "selected" : ""}"`,
  );
}
function myCourses(courses) {
  return `<div class="libraryGrid">${courses
    .map((c) => {
      let s = courseStats(c);
      return `<article class="tile">${artwork(c)}<div class="tileBody"><div class="row spread"><h4>${esc(c.title)}</h4>${bookmark(c)}</div>
${c.access ? `<div class="row spread"><small>${s.done} / ${s.total} ${t("درس", "lessons")}</small><em>${s.percent}%</em></div><progress value="${s.percent}" max="100"></progress>` : `<p>${esc(c.descr)}</p>`}
${btn((c.access ? (s.done === s.total ? t("مراجعة الكورس", "Review course") : s.last ? t("كمّل التعلّم", "Continue learning") : t("ابدأ الكورس", "Start course")) : t("تفاصيل الكورس", "Course details")) + arrow, c.access ? "learn" : "detail", "wide", c.id)}</div></article>`;
    })
    .join("")}</div>`;
}
function profile() {
  const u = state.user,
    active = Object.hasOwn(myNav, userTab()) ? userTab() : "home",
    mine = state.courses.filter((c) => c.access),
    saved = state.courses.filter((c) => state.bookmarks.includes(c.id));
  shell(false, active, myNav);
  if (active === "shipments") return Bookshop.orders(false);
  if (active === "grades") return Academy.myGrades();
  const view = $("#view"),
    explore = btn(t("تصفّح الكورسات", "Explore courses") + arrow, "catalog", "primary");
  const courseList = mine.length
    ? myCourses(mine)
    : emptyPage(
        "learn",
        t("أول كورس مستنيك", "Find your first course"),
        t("لما يتفعّل اشتراكك هتلاقي كل المستويات هنا.", "All levels will appear here after activation."),
        explore,
      );
  if (active === "home") {
    let stats = mine.map(courseStats),
      done = stats.reduce((a, s) => a + s.done, 0),
      total = stats.reduce((a, s) => a + s.total, 0),
      pc = Math.round((100 * done) / Math.max(total, 1));
    const latest = mine
      .slice()
      .sort((a, b) => (courseStats(b).last?.updated || 0) - (courseStats(a).last?.updated || 0))[0];
    const hero = `<div class="welcome"><div><div class="overline">${t("مساحة التعلّم", "LEARNING SPACE")}</div><h3>${t("أهلًا،", "Welcome,")} <bdi>${display(u)}</bdi></h3><p>${latest ? esc(latest.title) : t("اختار الكورس اللي يناسبك واحفظه لوقت ما تحب تبدأ.", "Find a course and save it for when you are ready.")}</p>${latest ? btn(t("كمّل التعلّم", "Continue learning") + arrow, "learn", "primary", latest.id) : explore}</div>
 <div class="ring" style="--value:${pc * 3.6}deg"><div><b>${pc}%</b><small>${t("التقدّم الكلي", "Overall")}</small></div></div></div>`;
    view.innerHTML = `${u.status === "active" ? "" : `<div class="notice">${statusText(u.status)} · ${esc(u.note)} ${u.status === "rejected" ? btn(t("إعادة التقديم", "Reapply"), "reapply") : ""}</div>`}${hero}
 <div class="facts">${[
   ["learn", mine.length, t("الكورسات", "Enrolled")],
   ["check", done, t("دروس مكتملة", "Completed lessons")],
   ["save", saved.length, myNav.save],
   ["bell", badge(), t("إشعارات جديدة", "Unread")],
 ]
   .map(
     ([k, n, label]) =>
       `<button data-do="studentTab" data-key="${k === "check" ? "learn" : k}">${ic(k)}<b>${n}</b><small>${label}</small></button>`,
   )
   .join("")}</div>
 ${mine.length ? topTitle(myNav.learn) + myCourses(mine.slice(0, 2)) : topTitle(t("استكشف الكورسات", "Discover courses")) + myCourses(state.courses.filter((c) => c.published).slice(0, 2))}
 ${topTitle(t("آخر الإشعارات", "Recent notifications"), btn(t("عرض الكل", "View all"), "inbox", "link"))}${notificationList(state.inbox.slice(0, 2))}`;
  }
  if (active === "learn") view.innerHTML = courseList;
  if (active === "save")
    view.innerHTML = saved.length
      ? myCourses(saved)
      : emptyPage(
          "save",
          t("مفيش كورسات محفوظة", "No saved courses"),
          t(
            "اضغط على رمز الحفظ جنب أي كورس عشان ترجع له هنا.",
            "Use the bookmark on a course to keep it here.",
          ),
          explore,
        );
  if (active === "profile") view.innerHTML = accountForm();
  if (active === "lock") view.innerHTML = securityForm();
  if (active === "bell") view.innerHTML = inboxView();
  if (active === "help") ticketView(false);
  if (active === "orders")
    view.innerHTML =
      state.orders
        .map(
          (o) =>
            `<div class="box"><div class="row spread"><h4>#${o.id} · ${esc(courseBy(o.cid)?.title || t("كورس مؤرشف", "Archived course"))}</h4><em>${statusText(o.status)}</em></div><small>${fmt(o.created)} · ${price(o.price)} ${o.method ? " · " + statusText(o.method) : ""}</small><p>${esc(o.note)}</p>${o.status === "awaiting" ? btn(t("كمّل الدفع", "Continue payment"), "checkout", "primary", o.id) : o.status === "rejected" && courseBy(o.cid)?.published ? btn(t("مراجعة الطلب", "Review order"), "detail", "", o.cid) : o.status === "paid" && courseBy(o.cid)?.access ? btn(t("افتح الكورس", "Open course"), "learn", "", o.cid) : ""}</div>`,
        )
        .join("") ||
      emptyPage(
        "orders",
        t("مفيش طلبات لسه", "No orders yet"),
        t("هنا تقدر تتابع حالة كل طلب.", "Track every order here."),
        explore,
      );
  if (active === "notes")
    view.innerHTML =
      state.notes
        .map((n, i) => {
          const c = courseBy(n.cid),
            l = c?.access && courseStats(c).files.find((x) => x.file === n.lesson);
          return l
            ? `<div class="box"><small>${esc(c.title)} • ${fmt(n.updated)}</small><h4>${esc(l.title)}</h4><p class="preserve">${esc(n.body)}</p>${btn(t("رجوع للدرس", "Go to lesson"), "jumpNote", "link", i)}</div>`
            : "";
        })
        .join("") ||
      emptyPage(
        "notes",
        t("ملاحظاتك في مكان واحد", "Your lesson notebook"),
        t("افتح أي درس واكتب ملاحظتك تحت الفيديو.", "Add a note below any lesson video."),
      );
}
function accountForm() {
  const u = state.user;
  return `<div class="box"><div class="row">${stamp(u)}<div><h4>${display(u)}</h4><small>${t("عضو منذ", "Joined")} ${fmt(u.created)}</small></div></div>
 <form data-form="avatar"><div class="row"><label>${t("صورة الحساب · PNG أو JPG حتى 5 ميجا", "Profile picture · PNG or JPG up to 5 MB")}<input type="file" name="avatar" required accept="image/png,image/jpeg"></label><button type="submit">${t("رفع الصورة", "Upload")}</button>${u.avatar ? btn(t("إزالة الصورة", "Remove photo"), "no-avatar", "link") : ""}</div><div class="error"></div></form><hr>
 <form data-form="account"><div class="fields">${field("name", t("الاسم بالعربي", "Arabic / display name"), "text", u.name, 'required minlength="2" maxlength="80"')}${field("name_en", t("الاسم بالإنجليزي", "English name"), "text", u.name_en, 'dir="ltr" maxlength="80"')}
 ${field("email", t("البريد الإلكتروني", "Email address"), "email", u.email, 'dir="ltr" ' + (isOwner() ? "" : "required"))}${field("phone", t("رقم الموبايل", "Mobile number"), "tel", u.phone, 'dir="ltr" required ' + (isOwner() ? "readonly" : ""))}</div>
 ${isOwner() ? `<small>${t("رقم الأونر ثابت لحماية صلاحية الحساب.", "Owner phone numbers are fixed.")}</small>` : ""}
 ${u.role==="student"?Academy.guardianField(u.guardian):""}<label>${t("نبذة عنك · حتى ١٥٠٠ حرف", "About you · up to 1,500 characters")}<textarea name="bio" rows="6" maxlength="1500">${esc(u.bio)}</textarea></label>
 ${field("old", t("كلمة المرور الحالية عند تغيير رقم الموبايل أو البريد", "Current password when changing phone or email"), "password", "", 'autocomplete="current-password"')}
 ${submit(t("حفظ البيانات", "Save profile"))}</form></div>`;
}
function securityForm() {
  return `<form class="box" data-form="password"><h3>${t("تغيير كلمة المرور", "Change password")}</h3>${field("old", t("كلمة المرور الحالية", "Current password"), "password", "", 'required autocomplete="current-password"')}${field("password", t("كلمة مرور جديدة • 10 أحرف على الأقل", "New password • minimum 10 characters"), "password", "", 'required minlength="10" maxlength="128" autocomplete="new-password"')}${field("confirm", t("تأكيد كلمة المرور", "Confirm password"), "password", "", 'required autocomplete="new-password"')}${submit(t("تغيير كلمة المرور", "Change password"))}</form><div class="box"><h4>${t("الجلسات المفتوحة", "Active sessions")} · ${state.devices}</h4><p>${t("تغيير كلمة المرور بيخرجك من باقي الأجهزة.", "Changing your password signs you out on other devices.")}</p>${btn(t("تسجيل الخروج من الأجهزة الأخرى", "Sign out other devices"), "devices", "danger")}</div>`;
}

const systemText = {
  "تذكرة جديدة": "New support ticket",
  "تذكرة دعم جديدة": "New support ticket",
  "تم إغلاق التذكرة": "Ticket closed",
  "تم فتح التذكرة": "Ticket reopened",
  "رد جديد على التذكرة": "New ticket reply",
  "مراجعة طلب الانضمام": "Application update",
  "تم تفعيل حسابك": "Account activated",
  "الكورس متاح دلوقتي": "Course unlocked",
  "مراجعة التحويل": "Payment update",
  "تقدر دلوقتي تستكشف الكورسات من حسابك.": "You can now explore courses from your account.",
};
function notificationList(list) {
  return (
    list
      .map(
        (n) =>
          `<article class="box letter ${!n.seen ? "unread" : ""}"><div class="row spread"><h4 dir="auto">${esc((en && n.scope === "system" && systemText[n.title]) || n.title)}</h4><small>${fmt(n.created)}</small></div><p dir="auto" class="preserve">${esc((en && n.scope === "system" && systemText[n.body]) || n.body)}</p>${!n.seen ? btn(ic("check") + t("تحديد كمقروء", "Mark as read"), "read", "link", n.id) : ""}</article>`,
      )
      .join("") ||
    emptyPage(
      "bell",
      t("مفيش إشعارات", "No notifications"),
      t("هنا هتلاقي رسايل الإدارة وتحديثات حسابك.", "Updates from the team will appear here."),
    )
  );
}
function inboxView() {
  return (
    topTitle(
      t("غير مقروء", "Unread") + " · " + badge(),
      badge() ? btn(t("قراءة الكل", "Mark all as read"), "readAll") : "",
    ) + notificationList(state.inbox)
  );
}
async function updateInbox() {
  if (!state?.user || document.hidden) return;
  const uid = state.user.id;
  try {
    const list = await api("inbox");
    if (state.user?.id !== uid) return;
    const newest = list[0] && list[0].id !== state.inbox[0]?.id && !state.inbox.some(n=>n.id===list[0].id);
    if (list.length !== state.inbox.length || list.some((n,i)=>n.id!==state.inbox[i].id||n.title!==state.inbox[i].title||n.body!==state.inbox[i].body||n.seen!==state.inbox[i].seen)) {
      state.inbox = list;
      controls();
      if (location.hash === "#profile/bell") profile();
      else if (newest && !list[0].seen && !panel.open)
        toast(t("عندك إشعار جديد", "You have a new notification"));
    }
  } catch {}
}
setInterval(updateInbox, 15000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) updateInbox();
});
const available = () => adminData.users.filter((x) => x.status !== "blocked");
const groupById = (id) => adminData.groups.find((g) => g.id === Number(id));
const options = (list, selected) =>
  list
    .map(
      (u) =>
        `<option value="${u.id}" ${u.id === selected ? "selected" : ""}>${display(u)} • ${esc(u.phone)}</option>`,
    )
    .join("");
const types = {
  selected: t("شخص أو أكتر", "Choose members"),
  group: t("مجموعة محفوظة", "Saved group"),
  course: t("مشتركو كورس", "Course members"),
  all: t("كل المنظومة", "Everyone"),
};
function picker(selected = []) {
  return `<input type="search" class="pickSearch" placeholder="${t("بحث بالاسم أو الرقم", "Search name or phone")}"><div class="pickList">${available()
    .map(
      (u) =>
        `<label><input type="checkbox" name="uids" value="${u.id}" ${selected.includes(u.id) ? "checked" : ""}><bdi>${display(u)}</bdi><small dir="ltr">${esc(u.phone)}</small></label>`,
    )
    .join("")}</div>`;
}
function pickEvents(root) {
  root.querySelector(".pickSearch").oninput = (e) =>
    root
      .querySelectorAll(".pickList label")
      .forEach(
        (l) => (l.hidden = !l.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase())),
      );
}
function idsFor(f) {
  const data = new FormData(f),
    s = data.get("scope"),
    uids = available().map((u) => u.id);
  if (s === "all") return uids;
  if (s === "group") return (groupById(data.get("group"))?.ids || []).filter((x) => uids.includes(x));
  if (s === "course")
    return adminData.enrollments
      .filter(
        (x) =>
          x.cid === +data.get("cid") &&
          adminData.users.some((u) => u.id === x.uid && u.status === "active"),
      )
      .map((x) => x.uid);
  return data.getAll("uids").map(Number);
}
function announcements(uid = 0) {
  const view = $("#view");
  view.innerHTML = `<form class="box" data-form="message"><div class="row spread"><h3>${t("إشعار جديد", "New notification")}</h3>${btn(t("+ مجموعة جديدة", "+ New group"), "editGroup")}</div>
 <label>${t("مين يستلم الإشعار؟", "Audience")}<select name="scope">${Object.entries(types)
   .map(([k, v]) => `<option value="${k}">${v}</option>`)
   .join("")}</select></label>
 <div data-target="selected">${picker(uid ? [uid] : [])}</div>
 <div data-target="group" hidden>${adminData.groups.length ? `<select name="group">${adminData.groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select>` : `<p>${t("اعمل مجموعة من الزر اللي فوق.", "Create a group using the button above.")}</p>`}</div>
 <div data-target="course" hidden><select name="cid">${adminData.courses.map((c) => `<option value="${c.id}">${esc(c.title)}</option>`).join("")}</select></div>
 <div class="notice" id="audience"></div>
 ${field("title", t("عنوان الإشعار", "Title"), "text", "", 'required maxlength="110"')}${area("body", t("نص الإشعار", "Message"))}${submit(t("مراجعة قبل الإرسال", "Review notification"))}</form>
 ${topTitle(t("المجموعات", "Saved groups"))}
 ${adminData.groups.map((g) => `<div class="box row spread"><b>${esc(g.name)} · ${g.ids.length}</b><div class="row">${btn(t("تعديل", "Edit"), "editGroup", "", g.id)}${btn(t("إزالة", "Remove"), "removeGroup", "danger", g.id)}</div></div>`).join("") || `<p>${t("مفيش مجموعات محفوظة.", "No saved groups yet.")}</p>`}
 ${topTitle(t("سجل الإرسال", "Sent notifications"))}${adminData.sent.map((n) => `<div class="box"><small>${fmt(n.created)} · ${display(n)}</small><h4>${esc(n.title)}</h4><p class="preserve" dir="auto">${esc(n.body)}</p><em>${types[n.scope]} ${esc(n.caption)} · ${t("تمت القراءة", "Read")} ${n.seen} / ${n.total}</em>${Management.controls('notice',n.id)}</div>`).join("") || `<p>${t("لسه مفيش إشعارات مرسلة.", "No messages sent yet.")}</p>`}`;
  const form = view.querySelector("form");
  pickEvents(form);
  function audience() {
    let scope = form.elements.scope.value;
    $$("[data-target]").forEach((el) => (el.hidden = el.dataset.target !== scope));
    $("#audience").textContent =
      t("عدد المستلمين", "Recipients") +
      " · " +
      idsFor(form).length +
      " — " +
      t("الإرسال داخل المنصة فقط", "In-app only");
  }
  form.onchange = audience;
  audience();
}
function ticketView(admin) {
  const list = admin ? adminData.tickets : state.tickets;
  $("#view").innerHTML =
    `<div class="row spread"><p>${t("كل المحادثات والردود في مكان واحد.", "Follow the conversation and manage replies.")}</p>${btn("+ " + t("تذكرة جديدة", "New ticket"), admin ? "startTicket" : "support", "primary")}</div>
 <div class="filters"><input type="search" id="ticketQuery" placeholder="${t("ابحث في التذاكر", "Search tickets")}"><select id="ticketFilter"><option value="all">${t("الكل", "All")}</option><option value="open">${t("مفتوحة", "Open")}</option><option value="closed">${t("مغلقة", "Closed")}</option>${admin ? `<option value="mine">${t("مسندة لي", "Assigned to me")}</option>` : ""}</select></div>
 ${list.map((x) => `<div class="box supportItem" data-status="${x.closed ? "closed" : "open"}" data-assigned="${x.assigned}"><div class="row spread"><h4>#${x.id} · ${esc(x.subject || t("الدعم الفني", "Support"))}</h4><em>${x.closed ? t("مغلقة", "Closed") : x.answer ? t("تم الرد", "Answered") : t("مفتوحة", "Open")}</em></div><small>${admin ? display(x) + " · " : ""}${fmt(x.updated)}</small><p>${esc((x.messages.at(-1)?.body || x.question).slice(0, 155))}</p><div class="row">${btn(t("فتح المحادثة", "View conversation"), "thread", "", x.id)}${admin ? Management.controls('ticket',x.id) : ""}</div></div>`).join("") || emptyPage("help", t("مفيش تذاكر لسه", "No tickets yet"), t("اضغط تذكرة جديدة لبدء محادثة.", "Choose New ticket to start a conversation."))}`;
  function filter() {
    let f = $("#ticketFilter").value;
    $$(".supportItem").forEach(
      (d) =>
        (d.hidden =
          !(
            f === "all" ||
            f === d.dataset.status ||
            (f === "mine" && +d.dataset.assigned === state.user.id)
          ) || !d.textContent.toLowerCase().includes($("#ticketQuery").value.trim().toLowerCase())),
    );
  }
  $("#ticketFilter").onchange = filter;
  $("#ticketQuery").oninput = filter;
}
function startTicket(admin, uid) {
  modal(
    t("تذكرة جديدة", "New ticket"),
    `<form data-form="newTicket">${
      admin
        ? `<label>${t("العضو", "Member")}<select name="uid" required><option value="">${t("اختار العضو", "Choose a member")}</option>${options(
            available().filter((u) => u.id !== state.user.id),
            uid,
          )}</select></label>`
        : ""
    }${field("subject", t("الموضوع", "Subject"), "text", "", 'required maxlength="110"')}${area("question", t("الرسالة", "Message"))}${submit(t("إرسال", "Send"))}</form>`,
  );
}
function thread(id) {
  const admin = location.hash === "#admin" && isStaff(),
    x = (admin ? adminData : state).tickets.find((r) => r.id === id);
  if (!x) return;
  function bubble(actor, name, body, created) {
    return `<div class="chatline ${actor === state.user.id ? "mine" : ""}"><small>${name} • ${fmt(created)}</small><div dir="auto" class="preserve">${esc(body)}</div></div>`;
  }
  modal(
    "#" + id + " · " + esc(x.subject || t("الدعم الفني", "Support")),
    `<div class="row spread">${btn(x.closed ? t("إعادة فتح", "Reopen") : t("إغلاق التذكرة", "Close ticket"), x.closed ? "reopen" : "closeTicket", "", id)}${btn(t("تحديث", "Refresh"), "syncThread", "link", id)}${admin ? Management.controls("ticket",x.id) : ""}</div>
 ${
   admin
     ? `<label>${t("المسؤول عن التذكرة", "Assigned to")}<select id="assign"><option value="">${t("بدون تعيين", "Unassigned")}</option>${options(
         adminData.users.filter((u) => u.role !== "student"),
         x.assigned,
       )}</select></label>`
     : ""
 }
 <div class="thread">${bubble(x.initiator, x.initiator === x.uid ? display(x) : t("الإدارة", "Staff"), x.question, x.created)}${x.messages.map((r) => bubble(r.actor, display(r), r.body, r.created)).join("")}</div>
 ${!x.closed ? `<form data-form="talk" data-id="${id}">${area("answer", t("اكتب ردك", "Your reply"))}${submit(t("إرسال الرد", "Send reply"))}</form>` : ""}`,
  );
  if (admin)
    $("#assign").onchange = async (e) => {
      try {
        await api("assign", { id, uid: +e.target.value });
        x.assigned = +e.target.value;
        let next = e.target;
        next.setAttribute("aria-label", t("تم الحفظ", "Saved"));
        next.parentElement.firstChild.textContent = t("المسؤول · تم الحفظ", "Assigned to · saved");
      } catch (e) {
        error(e);
      }
    };
  $(".thread").scrollTop = $(".thread").scrollHeight;
}
async function extraAction(a, id, el) {
  if (a.startsWith("contest")) return contestAction(a, id, el);
  switch (a) {
    case "theme": {
      const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
      localStorage.setItem("theme", next);
      document.documentElement.dataset.theme = next;
      animate(true);
      controls();
      return;
    }
    case "language":
      document.cookie = "lang=" + (en ? "ar" : "en") + "; Max-Age=31536000; SameSite=Lax; Path=/";
      sessionStorage.setItem("adminSection", activeTab);
      location.assign((en ? "/" : "/english.html") + location.hash);
      return;
    case "studentTab":
      await loadState();
      return go("profile/" + el.dataset.key);
    case "inbox":
      await loadState();
      return go("profile/bell");
    case "read":
    case "readAll":
      state.inbox = await api("read", a === "read" ? { id } : { all: true });
      controls();
      return profile();
    case "bookmark":
      if (!state.user) return auth();
      await api("bookmark", { id, save: !state.bookmarks.includes(id) });
      await loadState();
      if (location.hash.startsWith("#profile")) profile();
      return toast(
        state.bookmarks.includes(id) ? t("تم الحفظ", "Saved") : t("اتشال من المحفوظات", "Bookmark removed"),
      );
    case "devices":
    case "no-avatar":
      await api(a === "devices" ? "other-sessions" : "no-avatar", {});
      return refresh(t("تم الحفظ", "Saved"));
    case "jumpNote": {
      const note = state.notes[id];
      sessionStorage.setItem("lesson-" + note.cid, note.lesson);
      return go("learn-" + note.cid);
    }
    case "openUser":
    case "openAdmin":
      return modal(
        a === "openAdmin" ? t("إضافة أدمن", "Add admin") : t("إضافة طالب", "Add student"),
        `<form data-form="addUser"><input type="hidden" name="role" value="${a === "openAdmin" ? "admin" : "student"}">${field("name", t("الاسم", "Name"))}${field("phone", t("الموبايل", "Phone"), "tel")}${field("email", t("الإيميل", "Email"), "email")}${a==="openUser"?Academy.guardianField():""}${submit(t("إنشاء الحساب", "Create account"))}</form>`,
      );
    case "notifyUser":
      panel.close();
      activeTab = "notifications";
      await dashboard();
      announcements(id);
      window.scrollTo(0, 0);
      return;
    case "editGroup": {
      const g = groupById(id);
      modal(
        t("مجموعة الإشعارات", "Notification group"),
        `<form data-form="group" data-id="${id}">${field("name", t("اسم المجموعة", "Group name"), "text", g?.name)}${picker(g?.ids || [])}${submit(t("حفظ المجموعة", "Save group"))}</form>`,
      );
      pickEvents(panel);
      return;
    }
    case "removeGroup":
      if (confirm(t("إزالة المجموعة من غير حذف الأعضاء؟", "Remove this group? Accounts will be kept."))) {
        await api("remove-group", { id });
        await refresh();
      }
      return;
    case "startTicket":
      return startTicket(true, id);
    case "thread":
      return thread(id);
    case "closeTicket":
    case "reopen":
    case "syncThread":
      if (a !== "syncThread") await api("ticket-status", { id, closed: a === "closeTicket" });
      await refresh();
      return thread(id);
    default:
      return adminAction(a, id, el);
  }
}
async function extraSubmit(a, b, form) {
  if (a === "contestSave") return saveContest(form);
  const saved = t("تم الحفظ", "Saved");
  switch (a) {
    case "account":
      await api("account", b);
      return refresh(saved);
    case "avatar":
      if (!b.avatar?.size || b.avatar.size > 5242880)
        throw Error(t("اختار صورة حتى 5 ميجا", "Choose an image up to 5 MB"));
      await api("avatar", b.avatar);
      return refresh(saved);
    case "password":
      if (b.password !== b.confirm) throw Error(t("كلمتا المرور مختلفتين", "Passwords do not match"));
      await api("password", b);
      return refresh(t("اتغيّرت كلمة المرور", "Password changed"));
    case "note":
      await api("note", { cid: +form.dataset.id, file: form.dataset.file, body: b.body });
      state.notes = (await api("state")).notes;
      return toast(saved);
    case "addUser": {
      let result = await api("create-user", b);
      await refresh();
      return modal(
        t("تم إنشاء الحساب", "Account created"),
        `<p>${t("كلمة مرور مؤقتة بتظهر مرة واحدة. سلّمها لصاحب الحساب بشكل خاص واطلب منه يغيّرها.", "This temporary password is shown once. Share it privately and ask the user to change it.")}</p>${field("temporary",t("كلمة المرور المؤقتة","Temporary password"),"password",result.pwd,'readonly autocomplete="off" dir="ltr"')}`,
      );
    }
    case "group":
      await api("group", { name: b.name, id: +form.dataset.id, ids: idsFor(form) });
      return refresh(saved);
    case "message": {
      const ids = idsFor(form);
      if (!ids.length) throw Error(t("اختار مستلم واحد على الأقل", "Select at least one recipient"));
      const payload = { scope: b.scope, title: b.title, body: b.body, count: ids.length };
      if (b.scope === "selected") payload.ids = ids;
      if (b.scope === "group") payload.group = +b.group;
      if (b.scope === "course") payload.cid = +b.cid;
      modal(
        t("تأكيد الإرسال", "Confirm notification"),
        `<form data-form="announce"><p>${types[b.scope]} • ${ids.length} ${t("مستلم", "recipients")}</p><p>${available()
          .filter((u) => ids.includes(u.id))
          .slice(0, 6)
          .map(display)
          .join(
            " · ",
          )}${ids.length > 6 ? " …" : ""}</p><h4>${esc(b.title)}</h4><p class="preserve">${esc(b.body)}</p>${submit(t("إرسال الآن", "Send now"))}</form>`,
      );
      panel.querySelector("form").payload = payload;
      return;
    }
    case "announce": {
      const result = await api("announce", form.payload);
      return refresh(t("تم الإرسال إلى ", "Sent to ") + result.count);
    }
    case "newTicket": {
      const item = await api("ticket", { ...b, uid: +b.uid || undefined });
      if (!b.uid) {
        panel.close();
        await loadState();
        go("profile/help");
        return toast(t("تم فتح التذكرة", "Ticket opened"));
      }
      await refresh();
      return thread(item.id);
    }
    case "talk":
      await api("reply", { id: +form.dataset.id, answer: b.answer });
      await refresh();
      return thread(+form.dataset.id);
    default:
      return adminSubmit(a, b, form);
  }
}

function translateCatalog(courses) {
  for (const c of courses) {
    const d = state.dictionary || {};
    c.title = d[c.title] || c.title;
    c.descr = d[c.descr] || c.descr;
    for (let l of c.levels) l.name = d[l.name] || l.name;
  }
}
