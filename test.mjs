import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { create, toBinary, fromBinary } from "@bufbuild/protobuf";
import { Mesh } from "@meshtastic/protobufs";
const { window: w } = new JSDOM(readFileSync("dist/index.html", "utf8"), {
  url: "https://test.invalid/",
  runScripts: "outside-only",
});
Object.assign(w, {
  TextEncoder,
  TextDecoder,
  isSecureContext: true,
  Uint8Array,
  ArrayBuffer,
  DataView,
});
w.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
w.HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
w.localStorage.setItem("md1:drafts", "1");
w.localStorage.setItem("md1:save", "1");
let notify,
  drop,
  last,
  fail = false,
  q = [];
function push(k, value) {
  q.push(
    toBinary(
      Mesh.FromRadioSchema,
      create(Mesh.FromRadioSchema, { payloadVariant: { case: k, value } }),
    ),
  );
}
const ch = {
  addEventListener(_, f) {
    notify = f;
  },
  startNotifications() {},
  readValue() {
    let b = q.shift() || new Uint8Array();
    return new DataView(b.buffer, b.byteOffset, b.length);
  },
  writeValue(b) {
    let { case: k, value: v } = fromBinary(
      Mesh.ToRadioSchema,
      b,
    ).payloadVariant;
    if (k === "wantConfigId") {
      push("myInfo", { myNodeNum: 123 });
      push("nodeInfo", { num: 456, user: { longName: "Ridge" } });
      push("channel", { index: 0, role: 1, settings: { name: "Home" } });
      for (let i = 1; i <= 350; i++)
        push("nodeInfo", { num: 1000 + i, user: { longName: "Test " + i } });
      push("configCompleteId", v);
    }
    if (k === "packet") {
      if (fail) throw Error("mock failure");
      last = v;
    }
  },
};
w.navigator.bluetooth = {
  requestDevice: async () => ({
    addEventListener(_, f) {
      drop = f;
    },
    gatt: {
      connect: async () => ({
        getPrimaryService: async () => ({ getCharacteristic: async () => ch }),
      }),
      disconnect() {},
    },
  }),
};
w.eval(readFileSync("dist/app.js", "utf8"));
const $ = (s) => w.document.querySelector(s),
  click = (s) => $(s).click(),
  tick = () => new Promise((r) => setTimeout(r, 30)),
  send = async (t) => {
    $("form input").value = t;
    $("form input").oninput();
    click("form button");
    await tick();
  };
click("#demo");
await send("demo only");
assert(!last);
click("#connect");
click("#connect");
await tick();
for (let i = 0; i < 20 && q.length; i++) await tick();
assert.equal(
  $("#badge").textContent,
  "BLUETOOTH CONNECTED",
  $("#notice").textContent,
);
assert.equal($("#dest").selectedOptions[0].textContent, "# Home");
await send("📻".repeat(51));
assert(!last);
await send("écho");
assert.equal(last.to, 4294967295);
assert.equal(
  new TextDecoder().decode(last.payloadVariant.value.payload),
  "écho",
);
push("packet", {
  from: 456,
  to: 4294967295,
  id: 31,
  payloadVariant: {
    case: "decoded",
    value: { portnum: 1, payload: new TextEncoder().encode("<b>hi</b>") },
  },
});
await notify();
assert($("#view").textContent.includes("<b>hi</b>"));
assert(!$("#view b"));
click('[data-msg="1"]');
click('[data-action="reply"]');
await send("reply test");
assert.equal(last.payloadVariant.value.replyId, 31);
click('[data-msg="1"]');
click('[data-action="react"]');
click("form button");
await tick();
assert.equal(last.payloadVariant.value.emoji, 1);
click("#find");
$("#query").value = "reply test";
$("#query").oninput();
assert.equal(w.document.querySelectorAll("#hits button").length, 1);
click("#close");
click("#threads");
click('[data-action="fav"]');
assert.equal($('[data-action="fav"]').textContent, "★");
click("#close");
click("nav button:nth-child(2)");
assert.equal($("#count").textContent, "351");
$("#directory input").value = "ridge";
$("#directory").oninput();
assert.equal(w.document.querySelectorAll("[data-node]").length, 1);
click("[data-profile]");
$("#alias").value = "Summit";
$("#star").checked = true;
click('[data-action="saveNode"]');
assert.equal($("#view strong").textContent, "★ Summit");
click("[data-node]");
fail = true;
await send("retry");
assert.equal($("form input").value, "retry");
fail = false;
await send("hello");
assert.equal(last.to, 456);
push("packet", {
  from: 456,
  to: 123,
  payloadVariant: {
    case: "decoded",
    value: {
      portnum: 5,
      requestId: last.id,
      payload: toBinary(
        Mesh.RoutingSchema,
        create(Mesh.RoutingSchema, {
          variant: { case: "errorReason", value: 0 },
        }),
      ),
    },
  },
});
await notify();
assert($("#view").textContent.includes("Recipient ACK"));
$("form input").value = "pending";
$("form input").oninput();
drop();
assert($("form input").disabled);
click("#connect");
await tick();
for (let i = 0; i < 4; i++) await notify();
assert.equal($("#badge").textContent, "BLUETOOTH CONNECTED");
assert($("#view").textContent.includes("reply test"));
$("#dest").value = "d456";
$("#dest").onchange();
assert.equal($("form input").value, "pending");
assert($("#dest").selectedOptions[0].textContent.includes("Summit"));
click("#connect");
w.close();
console.log(
  "PASS demo isolation, config sync, UTF-8 limit, broadcast, escaped RX, DM, failed write, ACK, disconnect, reconnect",
);

console.log(
  "PASS 351 peers, reply ID, emoji flag, search, favorites, filtered node profiles, transcript, alias and draft restoration",
);
