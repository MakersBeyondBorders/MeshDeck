import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { create, toBinary, fromBinary } from "@bufbuild/protobuf";
import { Mesh, Admin, Config } from "@meshtastic/protobufs";
for (let kind of ["http", "usb"]) {
  const { window: w } = new JSDOM(readFileSync("dist/index.html", "utf8"), {
    url: "https://test.invalid/",
    runScripts: "outside-only",
  });
  Object.assign(w, {
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    DataView,
    AbortController,
    isSecureContext: true,
    confirm: () => true,
  });
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  let q = [],
    last,
    reader,
    stream = new ReadableStream({
      start(c) {
        reader = c;
      },
    });
  function push(k, v) {
    let b = toBinary(
      Mesh.FromRadioSchema,
      create(Mesh.FromRadioSchema, { payloadVariant: { case: k, value: v } }),
    );
    if (kind === "http") q.push(b);
    else {
      reader.enqueue(Uint8Array.of(0, 148));
      reader.enqueue(Uint8Array.of(195, b.length >> 8, b.length & 255, ...b));
    }
  }
  function radio(b) {
    let { case: k, value: v } = fromBinary(
      Mesh.ToRadioSchema,
      b,
    ).payloadVariant;
    if (k === "wantConfigId") {
      push("myInfo", { myNodeNum: 555 });
      push("channel", { index: 0, role: 1, settings: { name: "Test" } });
      push("config", {
        payloadVariant: {
          case: "lora",
          value: { region: 1, hopLimit: 3, txEnabled: true },
        },
      });
      push("configCompleteId", v);
    } else if (k === "packet") last = v;
  }
  w.fetch = async (url, o) => {
    if (o.method === "PUT") {
      radio(o.body);
      return new Response(null, { status: 204 });
    }
    return new Response(q.shift() || new Uint8Array());
  };
  w.navigator.serial = {
    requestPort: async () => ({
      open: async () => {},
      close: async () => {},
      readable: stream,
      writable: new WritableStream({
        write(b) {
          if (b[1] === 195) radio(b.slice(4));
        },
      }),
    }),
  };
  w.eval(readFileSync("dist/app.js", "utf8"));
  const $ = (s) => w.document.querySelector(s),
    click = (s) => $(s).click(),
    cmd = (k) => click('[data-do="' + k + '"]'),
    tick = () => new Promise((r) => setTimeout(r, 60));
  click("#links");
  $("#url").value = "https://localhost";
  cmd(kind);
  await tick();
  assert.equal(
    $("#badge").textContent,
    kind.toUpperCase() + " CONNECTED",
    $("#notice").textContent,
  );
  $("form input").value = "transport test";
  $("form input").oninput();
  click("form button");
  await tick();
  assert.equal(last.payloadVariant.value.portnum, 1);
  click("nav button:last-child");
  cmd("tool");
  cmd("tool");
  $("#section").value = "lora";
  $("#section").onchange();
  $("#cfg_hopLimit").value = 5;
  cmd("review");
  assert.equal(last.payloadVariant.value.portnum, 1);
  cmd("applyConfig");
  await tick();
  assert.equal(last.to, 555);
  assert.equal(last.payloadVariant.value.portnum, 6);
  let cfg = fromBinary(
    Admin.AdminMessageSchema,
    last.payloadVariant.value.payload,
  ).payloadVariant.value.payloadVariant.value;
  assert.equal(cfg.hopLimit, 5);
  assert(cfg.txEnabled);
  assert.equal(cfg.region, 1);
  console.log(
    "PASS",
    kind,
    "sync, message, local-only reviewed configuration and preserved fields",
  );
  w.close();
}
