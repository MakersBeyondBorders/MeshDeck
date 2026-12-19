import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
let { window: w } = new JSDOM(readFileSync("dist/index.html", "utf8"), {
  url: "https://localhost/",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
Object.assign(w, {
  TextEncoder,
  TextDecoder,
  Uint8Array,
  ArrayBuffer,
  DataView,
  isSecureContext: true,
  confirm: () => true,
});
w.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
w.HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
w.eval(readFileSync("dist/app.js", "utf8"));
const $ = (s) => w.document.querySelector(s),
  click = (s) => $(s).click(),
  cmd = (s) => click('[data-do="' + s + '"]'),
  tab = (n) => click("nav button:nth-child(" + n + ")"),
  pick = (s, t) =>
    [...w.document.querySelectorAll(s)]
      .find((x) => x.textContent === t)
      .click();
w.eval(readFileSync("node_modules/axe-core/axe.min.js", "utf8"));
const views = [
  ["Start", () => {}],
  ["Demo", () => click("#demo")],
  ["Peers", () => tab(2)],
  ["Map", () => tab(3)],
  ["Monitor", () => tab(4)],
  ["Dashboard", () => pick(".tabs button", "Dashboard")],
  ["Tools", () => tab(5)],
  ["Sensor Hub", () => pick(".toolgrid button","Sensor Hub")],
  ["Tools again", () => cmd("tool")],
  ["Field notebook", () => pick(".toolgrid button", "Field notebook")],
];
for (let [v, show] of views) {
  show();
  let r = await w.axe.run(w.document, {
    runOnly: {
      type: "tag",
      values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
    },
    rules: { "color-contrast": { enabled: false } },
  });
  console.log(
    v,
    JSON.stringify(r.violations.map((x) => [x.id, x.nodes[0].target])),
  );
  if (r.violations.length) process.exitCode = 1;
}
w.close();
