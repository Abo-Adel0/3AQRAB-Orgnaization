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
module.exports = { translate, lex };
