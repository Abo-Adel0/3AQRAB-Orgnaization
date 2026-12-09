const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { english } = require("../locale");

test("Viewer mark is still between 12s steps and stops with its lesson", () => {
  let Player, step, stopped;
  const attrs = {};
  const target = { addEventListener() {} };
  const ctx = {
    HTMLElement: class {},
    customElements: { define(name, ctor) { Player = ctor; } },
    setInterval(fn, delay) { assert.equal(delay, 12000); step = fn; return 42; },
    clearInterval(id) { stopped = id; },
    AbortController, document: target, t: a => a
  };
  vm.runInNewContext(fs.readFileSync("public/lesson-player.js", "utf8"),ctx);
  const view = new Player();
  view.classList = { contains: () => false, toggle() {} };
  view.querySelector = s => s === ".viewer-mark"
    ? { style: { setProperty: (k, v) => { attrs[k] = v; } } }
    : { ...target, setAttribute() {} };
  view.connectedCallback();
  const first = JSON.stringify(attrs), seen = new Set();
  for (let i=0;i<6;i++) {
    seen.add(JSON.stringify(attrs));
    step();
  }
  assert.equal(seen.size, 6);
  assert.equal(JSON.stringify(attrs), first);
  view.disconnectedCallback();
  assert.equal(stopped, 42);
});

test("Both languages render escaped name and full phone inside the lesson fullscreen area", () => {
  for (const src of [fs.readFileSync("public/app.js","utf8"),english["/app.en.js"]]) {
    const stage = src.split("<lesson-player")[1].split("</lesson-player>")[0];
    assert.ok(stage.includes('esc(state.user.name)'));
    assert.ok(stage.includes('esc(state.user.phone)'));
    assert.ok(stage.includes('lesson-expand'));
    assert.match(src, /fullscreen 'none'/);
    assert.ok(!src.includes('frame.allowFullscreen = true'));
  }
});
