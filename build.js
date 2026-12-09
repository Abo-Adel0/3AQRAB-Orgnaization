const fs = require("node:fs"),
  path = require("node:path");
const { english } = require("./locale");
const out = path.join(__dirname, "dist");
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, "public"), out, { recursive: true });
for (const [file, body] of Object.entries(english)) fs.writeFileSync(path.join(out, file.slice(1)), body);
require("esbuild").buildSync({
  entryPoints: ["upload-client.js"],
  bundle: true,
  platform: "browser",
  minify: true,
  outfile: path.join(out, "uploads.js"),
});
