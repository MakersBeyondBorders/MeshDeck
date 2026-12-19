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
click("#demo");
tab(3);
assert($("#maplist").textContent.includes("Pine Ridge"));
cmd("mark");
cmd("savePin");
assert($("#maplist").textContent.includes("Waypoint 1"));
tab(4);
assert($("#readings").textContent.includes("48"));
pick(".tabs button", "Routes");
assert($(".net path"));
cmd("trace");
pick(".tabs button", "Replay");
assert($("#timeline").max === "48");
console.log("PASS mapping, waypoint, topology, traceroute, replay");
tab(5);
cmd("tool");
$("#section").value = "lora";
$("#section").onchange();
$("#cfg_hopLimit").value = 4;
cmd("review");
cmd("applyConfig");
assert.equal($("#cfg_hopLimit").value, "4");
cmd("tool");
pick(".toolgrid button", "Field notebook");
cmd("template");
assert(w.localStorage.getItem("md1:kit").includes("Situation"));
cmd("tool");
console.log("PASS reviewed settings and offline notebook");
pick(".toolgrid button", "RF calculators");
assert($("#calc").textContent.includes("105.66"));
cmd("tool");
pick(".toolgrid button", "Range tests & CSV");
cmd("rangeLog");
assert(w.localStorage.getItem("md1:ranges"));
cmd("tool");
console.log("PASS path loss and range capture");
tab(4);
pick(".tabs button", "Dashboard");
assert(
  $(".dash").textContent.includes("Battery") ||
    $(".dash").textContent.includes("batteryLevel"),
);
cmd("widgets");
cmd("applyWidgets");
assert($(".slots"));
console.log("PASS dashboard, power samples and availability");
w.close();
