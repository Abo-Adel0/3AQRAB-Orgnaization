const fs = require("node:fs"),
  path = require("node:path");
const { english } = require("./locale");
const out = path.join(__dirname, "dist");
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(__dirname, "public"), out, { recursive: true });
for (const [file, body] of Object.entries(english))
  fs.writeFileSync(path.join(out, file.slice(1)), body);
// These packages include browser builds. Use them directly on every OS.
const scripts = [
  "node_modules/tus-js-client/dist/tus.min.js",
  "node_modules/fflate/umd/index.js",
  "excel-client.js",
  "upload-client.js",
];
const source = scripts.map((file) =>
  fs.readFileSync(path.join(__dirname, file), "utf8"),
);
for (const pkg of ["tus-js-client", "fflate"]) {
  const terms = fs.readFileSync(
    path.join(__dirname, "node_modules", pkg, "LICENSE"),
    "utf8",
  );
  source.push("/* " + pkg + "\\n" + terms + " */");
}
fs.writeFileSync(path.join(out, "uploads.js"), source.join("\n;\n"));
