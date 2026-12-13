const { one, all, run, bump } = require("./db");
const { publish } = require("./community");
const migration = `
CREATE TABLE IF NOT EXISTS books (
 id SERIAL PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, description TEXT NOT NULL,
 pages INT NOT NULL, price INT NOT NULL, shipping INT NOT NULL, stock INT NOT NULL CHECK(stock >= 0),
 color TEXT NOT NULL, front BYTEA NOT NULL, back BYTEA, published BOOLEAN NOT NULL,
 revision INT NOT NULL DEFAULT 1, cover_version INT NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS book_orders (
 id SERIAL PRIMARY KEY, uid INT NOT NULL REFERENCES users, bid INT NOT NULL REFERENCES books,
 title TEXT NOT NULL, quantity INT NOT NULL, unit_price INT NOT NULL, shipping INT NOT NULL,
 recipient TEXT NOT NULL, phone TEXT NOT NULL, province TEXT NOT NULL, city TEXT NOT NULL, address TEXT NOT NULL, note TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'new', carrier TEXT DEFAULT '', tracking TEXT DEFAULT '',
 created BIGINT NOT NULL, updated BIGINT NOT NULL, request_key TEXT NOT NULL, UNIQUE(uid, request_key)
);
CREATE INDEX IF NOT EXISTS book_orders_user ON book_orders(uid,id DESC);
ALTER TABLE books ENABLE ROW LEVEL SECURITY;
ALTER TABLE book_orders ENABLE ROW LEVEL SECURITY
`;
const fields =
  "id,title,author,description,pages,price,shipping,stock,color,published,revision,cover_version,back IS NOT NULL AS has_back";
const orderFields =
  "id,uid,bid,title,quantity,unit_price,shipping,recipient,phone,province,city,address,note,status,carrier,tracking,created,updated";
const nextStates = {
  new: ["confirmed", "cancelled"],
  confirmed: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
  delivered: [],
  cancelled: [],
  returned: [],
};
const statuses = {
  new: "قيد المراجعة",
  confirmed: "تم التأكيد",
  shipped: "خرج للشحن",
  delivered: "تم التسليم",
  cancelled: "ملغي",
  returned: "مرتجع",
};
async function publicData(user) {
  return {
    books: await all(
      "SELECT " + fields + " FROM books WHERE published AND removed_at IS NULL ORDER BY id DESC",
    ),
    bookOrders: user
      ? await all(
          "SELECT " +
            orderFields +
            " FROM book_orders WHERE uid=? ORDER BY id DESC",
          user.id,
        )
      : [],
  };
}
async function adminData() {
  return {
    books: await all("SELECT " + fields + " FROM books WHERE removed_at IS NULL ORDER BY id DESC"),
    bookOrders: await all(
      "SELECT " + orderFields + " FROM book_orders WHERE removed_at IS NULL ORDER BY id DESC",
    ),
  };
}
async function art(url, staff, check, integer) {
  const id = integer(Number(url.searchParams.get("id")));
  const side = url.searchParams.get("side") === "back" ? "back" : "front";
  const row = await one(
    "SELECT " + side + " AS data FROM books WHERE id=? AND removed_at IS NULL AND (published OR ?)",
    id,
    Boolean(staff),
  );
  check(row?.data, "الغلاف غير متاح", 404);
  return { bookImage: Buffer.from(row.data) };
}
function cover(value, valid) {
  valid(
    typeof value === "string" &&
      value.length <= 550000 &&
      /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(value),
    "اختار صورة غلاف صالحة",
  );
  const bytes = Buffer.from(value.slice(value.indexOf(",") + 1), "base64");
  valid(
    bytes.length >= 64 &&
      bytes.length <= 400000 &&
      bytes.readUIntBE(0, 3) === 0xffd8ff &&
      bytes.readUInt16BE(bytes.length - 2) === 0xffd9,
    "اختار صورة غلاف صالحة",
  );
  return bytes;
}
async function save({ b, valid, str, integer, check, log }) {
  const title = str(b.title, 130),
    author = str(b.author, 100, 0),
    description = str(b.description, 2400);
  valid(/^#[0-9a-f]{6}$/i.test(b.color) && typeof b.published === "boolean");
  const values = [
    title,
    author,
    description,
    integer(b.pages, 6000),
    integer(b.price, 999999),
    integer(b.shipping, 99999, 0),
    integer(b.stock, 999999, 0),
    b.color,
    b.published,
  ];
  const front = b.front ? cover(b.front, valid) : null;
  const back = b.back ? cover(b.back, valid) : null;
  let book;
  if (b.id) {
    book = await one(
      `UPDATE books SET title=?,author=?,description=?,pages=?,price=?,shipping=?,stock=?,color=?,published=?,
    front=COALESCE(?::bytea,front), back=CASE WHEN ? THEN NULL ELSE COALESCE(?::bytea,back) END,
    revision=revision+1, cover_version=cover_version+?
    WHERE id=? AND revision=? AND removed_at IS NULL RETURNING id`,
      ...values,
      front,
      b.removeBack === true,
      back,
      Number(!!(front || back || b.removeBack)),
      integer(b.id),
      integer(b.revision),
    );
    check(book, "بيانات الكتاب اتغيرت، حدّث القائمة وجرّب تاني", 409);
  } else {
    valid(front, "ارفع الغلاف الأمامي");
    book = await one(
      "INSERT INTO books(title,author,description,pages,price,shipping,stock,color,published,front,back) VALUES(?,?,?,?,?,?,?,?,?,?,?) RETURNING id",
      ...values,
      front,
      back,
    );
  }
  await log("حفظ كتاب #" + book.id + " · " + title);
  return { id: book.id };
}
// The request transaction covers inventory, order history and the member's notification.
async function createOrder({ b, user, check, valid, str, integer, normalize }) {
  const key = str(b.request, 64);
  valid(/^[a-f0-9-]{24,64}$/i.test(key));
  await one("SELECT id FROM users WHERE id=? FOR UPDATE", user.id);
  const existing = await one(
    "SELECT id,bid FROM book_orders WHERE uid=? AND request_key=?",
    user.id,
    key,
  );
  if (existing) {
    valid(existing.bid === b.bid);
    return { id: existing.id };
  }
  await bump("book-order:" + user.id, 12);
  const bid = integer(b.bid),
    qty = integer(b.quantity, 20);
  const item = await one(
    "SELECT id,title,price,shipping,stock,published FROM books WHERE id=? AND removed_at IS NULL FOR UPDATE",
    bid,
  );
  check(item?.published, "الكتاب غير متاح", 404);
  check(item.stock >= qty, "الكمية المطلوبة غير متاحة دلوقتي", 409);
  check(
    item.price === b.price && item.shipping === b.shipping,
    "السعر أو تكلفة الشحن اتغيّرت، حدّث الصفحة قبل الطلب",
    409,
  );
  const phone = normalize(b.phone);
  valid(
    /^(01[0125]\d{8}|\+[1-9]\d{7,14})$/.test(phone),
    "راجع رقم الموبايل وكود الدولة",
  );
  const now = Date.now();
  const order = await one(
    `INSERT INTO book_orders(uid,bid,title,quantity,unit_price,shipping,recipient,phone,province,city,address,note,created,updated,request_key)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
    user.id,
    bid,
    item.title,
    qty,
    item.price,
    item.shipping,
    str(b.recipient, 100, 2),
    phone,
    str(b.province, 85, 2),
    str(b.city, 100, 2),
    str(b.address, 400, 6),
    str(b.note || "", 350, 0),
    now,
    now,
    key,
  );
  await run(
    "UPDATE books SET stock=stock-?,revision=revision+1 WHERE id=?",
    qty,
    bid,
  );
  await publish(
    user.id,
    [user.id],
    "استلمنا طلب الكتاب #" + order.id,
    item.title + " · " + statuses.new,
  );
  return { id: order.id };
}
async function updateOrder({
  b,
  user,
  staff,
  integer,
  check,
  str,
  valid,
  log,
}) {
  const current = await one(
    "SELECT id,bid,uid,status,title,quantity FROM book_orders WHERE id=? AND removed_at IS NULL FOR UPDATE",
    integer(b.id),
  );
  check(
    current &&
      (staff ||
        (current.uid === user.id &&
          b.status === "cancelled" &&
          current.status === "new")),
  );
  valid(
    nextStates[current.status].includes(b.status),
    "حالة الطلب اتغيّرت، حدّث القائمة",
  );
  const ship = b.status === "shipped";
  const carrier = ship ? str(b.carrier, 100, 2) : "",
    tracking = ship ? str(b.tracking || "", 100, 0) : "";
  await run(
    `UPDATE book_orders SET status=?,updated=?,carrier=CASE WHEN ? THEN ? ELSE carrier END,
 tracking=CASE WHEN ? THEN ? ELSE tracking END WHERE id=?`,
    b.status,
    Date.now(),
    ship,
    carrier,
    ship,
    tracking,
    current.id,
  );
  if (["cancelled", "returned"].includes(b.status))
    await run(
      "UPDATE books SET stock=stock+?,revision=revision+1 WHERE id=?",
      current.quantity,
      current.bid,
    );
  await log("طلب كتاب #" + current.id + " · " + statuses[b.status]);
  await publish(
    user.id,
    [current.uid],
    "طلب الكتاب #" + current.id + " · " + statuses[b.status],
    [current.title, carrier, tracking].filter(Boolean).join(" · "),
  );
  return { ok: true };
}
async function action(ctx) {
  const { user, staff, check, route } = ctx;
  check(user.status === "active", "طلب انضمامك محتاج موافقة الإدارة الأول");
  if (route === "/api/book-order") return createOrder(ctx);
  if (route === "/api/book-status") return updateOrder(ctx);
  check(staff);
  if (route === "/api/book-save") return save(ctx);
  check(false, "غير موجود", 404);
}
module.exports = { migration, publicData, adminData, art, action };
