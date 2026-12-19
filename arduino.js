// Local sensor transport. This link never replaces the Meshtastic session.
const nodeService = "e4328400-7df2-47cb-91eb-65deaa266311",
  nodeStream = "e4328401-7df2-47cb-91eb-65deaa266311";
function nodePanel() {
  return (
    '<section id="nodeCard"><div class="nodeHead"><div><small>GREEN SHOE GARAGE · NODE 01</small><h3>Arduino sensor node</h3></div><b id="nodeBadge">OFF</b></div><p id="nodeInfo" role="status">Nano 33 BLE Sense Rev2 · acceleration, rotation and light</p>' +
    row(
      sBtn("nodeBle", "Connect Arduino"),
      sBtn("nodeUsb", "USB serial"),
      sBtn("nodeStop", "Disconnect node"),
    ) +
    '<small id="nodeStats"></small><details><summary>Setup &amp; light reference</summary><p>Upload MeshDeckNode to a Nano 33 BLE Sense Rev2 and power it over USB. For mesh reporting connect your Meshtastic radio first, then choose GSG-Node-01 here. USB serial is an alternative for supported desktop browsers. Stay in Sensor Hub while streaming.</p><p><a href="./arduino-guide.html" target="_blank" rel="noopener">Open the Arduino setup guide ↗</a></p>' +
    field(
      "nodeScale",
      "Clear counts at 100% (relative, 1–65535)",
      4096,
      "number",
    ) +
    "<p>The APDS9960 measures clear-channel counts. Pick a reference before connecting. Values are capped at 100%. No lux conversion is applied. Data arrives at up to 25 Hz. Phone sensors stay off while this node is selected.</p></details></section>"
  );
}
function paintNode() {
  if (!el("nodeCard")) return;
  const n = hub.node;
  el("nodeBle").disabled =
    hub.active || (!nativeBLE() && !navigator.bluetooth?.requestDevice);
  el("nodeUsb").disabled = hub.active || !navigator.serial?.requestPort;
  el("nodeStop").hidden = !n;
  el("nodeScale").disabled = hub.active;
  el("sourceGrid").hidden = el("phoneTip").hidden = !!n;
  txt("nodeBadge", n ? (n.count ? "LIVE" : "LINKING") : "OFF");
  if (!n) {
    txt(
      "nodeInfo",
      !nativeBLE() && !navigator.bluetooth?.requestDevice
        ? "For Bluetooth, open this HTTPS page directly in Bluefy or Chrome with Web Bluetooth."
        : "Nano 33 BLE Sense Rev2 · acceleration, rotation and light",
    );
    txt("nodeStats", hub.nodeError || "");
    return;
  }
  txt(
    "nodeInfo",
    n.name +
      " · " +
      n.link +
      " · " +
      (n.count ? n.count + " frames · " + n.gaps + " missed" : n.stage),
  );
  txt(
    "nodeStats",
    n.count
      ? [
          n.mask & 1 ? "Accel ✓" : "Accel unavailable",
          n.mask & 2 ? "Gyro ✓" : "Gyro unavailable",
          n.mask & 4
            ? "Clear " + n.clear + " / " + n.scale
            : "Light unavailable",
          n.bad ? n.bad + " rejected" : "",
        ]
          .filter(Boolean)
          .join(" · ")
      : "",
  );
}
function parseNode(d) {
  if (
    !d ||
    d.byteLength !== 20 ||
    d.getUint8(0) !== 71 ||
    d.getUint8(1) !== 83 ||
    d.getUint8(2) !== 1 ||
    d.getUint8(3) > 7
  )
    return null;
  const mask = d.getUint8(3),
    seq = d.getUint16(4, true),
    v = {};
  if (mask & 1)
    for (let i = 0; i < 3; i++)
      v[motionAxes[i]] = d.getInt16(6 + i * 2, true) * 0.00980665;
  if (mask & 2)
    for (let i = 0; i < 3; i++)
      v[motionAxes[i + 3]] = d.getInt16(12 + i * 2, true) / 10;
  return { seq, mask, v, clear: d.getUint16(18, true) };
}
function liveNode(n) {
  return hub.node === n && hub.active && hub.epoch === n.epoch && activeHub();
}
function endNode(n, reason) {
  if (!liveNode(n)) return;
  hub.nodeError = reason;
  stopSensors(reason);
}
function acceptNode(n, d) {
  if (!liveNode(n)) return;
  if (document.hidden) {
    endNode(n, "Page hidden");
    return;
  }
  let frame = parseNode(d);
  if (!frame) {
    n.bad++;
    return;
  }
  const delta = (frame.seq - n.seq) & 65535;
  if (n.count && (delta === 0 || delta > 32767)) {
    n.bad++;
    return;
  }
  if (n.count) n.gaps += delta - 1;
  n.count++;
  n.seq = frame.seq;
  n.time = now();
  n.clear = frame.clear;
  if (n.count > 1 && n.mask !== frame.mask) {
    hub.arm = null;
    hub.note = "Available sensors changed. Automatic reports disarmed.";
    hub.history = [];
    hub.buffer = [];
    hub.zero = {};
  }
  n.mask = frame.mask;
  hub.values = {};
  hub.times = {};
  if (frame.mask & 4)
    frame.v.light = Math.min(100, (100 * frame.clear) / n.scale);
  putSensor("arduino", frame.v);
  if (!frame.mask) {
    hub.arm = null;
    hub.note = "No valid readings. Check the board and sensor libraries.";
  }
  if (n.count === 1 || !n.mask || n.time - n.sampleTime >= n.period - 3) {
    n.sampleTime = n.time;
    sampleHub();
  }
}
async function attachBLE(n) {
  if (nativeBLE()) {
    await BleClient.initialize({ androidNeverForLocation: true });
    if (!liveNode(n)) return;
    const dev = await BleClient.requestDevice({ services: [nodeService] });
    if (!liveNode(n)) return;
    n.name = dev.name || "GSG node";
    const release = () => BleClient.disconnect(dev.deviceId).catch(() => {});
    hub.clean.push(release);
    await BleClient.connect(dev.deviceId, () =>
      endNode(n, "Arduino Bluetooth disconnected"),
    );
    if (!liveNode(n)) {
      release();
      return;
    }
    await BleClient.startNotifications(
      dev.deviceId,
      nodeService,
      nodeStream,
      (x) => acceptNode(n, x),
    );
  } else {
    let device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [nodeService] }],
      optionalServices: [nodeService],
    });
    if (!liveNode(n)) return;
    n.name = device.name || "GSG node";
    const onLost = () => endNode(n, "Arduino Bluetooth disconnected");
    device.addEventListener("gattserverdisconnected", onLost);
    hub.clean.push(() => {
      device.removeEventListener?.("gattserverdisconnected", onLost);
      device.gatt.disconnect();
    });
    const server = await device.gatt.connect();
    if (!liveNode(n)) {
      server.disconnect();
      return;
    }
    const service = await server.getPrimaryService(nodeService);
    const c = await service.getCharacteristic(nodeStream);
    if (!liveNode(n)) return;
    const notify = (e) => acceptNode(n, e.target.value);
    c.addEventListener("characteristicvaluechanged", notify);
    hub.clean.push(() =>
      c.removeEventListener?.("characteristicvaluechanged", notify),
    );
    await c.startNotifications();
  }
}
function serialFeed(n) {
  let line = "",
    overflow = false;
  return (chunk) => {
    for (let x of chunk) {
      if (x === 13) continue;
      if (x === 10) {
        if (!overflow && /^MD:[A-Fa-f0-9]{40}$/.test(line)) {
          const b = Uint8Array.from(line.slice(3).match(/../g), (pair) =>
            parseInt(pair, 16),
          );
          acceptNode(n, new DataView(b.buffer));
        } else if (line) n.bad++;
        line = "";
        overflow = false;
      } else if (line.length < 43) line += String.fromCharCode(x);
      else overflow = true;
    }
  };
}
async function attachUSB(n) {
  const port = await navigator.serial.requestPort();
  if (!liveNode(n)) return;
  await port.open({ baudRate: 115200 });
  if (!liveNode(n)) {
    await port.close();
    return;
  }
  let reader;
  hub.clean.push(() => {
    if (reader) reader.cancel().catch(() => {});
    else port.close().catch(() => {});
  });
  reader = port.readable.getReader();
  const feed = serialFeed(n);
  (async () => {
    try {
      while (liveNode(n)) {
        let { done, value } = await reader.read();
        if (done) break;
        feed(value);
      }
    } catch (e) {
      endNode(n, "USB read failed. " + e.message);
    } finally {
      reader.releaseLock();
      reader = null;
      endNode(n, "Arduino USB disconnected");
      await port.close().catch(() => {});
    }
  })();
}
async function connectNode(usb) {
  if (hub.active || !activeHub()) return;
  const scale = el("nodeScale").valueAsNumber;
  if (!Number.isInteger(scale) || scale < 1 || scale > 65535)
    throw Error("Enter an integer light reference from 1 to 65535.");
  stopSensors("Starting node");
  hub.nodeError = "";
  hub.active = true;
  hub.gravity = true;
  hub.history = [];
  hub.drawTime = 0;
  hub.start = now();
  let rate = Math.min(25, Number(val("sampleRate")));
  let n = (hub.node = {
    link: usb ? "USB" : "BLE",
    name: "Arduino",
    stage: "Select a sensor node",
    epoch: hub.epoch,
    scale,
    count: 0,
    gaps: 0,
    bad: 0,
    period: 1000 / rate,
  });
  hub.note = "Local Arduino readings only. Radio transmissions are off.";
  drawHub();
  let timer = setInterval(() => {
    if (!liveNode(n)) return;
    if (now() - hub.start > 60000 && !n.time)
      endNode(n, "No Arduino data. Check the sketch and connection.");
    else if (n.time && now() - n.time > 2000)
      endNode(n, "Arduino stream stalled. Reconnect the node.");
    else if (n.subscribed && !n.time && now() - n.subscribed > 6000)
      endNode(n, "No valid GS1 frames. Check the board and sketch version.");
  }, 300);
  hub.clean.push(() => clearInterval(timer));
  try {
    await (usb ? attachUSB(n) : attachBLE(n));
    if (!liveNode(n)) return;
    n.stage = "Waiting for readings";
    n.subscribed = now();
    drawHub();
  } catch (e) {
    endNode(
      n,
      e.name === "NotFoundError"
        ? "No Arduino selected."
        : "Arduino connection failed. " + e.message,
    );
  }
}
Object.assign(commands, {
  nodeBle() {
    return connectNode(false);
  },
  nodeUsb() {
    return connectNode(true);
  },
  nodeStop() {
    stopSensors("Arduino disconnected");
  },
  nodeHub() {
    tool = "Sensor Hub";
    hooks.tools();
  },
});
