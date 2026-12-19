import { station } from "./station.mjs";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const fixtures = readFileSync("firmware/evidence/frames.txt", "utf8")
  .trim()
  .split("\n");
const frames = fixtures.map((s) => Buffer.from(s.slice(3), "hex"));
const tick = async (ms = 40) => new Promise((r) => setTimeout(r, ms));
const source = await station(101),
  receiver = await station(102);
const { w, $, cmd, set, advance, writes } = source;
let notify,
  lost,
  closed = 0,
  usbClosed = 0,
  stream;
let sketch = readFileSync("firmware/MeshDeckNode/MeshDeckNode.ino", "utf8");
const uuids = sketch.match(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/g);
w.navigator.bluetooth.requestDevice = async (opts) => {
  assert.equal(opts.filters[0].services[0], uuids[0]);
  return {
    name: "GSG-Node-01",
    addEventListener(k, f) {
      lost = f;
    },
    gatt: {
      disconnect() {
        closed++;
      },
      async connect() {
        return {
          async getPrimaryService(k) {
            assert.equal(k, uuids[0]);
            return {
              async getCharacteristic(c) {
                assert.equal(c, uuids[1]);
                return {
                  addEventListener(k, f) {
                    notify = f;
                  },
                  async startNotifications() {},
                };
              },
            };
          },
        };
      },
    },
  };
};
function sample(b) {
  advance(200);
  notify({ target: { value: new DataView(b.buffer, b.byteOffset, b.length) } });
}
w.navigator.serial = {
  requestPort: async () => ({
    async open(opts) {
      assert.equal(opts.baudRate, 115200);
    },
    readable: new ReadableStream({
      start(c) {
        stream = c;
      },
    }),
    close: async () => {
      usbClosed++;
    },
  }),
};
cmd("nodeBle");
await tick();
sample(frames[0]);
assert.equal($("#nodeBadge").textContent, "LIVE");
assert($("#sensorPreview").textContent.includes("ax=-2.45"));
assert($("#sensorPreview").textContent.includes("gy=-2.5"));
assert($("#sensorPreview").textContent.includes("light=50%"));
assert.equal(writes.length, 0);
cmd("captureSensor");
sample(frames[1]);
cmd("captureSensor");
assert(!$("#saveSensors").disabled);
set("sensorFormat", 67);
assert($("#sendSensor").disabled);
set("sensorFormat", 320);
cmd("sendSensor");
await tick();
assert.equal(writes.length, 1);
assert.equal(writes[0].payloadVariant.value.portnum, 320);
await receiver.rx(writes[0]);
assert(receiver.$("#sensorInbox").textContent.includes("light=50%"));
sample(Buffer.from([1, 2]));
sample(frames[1]);
sample(frames[2]);
assert($("#nodeInfo").textContent.includes("1 missed"));
assert($("#nodeStats").textContent.includes("2 rejected"));
cmd("armSensor");
assert(!$("#disarmSensor").hidden);
sample(frames[3]);
assert($("#disarmSensor").hidden);
assert(!$("#sensorPreview").textContent.includes("ax="));
sample(frames[4]);
assert($("#sendSensor").disabled);
lost();
assert.equal(closed, 1);
assert.equal($("#badge").textContent, "BLUETOOTH CONNECTED");
cmd("nodeUsb");
await tick();
const usb = Buffer.from("bad\n" + fixtures[0] + "\r\n");
stream.enqueue(usb.slice(0, 13));
stream.enqueue(usb.slice(13));
await tick();
assert($("#sensorPreview").textContent.includes("light=50%"));
cmd("nodeStop");
await tick();
assert.equal(usbClosed, 1);
assert.equal($("#badge").textContent, "BLUETOOTH CONNECTED");
cmd("nodeBle");
await tick();
sample(frames[0]);
advance(2300);
await tick(360);
assert.equal($("#nodeBadge").textContent, "OFF");
assert.equal(writes.length, 1);
source.w.close();
receiver.w.close();
console.log(
  "PASS C++ fixtures via BLE and fragmented USB, units, CSV, malformed and duplicate rejection, sequence wrap/gap, channel relay, independent radio, sensor faults, stale timeout and disarm",
);
