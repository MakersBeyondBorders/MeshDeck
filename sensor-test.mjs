import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { create, toBinary, fromBinary } from "@bufbuild/protobuf";
import { Mesh, Telemetry } from "@meshtastic/protobufs";
const tick = async (ms = 170) => new Promise((r) => setTimeout(r, ms));
import { station } from "./station.mjs";
let a = await station(101),
  b = await station(102),
  { $, cmd, set, writes } = a;
cmd("simulateSensor");
await tick();
assert($("#sendSensor").disabled);
cmd("testSensor");
assert($("#sensorInbox").textContent.includes("Loopback"));
cmd("stopSensor");
$("#use_lux").checked = true;
cmd("startSensor");
await tick(10);
a.motion();
await tick();
assert($("#sensorPreview").textContent.includes("peak=5"));
assert.equal(writes.length, 0);
cmd("captureSensor");
await tick();
cmd("captureSensor");
assert(!$("#saveSensors").disabled);
a.w.confirm = () => false;
cmd("sendSensor");
await tick(10);
assert.equal(writes.length, 0);
a.w.confirm = () => true;
cmd("sendSensor");
await tick(50);
assert.equal(writes[0].payloadVariant.value.portnum, 1);
assert.equal(writes[0].channel, 0);
assert.equal(writes[0].to, 4294967295);
assert(!$("#stopSensor").disabled);
set("sensorFormat", 320);
cmd("sendSensor");
await tick(50);
assert.equal(writes[1].payloadVariant.value.portnum, 320);
await b.rx(writes[1]);
assert(b.$("#sensorInbox").textContent.includes("peak=5"));
assert(b.$("#sensorInbox").textContent.includes("gz=2"));
let before = b.$("#sensorInbox").textContent;
await b.rx({
  payloadVariant: {
    case: "decoded",
    value: { portnum: 320, payload: new Uint8Array([77, 68, 1]) },
  },
});
assert.equal(before, b.$("#sensorInbox").textContent);
set("sensorFormat", 67);
assert($("#sendSensor").disabled);
a.advance(200);
a.readLux(321);
await tick();
cmd("sendSensor");
await tick(50);
assert.equal(
  fromBinary(Telemetry.TelemetrySchema, writes[2].payloadVariant.value.payload)
    .variant.value.lux,
  321,
);
await b.rx(writes[2]);
assert(b.$("#sensorInbox").textContent.includes("lux=321"));
set("sensorFormat", 320);
set("trigger", "peak");
set("threshold", 10);
set("reportEvery", 60);
cmd("armSensor");
a.advance(61000);
a.motion(15);
await tick();
assert.equal(writes.length, 4);
a.motion(0);
await tick();
a.motion(22);
await tick();
assert.equal(writes.length, 4);
cmd("disarmSensor");
set("trigger", "timer");
cmd("armSensor");
a.advance(61000);
a.motion();
await tick();
assert.equal(writes.length, 5);
Object.defineProperty(a.w.document, "hidden", {
  value: true,
  configurable: true,
});
a.w.document.dispatchEvent(new a.w.Event("visibilitychange"));
assert($("#stopSensor").disabled);
a.advance(61000);
a.motion();
await tick();
assert.equal(writes.length, 5);
b.w.DeviceMotionEvent.requestPermission = async () => "denied";
b.cmd("startSensor");
await tick(20);
assert(b.$("#state_acc").textContent.includes("denied"));
b.drop();
assert(b.$("#stopSensor").disabled);
let c = await station(103);
c.$("#use_light").checked = true;
c.cmd("startSensor");
await tick(240);
c.advance(300);
await tick();
assert(c.$("#sensorPreview").textContent.includes("light=50.2%"));
c.set("sensorFormat", 67);
assert(c.$("#sendSensor").disabled);
c.cmd("stopSensor");
assert(c.w.mediaStopped);
assert.equal(c.writes.length, 0);
c.w.close();
console.log("PASS camera brightness, lux exclusion, track cleanup");
a.w.close();
b.w.close();
console.log(
  "PASS paired simulated radios, motion, CSV buffer, loopback, consent, text, binary, malformed frame, standard lux, triggers, cooldown, periodic reports, page hide, permission denial and disconnect",
);
