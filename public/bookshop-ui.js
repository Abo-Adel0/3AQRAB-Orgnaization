const Bookshop = (() => {
  Object.assign(tabs, {
    books: t("إدارة الكتب", "Manage books"),
    shipments: t("طلبات الكتب", "Book orders"),
  });
  myNav.shipments = t("طلبات الكتب", "Book orders");
  iconPaths.books =
    "M12 6C9 4 6 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7 0-10 2v15";
  iconPaths.shipments =
    "M2 5h13v12H2z M15 9h4l3 4v4h-7 M7 17a2 2 0 1 1-4 0m18 0a2 2 0 1 1-4 0";
  const statusNames = {
    new: t("قيد المراجعة", "Pending"),
    confirmed: t("تم التأكيد", "Confirmed"),
    shipped: t("خرج للشحن", "Shipped"),
    delivered: t("تم التسليم", "Delivered"),
    cancelled: t("ملغي", "Cancelled"),
    returned: t("مرتجع", "Returned"),
  };
  const actions = {
    confirmed: t("تأكيد الطلب", "Confirm order"),
    shipped: t("تسجيل الشحن", "Record shipment"),
    delivered: t("تم التسليم", "Mark delivered"),
    cancelled: t("إلغاء الطلب", "Cancel order"),
    returned: t("استلام المرتجع", "Receive return"),
  };
  const next = {
    new: ["confirmed", "cancelled"],
    confirmed: ["shipped", "cancelled"],
    shipped: ["delivered", "returned"],
    delivered: [],
    cancelled: [],
    returned: [],
  };
  const shopButton = (action, caption, attr = "") =>
    `<button type="button" data-store="${action}" ${attr}>${caption}</button>`;
  const idAttr = (id) => `data-bid="${id}"`;
  const money = (n) =>
    `<bdi>${Number(n).toLocaleString("en-US")} ${t("ج.م", "EGP")}</bdi>`;
  const art = (book, side = "front") =>
    `/api/book-art?id=${book.id}&side=${side}&v=${book.cover_version}`;
  const model = (b) => ({
    ...b,
    front: b.id ? art(b) : "",
    back: b.has_back ? art(b, "back") : "",
  });
  const fallback = {
    title: t("مكتبة عقرب", "3AQRAB Books"),
    color: "#72112e",
    pages: 280,
  };
  const noStock = t("نفدت الكمية", "Sold out");
  let selected = 0,
    pendingOrder = null,
    catalogQuery = "",
    checkoutInfo;
  const chosen = () => state.books.find((b) => b.id === selected);
  const heading = t("متجر الكتب", "Bookstore");
  const expand = svg(
    '<path d="M9 3H3v6M3 3l7 7m5-7h6v6m0-6-7 7M3 15v6h6m-6 0 7-7m5 7h6v-6m0 6-7-7"/>',
  );
  const truck = ic("shipments");
  function home() {
    const list = state.books;
    if (!chosen()) selected = list[0]?.id || 0;
    const root = $("#books");
    root.innerHTML = `<div class="shopHeading"><div class="mini">3AQRAB &nbsp; / &nbsp; BOOKSTORE</div><h2>${t("متجر <em>الكتب</em>", "Printed <em>books</em>")}</h2></div>
    <div class="shopSpread"><div class="shopArt"><aq-book></aq-book>${shopButton("enlarge", expand, `class="shopExpand" aria-label="${t("تكبير الكتاب", "Enlarge book")}"`)}</div><div class="shopDetails"></div></div>
    ${list.length > 1 ? `<div class="shopBrowse"><h3>${t("تصفّح الكتب", "Browse books")}</h3>${list.length > 4 ? `<input type="search" id="shopSearch" aria-label="${t("بحث عن كتاب", "Book search")}" placeholder="${t("اسم الكتاب أو المؤلف", "Title or author")}" value="${esc(catalogQuery)}">` : ""}</div><div class="shopShelf"></div>` : ""}`;
    if (!list.length) {
      root.querySelector("aq-book").book = fallback;
      $(".shopDetails").innerHTML =
        `<div class="shopPill">${ic("books")} ${t("كتب مطبوعة", "Physical books")}</div><h3>${t("أول إصداراتنا قريبًا", "Our first release is coming soon")}</h3><p>${t("جرّب تدوير نموذج الكتاب واستكشف الغلاف من كل زاوية.", "Explore a sample cover from every angle.")}</p>${isStaff() ? shopButton("manage", t("+ إضافة أول كتاب", "+ Add your first book"), 'class="primary"') : ""}`;
      return;
    }
    if ($("#shopSearch"))
      $("#shopSearch").oninput = (e) => {
        catalogQuery = e.target.value;
        drawShelf();
      };
    else catalogQuery = "";
    drawBook();
  }
  function drawShelf() {
    const shelf = $(".shopShelf");
    if (!shelf) return;
    const found = state.books.filter((b) =>
      (b.title + " " + b.author)
        .toLowerCase()
        .includes(catalogQuery.trim().toLowerCase()),
    );
    shelf.innerHTML =
      found
        .map((b) =>
          shopButton(
            "select",
            `<img src="${esc(art(b))}" alt="" loading="lazy"><span><strong dir="auto">${esc(b.title)}</strong><small>${b.stock ? money(b.price) : noStock}</small></span>`,
            `${idAttr(b.id)} aria-pressed="${b.id === selected}"`,
          ),
        )
        .join("") || `<p>${t("مفيش كتب مطابقة", "No matching books")}</p>`;
  }
  function drawBook() {
    const b = chosen();
    $("#books aq-book").book = model(b);
    $(".shopDetails").innerHTML =
      `<div class="shopPill">${ic("books")} ${t("نسخة مطبوعة", "Print edition")}<i></i>${b.pages} ${t("صفحة", "pages")}</div>
    <h3 dir="auto">${esc(b.title)}</h3>${b.author ? `<div class="shopAuthor">${t("تأليف", "By")} <bdi>${esc(b.author)}</bdi></div>` : ""}
    <p class="shopDescription" dir="auto">${esc(b.description)}</p>
    <div class="shopPrice"><strong>${money(b.price)}</strong><span>${b.stock ? t("متوفر", "In stock") : noStock}</span></div>
    <div class="shopDelivery">${truck}<span>${b.shipping ? t("الشحن", "Shipping") + " " + money(b.shipping) : t("شحن مجاني", "Free shipping")} · ${t("الدفع عند الاستلام", "Cash on delivery")}</span></div>
    <div class="shopBar">${shopButton("order", b.stock ? t("اطلب نسختك", "Order a copy") + arrow : noStock, `class="primary" ${!b.stock ? "disabled" : ""}`)}${state.bookOrders.length ? shopButton("history", t("طلباتي", "My orders"), 'class="link"') : ""}</div>`;
    drawShelf();
  }
  function checkout() {
    const b = chosen();
    if (!b?.stock) return toast(noStock);
    if (!state.user) {
      pendingOrder = b.id;
      auth();
      return;
    }
    if (state.user.status !== "active")
      return toast(
        t(
          "طلبك متاح بعد موافقة الإدارة على حسابك",
          "Order after your account is approved",
        ),
      );
    checkoutInfo = {
      bid: b.id,
      price: b.price,
      shipping: b.shipping,
      request: crypto.randomUUID(),
    };
    modal(
      t("طلب نسخة مطبوعة", "Order a printed copy"),
      `<form data-shop-form="order">
    <div class="shopProduct"><img src="${esc(art(b))}" alt=""><div><strong>${esc(b.title)}</strong><p>${money(b.price)} · ${t("للنسخة", "per copy")}</p></div></div>
    <div class="fields">${field("recipient", t("اسم المستلم", "Recipient"), "text", state.user.name, 'required minlength="2" maxlength="100" autocomplete="name"')}${field("phone", t("رقم التواصل", "Phone number"), "tel", state.user.phone, 'required maxlength="25" dir="ltr" autocomplete="tel"')}</div>
    <div class="fields">${field("province", t("المحافظة", "Governorate"), "text", "", 'required minlength="2" maxlength="85" autocomplete="address-level1"')}${field("city", t("المدينة أو المنطقة", "City or district"), "text", "", 'required minlength="2" maxlength="100" autocomplete="address-level2"')}</div>
    <label>${t("العنوان بالتفصيل", "Full address")}<textarea name="address" required minlength="6" maxlength="400" autocomplete="street-address" placeholder="${t("الشارع، رقم العمارة، الدور والشقة", "Street, building, floor and apartment")}"></textarea></label>
    <div class="fields">${field("quantity", t("عدد النسخ", "Quantity"), "number", 1, `required min="1" max="${Math.min(20, b.stock)}"`)}${field("note", t("ملاحظة للشحن (اختياري)", "Delivery note (optional)"), "text", "", 'maxlength="350"')}</div>
    <div class="shopSummary"><div>${t("الشحن للطلب", "Order shipping")} <b>${money(b.shipping)}</b></div><div>${t("الإجمالي عند الاستلام", "Total due on delivery")} <strong id="shopTotal"></strong></div></div>
    ${submit(t("تأكيد الطلب", "Place order"))}</form>`,
    );
    const qty = panel.querySelector('[name="quantity"]');
    qty.oninput = () => {
      $("#shopTotal").innerHTML = qty.checkValidity()
        ? money(b.price * Number(qty.value) + b.shipping)
        : "—";
    };
    qty.oninput();
  }
  function resumeOrder() {
    if (!pendingOrder) return false;
    const id = pendingOrder;
    pendingOrder = null;
    if (!state.books.some((b) => b.id === id)) return false;
    selected = id;
    drawBook();
    go("books");
    checkout();
    return true;
  }
  panel.addEventListener("cancel", () => (pendingOrder = null));
  panel.addEventListener("click", (e) => {
    if (e.target.closest('[data-do="hide"]')) pendingOrder = null;
  });
  async function placeOrder(form, b) {
    const result = await api("book-order", {
      ...b,
      quantity: Number(b.quantity),
      ...checkoutInfo,
    });
    modal(
      t("استلمنا طلبك", "Order received"),
      `<div class="shopReceipt">${ic("check")}<h4>${t("طلب رقم", "Order")} #${result.id}</h4><p>${t("تقدر تتابع التأكيد والشحن من حسابك.", "Follow confirmation and shipping in your account.")}</p>${shopButton("history", t("متابعة الطلب", "Track order"), 'class="primary"')}</div>`,
    );
    await loadState();
  }
  function manage() {
    const books = adminData.books;
    $("#view").innerHTML =
      `<div class="row spread">${shopButton("add", t("+ إضافة كتاب", "+ Add book"), 'class="primary"')}${shopButton("shipments", tabs.shipments + " · " + adminData.bookOrders.filter((o) => o.status === "new").length)}</div>
     ${books.map((b) => `<div class="box row spread"><div class="shopProduct"><img src="${esc(art(b))}" alt=""><div><strong dir="auto">${esc(b.title)}</strong><p>${money(b.price)} · ${t("المخزون", "Stock")} ${b.stock} · ${b.published ? t("منشور", "Published") : t("مسودة", "Draft")}</p></div></div><div class="row">${shopButton("edit", t("تعديل الكتاب", "Edit book"), idAttr(b.id))}${Management.controls("book",b.id)}</div></div>`).join("") || `<p>${t("ارفع الغلاف الأمامي لمعاينة الكتاب وإضافة تفاصيله.", "Upload the front cover to preview your book and add details.")}</p>`}`;
  }
  async function readCover(file) {
    if (!file || !file.size) return "";
    const invalid = t(
      "اختار صورة JPG أو PNG أو WebP سليمة لحد 10 ميجا",
      "Choose a valid JPG, PNG or WebP image up to 10 MB",
    );
    if (
      file.size > 10485760 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    )
      throw Error(invalid);
    const img = new Image(),
      url = URL.createObjectURL(file);
    try {
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      let scale = Math.min(
        1,
        1700 / img.naturalHeight,
        1300 / img.naturalWidth,
      );
      for (let i = 0; i < 9; i++) {
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const g = canvas.getContext("2d", { alpha: false });
        g.fillStyle = "white";
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL("image/jpeg", i === 0 ? 0.89 : 0.82);
        if (data.length < 525000 && data.startsWith("data:image/jpeg;"))
          return data;
        scale *= 0.84;
      }
      throw Error(invalid);
    } catch {
      throw Error(invalid);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  function editor(book) {
    const b = book || {
      title: "",
      author: "",
      description: "",
      pages: 220,
      price: "",
      shipping: 0,
      stock: 0,
      color: "#65182c",
    };
    const number = (key, title, min, max) =>
      field(key, title, "number", b[key], `required min="${min}" max="${max}"`);
    const choose = (key, caption, required) =>
      `<label>${caption}<input name="${key}" type="file" accept="image/png,image/jpeg,image/webp" ${required ? "required" : ""}></label>`;
    $("#view").innerHTML =
      `<form class="box shopEditor" data-shop-form="edit"><div class="row spread"><h3>${book ? t("تعديل الكتاب", "Edit book") : t("إضافة كتاب", "Add book")}</h3>${shopButton("back", t("إلغاء", "Cancel"))}</div>
      <div class="shopEditTop"><div><aq-book></aq-book></div><div>
      ${choose("front", t("الغلاف الأمامي", "Front cover"), !book)}
      ${choose("back", t("الغلاف الخلفي (اختياري)", "Back cover (optional)"), false)}
      ${b.has_back ? `<label><input type="checkbox" name="removeBack">${t("إزالة الغلاف الخلفي", "Remove back cover")}</label>` : ""}
      <small>JPG · PNG · WebP &nbsp; / &nbsp; 10 MB</small>
      ${field("color", t("لون كعب الكتاب", "Spine color"), "color", b.color)}
      ${field("title", t("اسم الكتاب", "Book title"), "text", b.title, 'required maxlength="130"')}
      ${field("author", t("المؤلف", "Author"), "text", b.author, 'maxlength="100"')}</div></div>
      <label>${t("تفاصيل الكتاب", "Book details")}<textarea name="description" rows="5" required maxlength="2400">${esc(b.description)}</textarea></label>
      <div class="fields">${number("pages", t("عدد الصفحات", "Page count"), 1, 6000)}${number("stock", t("النسخ المتاحة", "Available copies"), 0, 999999)}${number("price", t("سعر النسخة بالجنيه", "Price per copy (EGP)"), 1, 999999)}${number("shipping", t("الشحن للطلب بالجنيه", "Shipping per order (EGP)"), 0, 99999)}</div>
      <label><input name="published" type="checkbox" ${b.published ? "checked" : ""}> ${t("إظهار الكتاب في المتجر", "Publish to the store")}</label>
      ${submit(t("حفظ الكتاب", "Save book"))}</form>`;
    const form = $(".shopEditor"),
      inputs = form.elements;
    const pictures = { front: "", back: "" },
      changes = new Set();
    form.book = { id: b.id, revision: b.revision, pictures };
    const update = () => {
      const preview = model(b);
      preview.title = inputs.namedItem("title").value;
      preview.pages = inputs.pages.value;
      preview.color = inputs.color.value;
      preview.front = pictures.front || preview.front;
      preview.back = inputs.removeBack?.checked
        ? ""
        : pictures.back || preview.back;
      form.querySelector("aq-book").book = preview;
    };
    for (const key of ["title", "color", "pages", "removeBack"])
      if (inputs.namedItem(key)) inputs.namedItem(key).oninput = update;
    for (const side of ["front", "back"]) {
      const input = inputs[side];
      input.onchange = async () => {
        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        input.disabled = true;
        changes.add(side);
        form.querySelector(".error").textContent = "";
        try {
          pictures[side] = await readCover(input.files[0]);
          if (side === "back" && inputs.removeBack)
            inputs.removeBack.checked = false;
        } catch (e) {
          input.value = "";
          pictures[side] = "";
          error(e, form);
        } finally {
          input.disabled = false;
          changes.delete(side);
          submit.disabled = changes.size > 0;
          update();
        }
      };
    }
    update();
  }
  async function saveBook(form, b) {
    const { id, revision, pictures } = form.book;
    await api("book-save", {
      id,
      revision,
      ...b,
      ...pictures,
      pages: +b.pages,
      price: +b.price,
      stock: +b.stock,
      shipping: +b.shipping,
      published: !!b.published,
      removeBack: !!b.removeBack,
    });
    return refresh(t("تم حفظ الكتاب", "Book saved"));
  }
  const total = (o) => o.quantity * o.unit_price + o.shipping;
  const address = (o) =>
    [o.province, o.city, o.address].map(esc).join(t("، ", ", "));
  function orderRow(o, staff) {
    const buttons = staff
      ? next[o.status]
      : o.status === "new"
        ? ["cancelled"]
        : [];
    return `<article class="box shopOrder"><div class="row spread"><small>#${o.id} &nbsp; · &nbsp; ${fmt(Number(o.created) / 1000)}</small><b class="shopStatus">${statusNames[o.status]}</b></div>
      <h4>${esc(o.title)} × ${o.quantity}</h4>
      <div class="shopDelivery">${money(total(o))} · ${t("شامل الشحن", "Including shipping")} (${money(o.shipping)})</div>
      <p>${esc(o.recipient)} &nbsp; · &nbsp; <bdi>${esc(o.phone)}</bdi><br>${address(o)}</p>
      ${o.note ? `<p>${esc(o.note)}</p>` : ""}
      ${o.carrier ? `<p>${truck} ${esc(o.carrier)} ${o.tracking ? " · " + t("رقم التتبع", "Tracking") + " <bdi>" + esc(o.tracking) + "</bdi>" : ""}</p>` : ""}
      <div class="row">${buttons.map((k) => shopButton("status", actions[k], `data-order="${o.id}" data-status="${k}" class="${["cancelled", "returned"].includes(k) ? "danger" : "primary"}"`)).join("")}${staff ? Management.controls("shipment",o.id,o.status) : ""}</div>
      </article>`;
  }
  function orders(staff) {
    const list = staff ? adminData.bookOrders : state.bookOrders;
    $("#view").innerHTML =
      `<div class="row spread">${staff ? shopButton("back", tabs.books) : '<a class="link" href="#books">' + heading + "</a>"}${staff ? shopButton("export", t("تصدير Excel", "Export Excel")) : ""}</div>
      <div class="fields shopFind"><label>${t("بحث في الطلبات", "Search orders")}<input id="bookFind" type="search" placeholder="${t("الكتاب، اسم المستلم، رقم الطلب أو الهاتف", "Book, recipient, order number or phone")}"></label>
      <label>${t("حالة الطلب", "Status")}<select id="bookFilter"><option value="">${t("كل الطلبات", "All orders")}</option>${Object.entries(
        statusNames,
      )
        .map(([k, v]) => `<option value="${k}">${v}</option>`)
        .join("")}</select></label></div>
      <div id="shipList"></div>`;
    const filtered = () => {
      const q = $("#bookFind").value.trim().toLowerCase(),
        status = $("#bookFilter").value;
      return list.filter(
        (o) =>
          (!status || o.status === status) &&
          [o.title, o.phone, o.recipient, "#" + o.id, o.tracking]
            .join(" ")
            .toLowerCase()
            .includes(q),
      );
    };
    const draw = () => {
      $("#shipList").innerHTML =
        filtered()
          .map((o) => orderRow(o, staff))
          .join("") || `<p>${t("مفيش طلبات مطابقة", "No matching orders")}</p>`;
    };
    $("#bookFind").oninput = $("#bookFilter").onchange = draw;
    if (staff)
      $("#view [data-store=export]").onclick = () => {
        const heads = [
          "#",
          t("الكتاب", "Book"),
          t("النسخ", "Copies"),
          t("المستلم", "Recipient"),
          t("الموبايل", "Phone"),
          t("المحافظة", "Governorate"),
          t("المدينة", "City"),
          t("العنوان", "Address"),
          t("ملاحظات", "Notes"),
          t("الشحن", "Shipping"),
          t("الإجمالي", "Total"),
          t("الحالة", "Status"),
          t("شركة الشحن", "Carrier"),
          t("رقم التتبع", "Tracking"),
          t("التاريخ", "Date"),
        ];
        const rows = filtered().map((o) => [
          o.id,
          o.title,
          o.quantity,
          o.recipient,
          o.phone,
          o.province,
          o.city,
          o.address,
          o.note,
          o.shipping,
          total(o),
          statusNames[o.status],
          o.carrier,
          o.tracking,
          fmt(Number(o.created) / 1000),
        ]);
        window.exportWorkbook("3AQRAB-Books", heads, rows, !en);
      };
    draw();
  }
  function confirmStatus(id, status) {
    modal(
      actions[status] + " #" + id,
      `<form data-shop-form="status" data-order="${id}" data-status="${status}">
      ${status === "shipped" ? field("carrier", t("شركة الشحن", "Shipping carrier"), "text", "", 'required minlength="2" maxlength="100"') + field("tracking", t("رقم التتبع (اختياري)", "Tracking number (optional)"), "text", "", 'maxlength="100" dir="ltr"') : ""}
      ${["cancelled", "returned"].includes(status) ? `<p>${t("عدد النسخ هيرجع للمخزون بعد التأكيد.", "The copies will be added back to stock.")}</p>` : ""}
      ${submit(t("تأكيد", "Confirm"))}</form>`,
    );
  }
  async function click(el) {
    const id = Number(el.dataset.bid);
    switch (el.dataset.store) {
      case "select":
        selected = id;
        drawBook();
        $(".shopSpread").scrollIntoView({ block: "center" });
        return;
      case "enlarge":
        modal(
          esc(chosen()?.title || heading),
          '<aq-book class="shopBig"></aq-book>',
        );
        panel.querySelector("aq-book").book = chosen()
          ? model(chosen())
          : fallback;
        return;
      case "order":
        return checkout();
      case "history":
        await loadState();
        return go("profile/shipments");
      case "manage":
        activeTab = "books";
        return go("admin");
      case "back":
      case "shipments":
        activeTab = el.dataset.store === "back" ? "books" : "shipments";
        return dashboard();
      case "add":
        return editor();
      case "edit":
        return editor(adminData.books.find((b) => b.id === id));
      case "status":
        return confirmStatus(+el.dataset.order, el.dataset.status);
    }
  }
  document.addEventListener("click", async (e) => {
    const el = e.target.closest("[data-store]");
    if (!el || el.dataset.busy) return;
    el.dataset.busy = "1";
    try {
      await click(el);
    } catch (err) {
      error(err);
    } finally {
      delete el.dataset.busy;
    }
  });
  document.addEventListener(
    "submit",
    async (e) => {
      const f = e.target;
      if (!f.dataset.shopForm) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const ok = f.querySelector("[type=submit]");
      if (ok.disabled) return;
      ok.disabled = true;
      f.querySelector(".error").textContent = "";
      try {
        const b = Object.fromEntries(new FormData(f));
        if (f.dataset.shopForm === "edit") await saveBook(f, b);
        if (f.dataset.shopForm === "order") await placeOrder(f, b);
        if (f.dataset.shopForm === "status") {
          await api("book-status", {
            id: +f.dataset.order,
            status: f.dataset.status,
            ...b,
          });
          await refresh(t("تم تحديث حالة الطلب", "Order updated"));
        }
      } catch (err) {
        error(err, f);
      } finally {
        ok.disabled = false;
      }
    },
    true,
  );
  return { home, orders, manage, resumeOrder };
})();
