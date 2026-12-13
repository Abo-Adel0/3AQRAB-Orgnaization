const fs = require("node:fs"),
  path = require("node:path");
const { AsyncLocalStorage } = require("node:async_hooks");
const { getCACertificates } = require("node:tls");
// Public trust anchor for Supabase Postgres. Bundled here so Vercel does not
// need to trace an external file. No project-specific credentials.
// https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt
// SHA-256 (DER): 807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa
const SUPABASE_ROOT = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`;

function databaseSSL(hostname) {
  const ssl = { rejectUnauthorized: true };
  if (/^(?:[a-z0-9-]+\.pooler\.supabase\.com|db\.[a-z0-9-]+\.supabase\.co)$/i.test(hostname)) {
    ssl.ca = [...getCACertificates("default"), SUPABASE_ROOT];
    ssl.servername = hostname;
  }
  return ssl;
}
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
  const url = new URL(process.env.DATABASE_URL.trim());
  // pg parses the connection string after the explicit options. Keep the
  // driver from replacing the CA / verification settings or the chosen host.
  for (const key of ["ssl", "sslmode", "sslrootcert", "sslkey", "sslcert", "host", "hostaddr"]) {
    url.searchParams.delete(key);
  }
  pool = new Pool({
    connectionString: url.toString(),
    ssl: databaseSSL(url.hostname),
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
      if (!(await one("SELECT name FROM migrations WHERE name='v6.0'"))) {
        for (const statement of require("./academy").migration.split(";")) {
          if (statement.trim()) await query(statement, []);
        }
        await run("INSERT INTO migrations VALUES('v6.0')");
      }
      if (!(await one("SELECT name FROM migrations WHERE name='v6.1'"))) {
        for (const statement of require("./bookshop").migration.split(";")) {
          if (statement.trim()) await query(statement, []);
        }
        await run("INSERT INTO migrations VALUES('v6.1')");
      }
      if (!(await one("SELECT name FROM migrations WHERE name='v6.2'"))) {
        for (const statement of require("./management").migration.split(";")) {
          if (statement.trim()) await query(statement, []);
        }
        await run("INSERT INTO migrations VALUES('v6.2')");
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
