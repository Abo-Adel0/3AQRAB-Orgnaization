const fs = require("node:fs"),
  path = require("node:path");
const lex = require("./translations.json");
const phrase = new RegExp(
  Object.keys(lex)
    .sort((a, b) => b.length - a.length)
    .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"))
    .join("|"),
  "g",
);
const normalized = Object.fromEntries(Object.entries(lex).map(([k, v]) => [k.replace(/\s+/g, " "), v]));
function translate(src) {
  return src
    .replace(phrase, (m) => normalized[m.replace(/\s+/g, " ")])
    .replaceAll("«", "“")
    .replaceAll("»", "”");
}
const read = (f) => fs.readFileSync(path.join(__dirname, "public", f), "utf8");
const english = {
  "/english.html": translate(read("index.html"))
    .replace('lang="ar" dir="rtl"', 'lang="en" dir="ltr"')
    .replace("/app.js", "/app.en.js")
    .replace("/dashboard.js", "/dashboard.en.js")
    .replace(">hour<", ">hours<")
    .replace(">hour\n", ">hours\n"),
  "/app.en.js": translate(read("app.js")),
  "/dashboard.en.js": translate(read("dashboard.js")),
};
module.exports = { english, translate, lex };
