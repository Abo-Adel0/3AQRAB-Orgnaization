const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { english } = require("../locale");
test("Competitions appear between the introduction and catalog in both languages", () => {
  for (const page of [fs.readFileSync("public/index.html", "utf8"), english["/english.html"]]) {
    const movie = page.indexOf('id="movie"'),
      prizes = page.indexOf('id="competitions"'),
      courses = page.indexOf('id="courses"');
    assert.ok(movie > 0 && movie < prizes && prizes < courses);
  }
  for (const filename of ["/app.en.js", "/dashboard.en.js"]) new vm.Script(english[filename]);
});
test("Countdown switches from upcoming to active to ended based on server time", () => {
  const counter = { dataset: { pub: "1", start: "5000", end: "10000" }, querySelectorAll: () => [] };
  const context = {
    iconPaths: {},
    t: (x) => x,
    clockAt: 0,
    performance: { now: () => 0 },
    state: { clock: { now: 1000 } },
    $$: () => [counter],
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync("public/contest.js", "utf8"), context);
  for (const [ms, expected] of [
    [4999, "next"],
    [5000, "open"],
    [9999, "open"],
    [10000, "ended"],
  ]) {
    context.state.clock.now = ms;
    context.updateCountdowns();
    assert.equal(counter.dataset.state, expected);
  }
  counter.dataset.start = "0";
  context.updateCountdowns();
  assert.equal(counter.dataset.state, "soon");
  counter.dataset.pub = "0";
  context.updateCountdowns();
  assert.equal(counter.dataset.state, "draft");
});
