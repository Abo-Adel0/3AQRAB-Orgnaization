// Windows launcher helper. Never modify credentials in an existing configuration.
const fs = require("node:fs");
const { randomBytes } = require("node:crypto");
if (Number(process.versions.node.split(".")[0]) !== 24) {
  console.error("Use Node.js 24 for this project.");
  process.exit(1);
}
if (!fs.existsSync(".env.local")) {
  const source = fs.readFileSync(".env.example", "utf8");
  const env = source.replace(/^(OWNER_01[02]_PASSWORD=)(?=\r?$)/gm, (_, key) =>
    key + randomBytes(20).toString("hex"));
  fs.writeFileSync(".env.local", env, { flag: "wx", mode: 0o600 });
  console.log("Created .env.local with random local passwords. Keep it private.");
}
console.log("Local owner credentials are in .env.local for the first setup. Never commit that file.");
