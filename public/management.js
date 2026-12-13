const Management = (() => {
  tabs.trash = t("المحذوفات", "Trash");
  const eye = svg(
    '<path d="M2 12s3.8-7 10-7 10 7 10 7-3.8 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  );
  const eyeOff = svg(
    '<path d="m3 3 18 18M9 5.4A10 10 0 0 1 12 5c6 0 10 7 10 7a22 22 0 0 1-3.2 4M6 6.8A21 21 0 0 0 2 12s4 7 10 7c1.9 0 3.2-.4 4.5-1M10 10a3 3 0 0 0 4 4"/>',
  );
  const show = t("إظهار كلمة المرور", "Show password"),
    hide = t("إخفاء كلمة المرور", "Hide password");
  let index = 0;
  function secret(label, input) {
    const id = "pw-" + ++index;
    return `<div class="secureField"><label for="${id}">${label}</label><div class="secretInput">${input.replace("<input ", `<input id="${id}" `)}<button type="button" class="passEye" title="${show}" aria-label="${show}" aria-controls="${id}" aria-pressed="false">${eye}</button></div></div>`;
  }
  function toggle(el, visible) {
    const input = el.previousElementSibling;
    input.type = visible ? "text" : "password";
    el.setAttribute("aria-pressed", String(visible));
    el.title = visible ? hide : show;
    el.setAttribute("aria-label", el.title);
    el.innerHTML = visible ? eyeOff : eye;
  }
  function protect(root) {
    root
      .querySelectorAll(".passEye[aria-pressed=true]")
      .forEach((el) => toggle(el, false));
  }
  panel.addEventListener("close", () => protect(panel));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) protect(document);
  });
  const labels = {
    course: t("كورس", "Course"),
    book: t("كتاب", "Book"),
    ticket: t("تذكرة", "Ticket"),
    notice: t("إشعار", "Notification"),
    payment: t("دفعة", "Payment"),
    shipment: t("طلب كتاب", "Book order"),
    student: t("طالب", "Student"),
  };
  const lists = {
    course: "courses",
    book: "books",
    ticket: "tickets",
    notice: "sent",
    payment: "orders",
    shipment: "bookOrders",
  };
  const edits = {
    notice: t("تعديل الإشعار", "Edit notification"),
    ticket: t("تعديل التذكرة", "Edit ticket"),
    shipment: t("تعديل بيانات الشحن", "Edit shipping details"),
    payment: t("تعديل الملاحظة", "Edit note"),
  };
  const change = t("تغيير كلمة المرور", "Change password");
  const remove = t("حذف", "Delete"),
    restore = t("استعادة", "Restore"),
    purge = t("حذف نهائي", "Delete permanently"),
    archive = t("أرشفة", "Archive");
  function button(op, kind, id, title, cls = "") {
    return `<button type="button" data-manage="${op}" data-kind="${kind}" data-id="${id}" class="${cls}">${title}</button>`;
  }
  function controls(kind, id, status) {
    if (!isOwner()) return "";
    const financial = kind === "shipment" || kind === "payment",
      canRemove =
        !financial ||
        ["delivered", "returned", "cancelled", "paid", "rejected"].includes(
          status,
        );
    return `<div class="row mgControls">${edits[kind] ? button("edit", kind, id, edits[kind]) : ""}${canRemove ? button("remove", kind, id, financial ? archive : remove, financial ? "" : "danger") : ""}</div>`;
  }
  function userButton(u) {
    return isOwner()
      ? (u.role !== "student"
          ? button("name", "user", u.id, t("تعديل الاسم", "Edit name"))
          : "") + button("password", "user", u.id, change)
      : "";
  }
  function resetForm(phone = "") {
    const target = phone && adminData.users.find((u) => u.phone === phone);
    const attrs =
      'required minlength="10" maxlength="128" autocomplete="new-password"';
    return `<form class="box mgForm" data-manage-form="password" data-target="${target?.id || ""}" autocomplete="off">
    ${target ? `<em>${statusText(target.role)} · #${target.id}</em>` : `<h3>${t("تغيير كلمة مرور حساب", "Reset an account password")}</h3>`}
    <p>${target ? t("بعد الحفظ، صاحب الحساب هيحتاج يسجّل الدخول تاني على الأجهزة التانية.", "Saving signs this account out on other devices.") : t("اكتب رقم طالب أو أدمن أو أونر. بعد الحفظ هيحتاج يسجّل الدخول تاني على الأجهزة التانية.", "Enter a student, admin or owner phone. This signs the account out on other devices.")}</p>
    <div class="fields">${field("phone", t("رقم الحساب المطلوب", "Account phone"), "tel", phone, 'required dir="ltr" autocomplete="off" ' + (target ? "readonly" : ""))}
    ${field("old", t("كلمة مرورك أنت للتأكيد", "Your own current password"), "password", "", 'required maxlength="128" autocomplete="current-password"')}</div>
    <div class="fields">${field("password", t("كلمة المرور الجديدة للحساب", "New account password"), "password", "", attrs)}${field("confirm", t("تأكيد كلمة المرور الجديدة", "Confirm new password"), "password", "", attrs)}</div>
    <small>${t("من 10 إلى 128 حرفًا", "10 to 128 characters")}</small>${submit(change)}</form>`;
  }
  function bin() {
    if (!isOwner()) return;
    const rows = adminData.trash;
    $("#view").innerHTML =
      `<div class="box mgIntro"><div class="row spread"><h3>${t("المحذوفات والأرشيف", "Trash and archive")} · ${rows.length}</h3>${ic("trash")}</div>
    <p>${t("الاستعادة بترجّع العنصر لحالته السابقة. السجلات المرتبطة بطلبات أو درجات بتفضل محفوظة لحماية حقوق الطلاب.", "Restore returns items to their previous state. Records linked to orders or grades are protected from permanent deletion.")}</p></div>
    ${
      rows
        .map(
          (
            r,
          ) => `<article class="box row spread mgRow"><div><small>${labels[r.kind]} · #${r.id} ${r.removed_at ? " · " + fmt(+r.removed_at / 1000) : ""}</small><h4 dir="auto">${esc(r.title)}</h4></div>
      <div class="row">${button("restore", r.kind, r.id, restore, "primary")}${r.purge ? button("purge", r.kind, r.id, purge, "danger") : ""}</div></article>`,
        )
        .join("") ||
      `<p class="box">${t("مفيش عناصر محذوفة لحد دلوقتي.", "Trash is empty.")}</p>`
    }`;
  }
  function formFields(kind, o) {
    switch (kind) {
      case "ticket":
        return (
          field(
            "subject",
            t("عنوان التذكرة", "Ticket subject"),
            "text",
            o.subject,
            'required maxlength="110"',
          ) +
          (o.initiator === state.user.id
            ? area("question", t("رسالتك", "Your message"), o.question)
            : "")
        );
      case "notice":
        return (
          field(
            "title",
            t("العنوان", "Title"),
            "text",
            o.title,
            'required maxlength="110"',
          ) +
          area("body", t("النص", "Message"), o.body) +
          `<small>${t("التعديل هيظهر لنفس المستلمين من غير إعادة إرسال.", "This updates the original notification for the same recipients.")}</small>`
        );
      case "payment":
        return `<label>${t("ملاحظة ظاهرة لصاحب الطلب", "Note visible to the customer")}<textarea name="note" maxlength="400">${esc(o.note)}</textarea></label>`;
      case "shipment":
        return `<div class="fields">${field("recipient", t("المستلم", "Recipient"), "text", o.recipient)}${field("phone", t("الموبايل", "Phone"), "tel", o.phone)}${field("province", t("المحافظة", "Province"), "text", o.province)}${field("city", t("المدينة", "City"), "text", o.city)}</div>
   ${field("address", t("العنوان بالتفصيل", "Street address"), "text", o.address)}
   <div class="fields">${field("carrier", t("شركة الشحن", "Carrier"), "text", o.carrier, "")}${field("tracking", t("رقم التتبع", "Tracking number"), "text", o.tracking, "")}</div><p>${t("الحفظ بيعدّل بيانات الطلب في المنصة فقط. لو الشحنة خرجت، بلّغ شركة الشحن بالتغيير.", "This updates the platform only. Contact the carrier separately if the order has shipped.")}</p>`;
    }
  }
  function open(el) {
    const { manage: op, kind } = el.dataset,
      id = Number(el.dataset.id);
    if (!isOwner()) return;
    if (op === "name") {
      const u = adminData.users.find((u) => u.id === id);
      return modal(
        t("تعديل اسم عضو الإدارة", "Edit staff name"),
        `<form data-manage-form="name" data-id="${id}" data-kind="user">${field("name", t("الاسم بالعربي", "Arabic name"), "text", u.name, 'required minlength="2" maxlength="80"')}${field("name_en", t("الاسم بالإنجليزي", "English name"), "text", u.name_en, 'maxlength="80"')}${submit(t("حفظ", "Save"))}</form>`,
      );
    }
    if (op === "password") {
      const u = adminData.users.find((u) => u.id === id);
      return modal(change + " · " + display(u), resetForm(u.phone));
    }
    const o = ["restore", "purge"].includes(op)
      ? adminData.trash.find((o) => o.kind === kind && o.id === id)
      : adminData[lists[kind]].find((o) => o.id === id);
    if (!o) return;
    const financial = ["shipment", "payment"].includes(kind);
    const action = {
      edit: edits[kind],
      restore,
      purge,
      remove: financial ? archive : remove,
    }[op];
    const warning = {
      course: t(
        "هيختفي الكورس من العرض العام والشراء. الطلاب اللي اشتركوا فيه هيفضل عندهم وصول للدروس.",
        "This stops new purchases. Existing students keep access.",
      ),
      book: t(
        "هيختفي الكتاب من المتجر. الطلبات المسجّلة هتفضل موجودة.",
        "The book leaves the store. Existing orders stay intact.",
      ),
      ticket: t(
        "التذكرة والردود هتختفي من الدعم ومن حساب صاحبها لحد الاستعادة.",
        "The ticket and replies will be hidden from both sides until restored.",
      ),
      notice: t(
        "الإشعار هيختفي عند المستلمين لحد الاستعادة.",
        "The notification will disappear for recipients until restored.",
      ),
    };
    const msg =
      op === "purge"
        ? t("الحذف نهائي ومش هتقدر تتراجع عنه.", "This cannot be undone.")
        : op === "restore"
          ? kind === "student"
            ? t(
                "الحساب هيرجع لقائمة الطلاب موقوف. تقدر تفك الحظر من هناك.",
                "The student returns blocked. Unblock from Students when ready.",
              )
            : t(
                "العنصر هيرجع لحالته قبل الحذف.",
                "The previous state will be restored.",
              )
          : financial
            ? t(
                "الأرشفة بتشيل الطلب من قائمة الإدارة. بتفضل بياناته في حساب العميل والحسابات المالية.",
                "Archiving hides this entry from the admin list. Customer history and financial totals remain intact.",
              )
            : warning[kind];
    const ok = op === "edit" ? t("حفظ التعديلات", "Save changes") : action;
    modal(
      action + " · " + labels[kind] + " #" + id,
      `<form data-manage-form="${op}" data-id="${id}" data-kind="${kind}">
   <h4 dir="auto">${esc(o.title || o.subject)}</h4>
   ${op === "edit" ? formFields(kind, o) : `<p>${msg}</p>`}
   <div class="error" role="alert"></div><div class="row mgFoot"><button type="submit" class="${op === "purge" || (op === "remove" && !financial) ? "danger" : "primary"}">${ok}</button>${btn(t("إلغاء", "Cancel"), "hide")}</div></form>`,
    );
  }
  document.addEventListener("click", (e) => {
    const el = e.target.closest("button.passEye,button[data-manage]");
    if (!el) return;
    e.preventDefault();
    if (el.classList.contains("passEye"))
      toggle(el, el.previousElementSibling.type === "password");
    else open(el);
  });
  document.addEventListener(
    "submit",
    async (e) => {
      const form = e.target,
        op = form.dataset.manageForm;
      if (!op) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      const go = form.querySelector('[type="submit"]');
      if (go.disabled) return;
      go.disabled = true;
      form.querySelector(".error").textContent = "";
      try {
        const data = Object.fromEntries(new FormData(form));
        if (op === "password") {
          if (data.password !== data.confirm)
            throw Error(t("كلمتا المرور مختلفتين", "Passwords do not match"));
          delete data.confirm;
          if (form.dataset.target) data.target = Number(form.dataset.target);
          protect(form);
        } else
          Object.assign(data, {
            id: Number(form.dataset.id),
            kind: form.dataset.kind,
            confirm: true,
          });
        await api("manage-" + op, data);
        if (op === "password") form.reset();
        const done = {
          password: t("تم تغيير كلمة المرور", "Password changed"),
          name: t("تم تعديل الاسم", "Name changed"),
          edit: t("تم حفظ التعديلات", "Changes saved"),
          restore: t("تمت الاستعادة", "Restored"),
          remove: t(
            "تم النقل للمحذوفات والأرشيف",
            "Moved to trash and archive",
          ),
          purge: t("تم الحذف نهائيًا", "Permanently deleted"),
        };
        await refresh(done[op]);
      } catch (err) {
        error(err, form);
      } finally {
        go.disabled = false;
      }
    },
    true,
  );
  return { bin, controls, userButton, resetForm, secret };
})();
