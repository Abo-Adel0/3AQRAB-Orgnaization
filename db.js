const fs = require("node:fs"),
  path = require("node:path");
const { AsyncLocalStorage } = require("node:async_hooks");
const { Pool, types } = require("pg");
types.setTypeParser(20, Number);
const context = new AsyncLocalStorage();
let pool, initializing, testAdapter;
function setTestAdapter(adapter) {
  if (process.env.VERCEL || process.env.NODE_ENV === "production") throw Error("Test adapter disabled");
  testAdapter = adapter;
}
function getPool() {
  if (pool) return pool;
  if (!process.env.DATABASE_URL)
    throw Object.assign(Error("Set DATABASE_URL in Vercel, then redeploy."), { status: 503 });
  let url = new URL(process.env.DATABASE_URL);
  for (const key of ["sslmode", "sslrootcert", "sslkey", "sslcert"]) url.searchParams.delete(key);
  pool = new Pool({
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true },
    max: 3,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 10000,
    allowExitOnIdle: true,
  });
  pool.on("error", (err) => console.error("Pool error", err.code));
  return pool;
}
async function transaction(fn) {
  if (context.getStore()) return fn();
  const task = async (client) =>
    context.run(client, async () => {
      await client.query("SET LOCAL search_path TO aqrab, pg_catalog");
      return fn();
    });
  if (testAdapter) return testAdapter.transaction(task);
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await task(client);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {}
    throw e;
  } finally {
    client.release();
  }
}
function query(sql, params) {
  let n = 0;
  return context.getStore().query(
    sql.replace(/\?/g, () => "$" + ++n),
    params,
  );
}
async function one(sql, ...args) {
  return (await query(sql, args)).rows[0];
}
async function all(sql, ...args) {
  return (await query(sql, args)).rows;
}
async function run(sql, ...args) {
  const returning =
    /^INSERT INTO (announcements|users|tickets|contests)\b/i.test(sql) && !sql.includes("RETURNING");
  const result = await query(sql + (returning ? " RETURNING id" : ""), args);
  return { changes: result.rowCount ?? result.affectedRows, lastInsertRowid: result.rows[0]?.id };
}
async function settings() {
  return JSON.parse((await one("SELECT value FROM settings WHERE id=1")).value);
}
async function ready() {
  if (!initializing)
    initializing = transaction(async () => {
      await one("SELECT pg_advisory_xact_lock(58245351)");
      const existing = await one("SELECT to_regclass('aqrab.migrations') AS name");
      if (!existing.name || !(await one("SELECT name FROM migrations WHERE name='v5.0'"))) {
        const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
        for (const stmt of schema.split(";")) if (stmt.trim()) await query(stmt, []);
        await require("./seed")({ one, run });
        await run("INSERT INTO migrations VALUES('v5.0')");
      }
    }).catch((e) => {
      initializing = null;
      throw e;
    });
  return initializing;
}
async function bump(k, n = 20) {
  const row = await one(
    "INSERT INTO limits(k,expiry,hits) VALUES(?,?,1) ON CONFLICT(k) DO UPDATE SET hits=CASE WHEN limits.expiry<=? THEN 1 ELSE limits.hits+1 END,expiry=CASE WHEN limits.expiry<=? THEN excluded.expiry ELSE limits.expiry END RETURNING hits",
    k,
    Date.now() + 300000,
    Date.now(),
    Date.now(),
  );
  if (row.hits > n) throw Object.assign(Error("جرّب تاني بعد خمس دقايق"), { status: 429 });
}
module.exports = {
  one,
  all,
  run,
  settings,
  transaction,
  ready,
  bump,
  setTestAdapter,
  close: async () => pool?.end(),
};
