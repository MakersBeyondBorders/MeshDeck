import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { create, toBinary, fromBinary } from "@bufbuild/protobuf";
import { Mesh, Telemetry } from "@meshtastic/protobufs";
const tick = async (ms = 170) => new Promise((r) => setTimeout(r, ms));
export async function station(id) {
  let { window: w } = new JSDOM(readFileSync("dist/index.html", "utf8"), {
    url: "https://test.invalid/",
    runScripts: "outside-only",
    pretendToBeVisual: true,
  });
  let q = [],
    writes = [],
    notify,
    drop,
    clock = Date.now(),
    lux;
  const frame = (k, v) =>
    q.push(
      toBinary(
        Mesh.FromRadioSchema,
        create(Mesh.FromRadioSchema, { payloadVariant: { case: k, value: v } }),
      ),
    );
  Object.assign(w, {
    TextEncoder,
    TextDecoder,
    Uint8Array,
    ArrayBuffer,
    DataView,
    isSecureContext: true,
    confirm: () => true,
    DeviceMotionEvent: { requestPermission: async () => "granted" },
    DeviceOrientationEvent: { requestPermission: async () => "granted" },
    AmbientLightSensor: class {
      start() {
        lux = this;
      }
      stop() {
        lux = null;
      }
    },
  });
  w.Date.now = () => clock;
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  let char = {
    startNotifications() {},
    addEventListener(_, fn) {
      notify = fn;
    },
    readValue() {
      let b = q.shift() || new Uint8Array();
      return new DataView(b.buffer, b.byteOffset, b.length);
    },
    writeValueWithResponse(b) {
      let { case: k, value: v } = fromBinary(
        Mesh.ToRadioSchema,
        b,
      ).payloadVariant;
      if (k === "wantConfigId") {
        frame("myInfo", { myNodeNum: id });
        frame("channel", { index: 0, role: 1, settings: { name: "Home" } });
        frame("configCompleteId", v);
      }
      if (k === "packet") writes.push(v);
    },
  };
  w.navigator.bluetooth = {
    requestDevice: async () => ({
      addEventListener(_, fn) {
        drop = fn;
      },
      gatt: {
        connect: async () => ({
          getPrimaryService: async () => ({
            getCharacteristic: async () => char,
          }),
        }),
        disconnect() {},
      },
    }),
  };
  w.navigator.mediaDevices = {
    getUserMedia: async () => ({
      active: true,
      getTracks: () => [
        {
          stop() {
            w.mediaStopped = true;
          },
        },
      ],
    }),
  };
  w.HTMLMediaElement.prototype.play = async function () {
    Object.defineProperty(this, "readyState", { value: 4 });
  };
  w.HTMLMediaElement.prototype.pause = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => ({
    drawImage() {},
    getImageData() {
      return { data: new Uint8Array(32 * 24 * 4).fill(128) };
    },
  });
  w.eval(readFileSync("dist/app.js", "utf8"));
  const $ = (s) => w.document.querySelector(s),
    cmd = (k) => $('[data-do="' + k + '"]').click(),
    set = (id, v) => {
      let e = $("#" + id);
      e.value = v;
      e.oninput?.();
    };
  $("#connect").click();
  await tick(50);
  $("nav button:last-child").click();
  $('[data-tool="Sensor Hub"]').click();
  let motion = (x = 3) => {
    clock += 250;
    let e = new w.Event("devicemotion");
    Object.assign(e, {
      acceleration: { x, y: 4, z: 0 },
      rotationRate: { alpha: 2, beta: 3, gamma: 4 },
    });
    w.dispatchEvent(e);
  };
  return {
    w,
    $,
    cmd,
    set,
    motion,
    writes,
    advance(n) {
      clock += n;
    },
    readLux(n) {
      lux.illuminance = n;
      lux.onreading();
    },
    drop() {
      drop();
    },
    async rx(p) {
      frame("packet", { ...p, from: 101 });
      await notify();
    },
  };
}
