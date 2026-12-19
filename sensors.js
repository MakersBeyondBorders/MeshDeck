// Local acquisition, opt-in radio snapshots and MeshDeck/1 sensor frames.
const sensorPort = 320,
  sensorInbox = [],
  sensorRows = [];
const units = {
  ax: "m/s²",
  ay: "m/s²",
  az: "m/s²",
  peak: "m/s²",
  gx: "°/s",
  gy: "°/s",
  gz: "°/s",
  pitch: "°",
  roll: "°",
  heading: "°",
  light: "%",
  lux: "lx",
  sound: "dBFS",
  lat: "°",
  lon: "°",
  alt: "m",
  speed: "m/s",
  accuracy: "m",
};
const sensorKeys = Object.keys(units);
const sources = {
  acc: ["Acceleration", !!window.DeviceMotionEvent],
  gyro: ["Gyroscope", !!window.DeviceMotionEvent],
  tilt: ["Orientation", !!window.DeviceOrientationEvent],
  light: ["Camera brightness", !!navigator.mediaDevices?.getUserMedia],
  lux: ["Ambient lux", !!window.AmbientLightSensor],
  mic: [
    "Microphone level",
    !!navigator.mediaDevices?.getUserMedia &&
      !!(window.AudioContext || window.webkitAudioContext),
  ],
  gps: ["Location", !!navigator.geolocation],
};
const hub = {
  active: false,
  epoch: 0,
  clean: [],
  values: {},
  times: {},
  buffer: [],
  zero: {},
  arm: null,
  record: false,
  lastTX: 0,
  seq: 0,
  sim: false,
  note: "Local only. No transmission is armed.",
};
const activeHub = () =>
  page === 4 && tool === "Sensor Hub" && el("sensorState");
const sc = (id, label, a, selected) =>
  "<label>" +
  label +
  '<select id="' +
  id +
  '">' +
  options(a, selected) +
  "</select></label>";
const sBtn = (id, label) => btn(id, label, 'id="' + id + '"');
toolPages["Sensor Hub"] = () =>
  '<div id="hub"><div id="sensorState" role="status"></div>' +
  nodePanel() +
  row(
    sBtn("startSensor", "Start phone"),
    sBtn("simulateSensor", "Simulate"),
    sBtn("stopSensor", "Stop all"),
  ) +
  '<div id="sourceGrid">' +
  Object.entries(sources)
    .map(
      ([k, [label, ok]]) =>
        '<label><input type="checkbox" id="use_' +
        k +
        '" ' +
        (ok ? "" : "disabled ") +
        (ok && ["acc", "gyro", "tilt"].includes(k) ? "checked" : "") +
        ">" +
        label +
        '<small id="state_' +
        k +
        '">' +
        (ok ? "API detected" : "Unavailable") +
        "</small></label>",
    )
    .join("") +
  "</div>" +
  "<p id=phoneTip>Use motion sensors first. Camera brightness is relative to exposure. Audio is digital level, not calibrated sound pressure. Images and audio stay on this phone and are discarded. GPS is optional.</p>" +
  row(
    sc(
      "sampleRate",
      "Local target",
      [
        [5, "5 Hz"],
        [10, "10 Hz"],
        [25, "25 Hz"],
        [50, "50 Hz"],
      ],
      25,
    ),
    sc(
      "smoothing",
      "Motion filter",
      [
        [1, "Raw"],
        [3, "3 samples"],
        [10, "10 samples"],
      ],
      1,
    ),
  ) +
  '<div id="sensorPlot"></div><div id="sensorStats"></div>' +
  row(
    sBtn("zeroSensor", "Zero axes"),
    sBtn("undoZero", "Reset zero"),
    sBtn("captureSensor", "Record CSV"),
    sBtn("saveSensors", "Export CSV"),
    sBtn("clearSensors", "Clear log"),
  ) +
  '<small id="sensorCount"></small>' +
  box(
    "Transmit a snapshot",
    '<p id="radioHelp"></p>' +
      sc(
        "sensorChannel",
        "Broadcast channel",
        Object.entries(channels).map(([i, s]) => [i, i + " · " + s]),
      ) +
      sc("sensorFormat", "Packet format", [
        [1, "Text · standard message"],
        [sensorPort, "MeshDeck binary · port " + sensorPort],
        [67, "Standard telemetry · real lux only"],
      ]) +
      '<pre id="sensorPreview"></pre><small id="airCost"></small>' +
      row(sBtn("sendSensor", "Review & send once")) +
      "<details><summary>Automatic reports & alerts</summary>" +
      sc("trigger", "Send when", [
        ["timer", "Interval elapsed"],
        ["peak", "Peak acceleration above"],
        ["roll", "Absolute roll above"],
        ["light", "Relative brightness above"],
        ["lux", "Illuminance above"],
        ["sound", "Microphone level above"],
        ["speed", "GPS speed above"],
      ]) +
      field("threshold", "Threshold in displayed units", 12, "number") +
      sc(
        "reportEvery",
        "Interval / minimum alert gap",
        [
          [60, "1 minute"],
          [300, "5 minutes"],
          [900, "15 minutes"],
          [3600, "1 hour"],
        ],
        300,
      ) +
      "<p>Alerts use a rising crossing. An alert suppressed during the minimum gap is discarded. Leaving this tool or locking the phone stops sampling and automatic reports.</p>" +
      sBtn("armSensor", "Review automatic reports") +
      "</details>" +
      sBtn("disarmSensor", "Disarm reports") +
      '<p id="sensorFeedback" role="status"></p>',
  ) +
  box(
    "Received telemetry",
    '<div id="sensorInbox"></div>' +
      row(
        sBtn("testSensor", "Test loopback"),
        sBtn("saveInbox", "Export received CSV"),
      ),
  ) +
  "</div>";
function initHub() {
  hub.note = "No transmission is armed.";
  for (let id of [
    "sensorChannel",
    "sensorFormat",
    "trigger",
    "threshold",
    "reportEvery",
    "smoothing",
    "sampleRate",
  ])
    el(id).oninput = () => {
      hub.arm = null;
      hub.note = "Settings changed. Automatic reports off.";
      drawHub();
    };
  drawHub();
  showInbox();
}
function statusSensor(k, s) {
  if (el("state_" + k)) txt("state_" + k, s);
}
function stopSensors(reason) {
  hub.active = false;
  hub.node = null;
  hub.arm = null;
  hub.epoch++;
  hub.record = false;
  hub.note = reason + ". Reports off.";
  for (let fn of hub.clean.splice(0))
    try {
      fn();
    } catch {}
  hub.values = {};
  hub.times = {};
  hub.buffer = [];
  hub.zero = {};
  hub.sim = false;
  hub.last = null;
  if (activeHub()) {
    for (let [k, [, ok]] of Object.entries(sources))
      statusSensor(k, ok ? "Ready" : "Unavailable");
    drawHub();
  }
}
function putSensor(k, values) {
  let valid = false;
  for (let [id, v] of Object.entries(values))
    if (Number.isFinite(v)) {
      hub.values[id] = v;
      hub.times[id] = now();
      valid = true;
    } else if (k === "gps") {
      delete hub.times[id];
      delete hub.values[id];
    }
  if (valid) statusSensor(k, "Receiving");
}
function listenSensor(type, fn) {
  window.addEventListener(type, fn);
  hub.clean.push(() => window.removeEventListener(type, fn));
}
function prepareMotion(enabled, token) {
  const use = (kind, ctor, keys, fn) => {
    let enable = () => {
        if (hub.epoch === token) listenSensor(kind, fn);
      },
      reject = () => {
        if (hub.epoch === token)
          keys.forEach((k) => statusSensor(k, "Permission denied"));
      };
    try {
      if (ctor?.requestPermission)
        ctor
          .requestPermission()
          .then((x) => (x === "granted" ? enable() : reject()), reject);
      else enable();
    } catch {
      reject();
    }
  };
  let axes = enabled.filter((k) => k === "acc" || k === "gyro");
  if (axes.length)
    use("devicemotion", window.DeviceMotionEvent, axes, (e) => {
      let a = e.acceleration,
        g = e.rotationRate;
      if (axes.includes("acc")) {
        let linear = a && [a.x, a.y, a.z].every(Number.isFinite);
        if (!linear) a = e.accelerationIncludingGravity;
        if (a && [a.x, a.y, a.z].every(Number.isFinite)) {
          if (hub.gravity !== !linear) {
            if (hub.arm)
              hub.note = "Acceleration basis changed. Reports disarmed.";
            hub.arm = null;
            hub.history = [];
            hub.zero = {};
            hub.buffer = [];
            hub.gravity = !linear;
          }
          putSensor("acc", { ax: a.x, ay: a.y, az: a.z });
        }
      }
      if (axes.includes("gyro") && g)
        putSensor("gyro", { gx: g.beta, gy: g.gamma, gz: g.alpha });
    });
  if (enabled.includes("tilt"))
    use("deviceorientation", window.DeviceOrientationEvent, ["tilt"], (e) =>
      putSensor("tilt", {
        pitch: e.beta,
        roll: e.gamma,
        heading:
          e.webkitCompassHeading ??
          (e.absolute && Number.isFinite(e.alpha)
            ? (360 - e.alpha) % 360
            : null),
      }),
    );
}
async function prepareMedia(k, token) {
  const current = () => hub.epoch === token;
  let audio = k === "mic",
    stream,
    ctx;
  try {
    if (audio) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      hub.clean.push(() => ctx.close().catch(() => {}));
      ctx.resume().catch(() => {});
    }
    stream = await navigator.mediaDevices.getUserMedia(
      audio
        ? {
            audio: {
              autoGainControl: false,
              noiseSuppression: false,
              echoCancellation: false,
            },
          }
        : {
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 320 },
            },
          },
    );
    const release = () => stream.getTracks().forEach((t) => t.stop());
    if (!current()) {
      release();
      return;
    }
    hub.clean.push(release);
    let read;
    if (audio) {
      let analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      let buf = new Float32Array(1024);
      read = () => {
        if (ctx.state !== "running") return;
        analyser.getFloatTimeDomainData(buf);
        let rms = Math.sqrt(
          buf.reduce((sum, n) => sum + n * n, 0) / buf.length,
        );
        putSensor("mic", { sound: 20 * Math.log10(Math.max(0.000001, rms)) });
      };
    } else {
      let v = document.createElement("video"),
        c = document.createElement("canvas");
      v.muted = true;
      v.playsInline = true;
      v.srcObject = stream;
      c.width = 32;
      c.height = 24;
      let g = c.getContext("2d", { willReadFrequently: true });
      hub.clean.push(() => {
        v.pause();
        v.srcObject = null;
      });
      await v.play();
      if (!current()) return;
      read = () => {
        if (v.readyState < 2) return;
        g.drawImage(v, 0, 0, 32, 24);
        let d = g.getImageData(0, 0, 32, 24).data,
          sum = 0;
        for (let i = 0; i < d.length; i += 4)
          sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        putSensor("light", { light: sum / (32 * 24 * 2.55) });
      };
    }
    let timer = setInterval(() => {
      if (current() && stream.active) read();
    }, 200);
    hub.clean.push(() => clearInterval(timer));
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop());
    if (current()) statusSensor(k, e.name || "Unavailable");
  }
}
function startHub(sim) {
  let enabled = Object.keys(sources).filter(
    (k) => el("use_" + k).checked && !el("use_" + k).disabled,
  );
  if (!enabled.length && !sim) {
    hub.note = "Select a supported sensor, or try the simulator.";
    drawHub();
    return;
  }
  stopSensors("Starting");
  let token = hub.epoch;
  hub.active = true;
  hub.sim = sim;
  hub.nodeError = "";
  hub.gravity = false;
  hub.note = sim
    ? "Simulated data stays local."
    : "Local acquisition only. No radio reports armed.";
  if (!sim) {
    enabled.forEach((k) => statusSensor(k, "Waiting for data"));
    prepareMotion(enabled, token);
    for (let k of enabled) {
      if (k === "light" || k === "mic") prepareMedia(k, token);
      if (k === "gps")
        try {
          let id = navigator.geolocation.watchPosition(
            (p) => {
              if (hub.epoch === token)
                putSensor("gps", {
                  lat: p.coords.latitude,
                  lon: p.coords.longitude,
                  alt: p.coords.altitude,
                  speed: p.coords.speed,
                  accuracy: p.coords.accuracy,
                });
            },
            () => {
              if (hub.epoch === token) statusSensor("gps", "Fix unavailable");
            },
            { maximumAge: 0, enableHighAccuracy: true },
          );
          hub.clean.push(() => navigator.geolocation.clearWatch(id));
        } catch {
          statusSensor("gps", "Unavailable");
        }
      if (k === "lux")
        try {
          let lux = new AmbientLightSensor({ frequency: 2 });
          lux.onreading = () => {
            if (hub.epoch === token) putSensor("lux", { lux: lux.illuminance });
          };
          lux.onerror = () => {
            if (hub.epoch === token) statusSensor("lux", "Unavailable");
          };
          lux.start();
          hub.clean.push(() => lux.stop());
        } catch {
          statusSensor("lux", "Unavailable");
        }
    }
  }
  hub.history = [];
  hub.drawTime = 0;
  hub.start = now();
  let timer = setInterval(sampleHub, 1000 / Number(val("sampleRate")));
  hub.clean.push(() => clearInterval(timer));
  sampleHub();
  drawHub();
}
const motionAxes = ["ax", "ay", "az", "gx", "gy", "gz"];
function sampleHub() {
  if (!activeHub() || !hub.active || document.hidden) {
    stopSensors("Paused");
    return;
  }
  let t = now(),
    s = (t - hub.start) / 1000,
    v = {};
  if (hub.sim)
    putSensor("sim", {
      ax: 2 * Math.sin(4 * s),
      ay: Math.cos(6 * s),
      az: 3 * Math.sin(2 * s),
      gx: 20 * Math.sin(s),
      gy: 8 * Math.cos(s),
      gz: 6 * Math.sin(3 * s),
      roll: 30 * Math.sin(s),
      pitch: 20 * Math.cos(s),
      heading: (s * 8) % 360,
      light: 55 + 25 * Math.sin(s),
      sound: -38 + 5 * Math.sin(2 * s),
    });
  for (let k of sensorKeys)
    if (
      t - hub.times[k] <
      (k === "lat" ||
      k === "lon" ||
      k === "alt" ||
      k === "speed" ||
      k === "accuracy"
        ? 30000
        : 2000)
    )
      v[k] = hub.values[k] - (hub.zero[k] || 0);
  hub.history.push(v);
  if (hub.history.length > 10) hub.history.shift();
  let filter = Number(val("smoothing"));
  for (let k of motionAxes)
    if (k in v && filter > 1) {
      let a = hub.history
        .slice(-filter)
        .map((x) => x[k])
        .filter(Number.isFinite);
      v = { ...v, [k]: a.reduce((x, y) => x + y, 0) / a.length };
    }
  if (Number.isFinite(v.az)) v.peak = Math.hypot(v.ax, v.ay, v.az);
  hub.last = { t, v };
  hub.buffer.push(hub.last);
  while (hub.buffer[0].t < t - 10000) hub.buffer.shift();
  if (hub.record && Object.keys(v).length) {
    sensorRows.push([
      new Date(t).toISOString(),
      hub.node ? "Arduino " + hub.node.link : hub.sim ? "sim" : "phone",
      hub.gravity ? "gravity" : "linear",
      Object.keys(hub.zero).length > 0,
      filter,
      ...sensorKeys.map((k) => v[k] ?? ""),
    ]);
    if (sensorRows.length >= 60000) {
      hub.record = false;
      hub.note = "Log full. Export and clear before recording again.";
    }
  }
  if (t - hub.drawTime >= 125) {
    drawHub();
    hub.drawTime = t;
  }
  let a = hub.arm;
  if (a) {
    let n = a.key === "roll" ? Math.abs(v[a.key]) : v[a.key],
      above = n >= a.threshold,
      fire = a.key === "timer" || (above && !a.high);
    a.high = above;
    if (fire && t >= a.next && !hub.sending && Object.keys(v).length) {
      a.next = t + a.gap;
      transmitSensor(a).catch((e) => {
        hub.arm = null;
        hub.note = e.message;
        drawHub();
      });
    }
  }
}
function snapshot() {
  if (!hub.active || !hub.last || now() - hub.last.t > 1500) return {};
  let v = { ...hub.last.v };
  if ("peak" in v)
    v.peak = Math.max(
      ...hub.buffer.map((x) => x.v.peak).filter(Number.isFinite),
    );
  return v;
}
function sensorText(v, gravity, zero) {
  return (
    "MD1 " +
    (gravity ? "G+ " : "") +
    (zero ? "ZERO " : "") +
    sensorKeys
      .filter((k) => Number.isFinite(v[k]))
      .map(
        (k) =>
          k +
          "=" +
          Number(v[k].toFixed(["lat", "lon"].includes(k) ? 5 : 2)) +
          (k === "light"
            ? "%"
            : k === "lux"
              ? "lx"
              : k === "sound"
                ? "dBFS"
                : ""),
      )
      .join(" ")
  );
}
function binarySensor(v, t, flags) {
  let keys = sensorKeys.filter((k) => Number.isFinite(v[k])),
    bytes = new Uint8Array(12 + keys.length * 4),
    data = new DataView(bytes.buffer);
  bytes.set([77, 68, 1, flags]);
  data.setUint32(4, Math.floor(t / 1000), true);
  data.setUint32(
    8,
    keys.reduce((n, k) => n | (1 << sensorKeys.indexOf(k)), 0),
    true,
  );
  keys.forEach((k, i) => data.setFloat32(12 + i * 4, v[k], true));
  return bytes;
}
function unpackSensor(b) {
  if (b.length < 16 || b[0] !== 77 || b[1] !== 68 || b[2] !== 1 || b[3] > 3)
    return;
  let d = new DataView(b.buffer, b.byteOffset, b.byteLength),
    mask = d.getUint32(8, true),
    j = 12,
    v = {};
  if (mask >>> sensorKeys.length) return;
  for (let i = 0; i < sensorKeys.length; i++)
    if (mask & (1 << i)) {
      if (j + 4 > b.length) return;
      let value = d.getFloat32(j, true);
      if (!Number.isFinite(value)) return;
      v[sensorKeys[i]] = value;
      j += 4;
    }
  if (j === b.length)
    return {
      v,
      time: d.getUint32(4, true),
      gravity: !!(b[3] & 1),
      zero: !!(b[3] & 2),
    };
}
function buildReport(port, v = snapshot()) {
  if (!Object.keys(v).length) throw Error("Waiting for fresh sensor readings.");
  let zero = Object.keys(hub.zero).length > 0,
    summary = sensorText(v, hub.gravity, zero),
    payload;
  if (port === 1) payload = encoder.encode(summary);
  else if (port === sensorPort)
    payload = binarySensor(v, now(), Number(hub.gravity) + 2 * Number(zero));
  else if (port === 67) {
    if (!Number.isFinite(v.lux) || hub.sim)
      throw Error(
        "This format requires calibrated lux readings. Relative light uses text or binary.",
      );
    payload = toBinary(
      Telemetry.TelemetrySchema,
      create(Telemetry.TelemetrySchema, {
        time: Math.floor(now() / 1000),
        variant: { case: "environmentMetrics", value: { lux: v.lux } },
      }),
    );
    summary = "Illuminance · " + fmt(v.lux, " lx");
  } else throw Error("Unknown format");
  if (payload.length > 200)
    throw Error("Report exceeds 200 bytes. Choose binary or fewer sensors.");
  return { portnum: port, payload, summary };
}
function sensorReceive(r, d) {
  if (d.portnum === sensorPort) {
    let x = unpackSensor(d.payload);
    if (!x) return;
    r.sensor = x;
    r.raw = Array.from(d.payload, (b) => b.toString(16).padStart(2, "0")).join(
      " ",
    );
  } else if (d.portnum === 67) {
    let t = fromBinary(Telemetry.TelemetrySchema, d.payload);
    if (
      t.variant.case !== "environmentMetrics" ||
      !Number.isFinite(t.variant.value.lux)
    )
      return;
    r.sensor = { v: { lux: t.variant.value.lux }, time: t.time };
  } else return;
  sensorInbox.unshift(r);
  if (sensorInbox.length > 200) sensorInbox.pop();
  showInbox();
}
function showInbox() {
  if (!el("sensorInbox")) return;
  let r = sensorInbox[0];
  el("sensorInbox").innerHTML = !r
    ? "Listening for MeshDeck binary and standard lux packets. Text reports appear in Messages."
    : lineSeries(
        sensorInbox
          .filter((x) => x.from === r.from)
          .reverse()
          .map((x) => x.sensor.v.peak),
        "Latest sender · peak",
        " m/s²",
      ) +
      sensorInbox
        .slice(0, 12)
        .map(
          (x) =>
            "<p>" +
            esc(x.sim ? "Loopback" : name(x.from)) +
            " · " +
            stamp(x.t) +
            "<br>" +
            esc(sensorText(x.sensor.v, x.sensor.gravity, x.sensor.zero)) +
            "</p>",
        )
        .join("");
}
const sensorLabels = {
  ax: "Accel X",
  ay: "Accel Y",
  az: "Accel Z",
  gx: "Gyro X",
  gy: "Gyro Y",
  gz: "Gyro Z",
  peak: "Peak · 10 s",
  light: "Brightness",
  sound: "Audio",
  lat: "Latitude",
  lon: "Longitude",
  alt: "Altitude",
  accuracy: "GPS accuracy",
};
function drawHub() {
  if (!activeHub()) return;
  paintNode();
  if (hub.active && !hub.sim && !hub.node && now() - hub.start > 4000) {
    for (let [k, id] of Object.entries({
      acc: "ax",
      gyro: "gx",
      tilt: "pitch",
      mic: "sound",
      light: "light",
      gps: "lat",
      lux: "lux",
    })) {
      let tag = el("state_" + k);
      if (
        tag.textContent === "Waiting for data" ||
        (tag.textContent === "Receiving" &&
          now() - hub.times[id] > (k === "gps" ? 30000 : 2000))
      )
        statusSensor(k, "No fresh readings");
    }
  }
  let v = snapshot(),
    a = hub.arm;
  txt(
    "sensorState",
    !hub.active
      ? "Stopped · local only"
      : (hub.node
          ? "Arduino · " + hub.node.link
          : hub.sim
            ? "Simulator"
            : "Phone") +
          " · " +
          (hub.record ? "recording · " : "") +
          (a ? "AUTO TX · " + a.label : "automatic TX off"),
  );
  el("sensorState").classList.toggle("armed", !!a);
  txt("sensorFeedback", hub.note);
  txt("sensorCount", sensorRows.length + " / 60,000 rows · memory only");
  txt("captureSensor", hub.record ? "End recording" : "Record CSV");
  for (let id of [
    "startSensor",
    "simulateSensor",
    "sampleRate",
    "smoothing",
    ...Object.keys(sources)
      .filter((k) => sources[k][1])
      .map((k) => "use_" + k),
  ])
    el(id).disabled = hub.active;
  el("stopSensor").disabled = !hub.active;
  el("captureSensor").disabled = !hub.active || sensorRows.length >= 60000;
  el("saveSensors").disabled = !sensorRows.length;
  el("zeroSensor").disabled = !motionAxes.some((k) => k in v);
  el("undoZero").disabled = !Object.keys(hub.zero).length;
  el("disarmSensor").hidden = !a;
  txt(
    "radioHelp",
    mode === "live"
      ? "All channel members may receive this report. Verify the channel first."
      : "Connect a radio before starting to enable transmission. Test loopback stays local.",
  );
  let allowed = false;
  try {
    let m = buildReport(+val("sensorFormat"));
    txt("sensorPreview", m.summary);
    txt(
      "airCost",
      m.payload.length +
        " payload bytes · ~" +
        Math.round(airtime(11, 250, 5, m.payload.length + 16)) +
        " ms with Long Fast + assumed 16-byte overhead",
    );
    allowed =
      mode === "live" &&
      !hub.sim &&
      !!val("sensorChannel") &&
      !hub.sending &&
      !hub.arm;
  } catch (e) {
    txt("sensorPreview", e.message);
    txt("airCost", "");
  }
  el("sendSensor").disabled = el("armSensor").disabled = !allowed;
  let curves = ["#bcfa68", "#68cafa", "#ffaf5c"];
  let graph = (keys, label) => {
    let frames = hub.buffer.filter((x) => Number.isFinite(x.v[keys[0]]));
    if (!frames.length) return "";
    let max = Math.max(
      0.01,
      ...frames.flatMap((x) => keys.map((k) => Math.abs(x.v[k] || 0))),
    );
    return (
      "<small>" +
      label +
      " · ±" +
      fmt(max) +
      ' · last 10 s</small><svg class="wave" viewBox="0 0 320 80" role="img" aria-label="' +
      label +
      '"><path d="M0 40H320" stroke="#71857b"/>' +
      keys
        .map(
          (k, i) =>
            '<polyline stroke="' +
            curves[i] +
            '" fill="none" stroke-width="1.6" points="' +
            frames
              .map(
                (x) =>
                  (320 - (hub.last.t - x.t) * 0.032).toFixed(1) +
                  "," +
                  (40 - (36 * (x.v[k] || 0)) / max).toFixed(1),
              )
              .join(" ") +
            '"/>',
        )
        .join("") +
      "</svg>"
    );
  };
  let horizon =
    Number.isFinite(v.roll) && Number.isFinite(v.pitch)
      ? '<svg viewBox="0 0 180 90" class="horizon" role="img" aria-label="Device tilt"><g transform="translate(90 45) rotate(' +
        -v.roll +
        ") translate(0 " +
        Math.max(-40, Math.min(40, v.pitch)) +
        ')"><rect x="-200" y="-200" width="400" height="200" fill="#315568"/><rect x="-200" width="400" height="200" fill="#654833"/><path d="M-200 0H200" stroke="white"/></g><path d="M40 45H80L90 50L100 45H140" stroke="#bcfa68" fill="none" stroke-width="3"/></svg>'
      : "";
  let cards = Object.entries(v)
    .map(
      ([k, n]) =>
        "<div><small>" +
        (sensorLabels[k] || k) +
        " · " +
        units[k] +
        "</small><strong>" +
        n.toFixed(["lat", "lon"].includes(k) ? 5 : 2) +
        "</strong></div>",
    )
    .join("");
  el("sensorPlot").innerHTML =
    (cards ? '<div class="meters">' + cards + "</div>" : "") +
    horizon +
    graph(
      ["ax", "ay", "az"],
      hub.gravity
        ? "Acceleration including gravity (m/s²)"
        : "Linear acceleration (m/s²)",
    ) +
    graph(["gx", "gy", "gz"], "Rotation (°/s)") +
    ["light", "lux", "sound"]
      .filter((k) => k in v)
      .map((k) => graph([k], k + " · " + units[k]))
      .join("");
  let samples = hub.buffer.map((x) => x.v.peak).filter(Number.isFinite);
  if (samples.length) {
    let avg = samples.reduce((a, b) => a + b, 0) / samples.length,
      rms = Math.sqrt(samples.reduce((a, b) => a + b * b, 0) / samples.length);
    txt(
      "sensorStats",
      "X green · Y blue · Z amber. Magnitude (m/s²) · min " +
        fmt(Math.min(...samples)) +
        " · mean " +
        fmt(avg) +
        " · max " +
        fmt(v.peak) +
        " · RMS " +
        fmt(rms) +
        " · σ " +
        fmt(Math.sqrt(Math.max(0, rms * rms - avg * avg))),
    );
  } else
    txt(
      "sensorStats",
      hub.active && !cards
        ? hub.node
          ? "Waiting for valid sensor readings."
          : "Waiting for data. If no readings arrive, check iPhone motion permissions or try another supported source."
        : "",
    );
}
function approveSensor(auto) {
  if (
    !activeHub() ||
    !hub.active ||
    hub.sim ||
    mode !== "live" ||
    !session ||
    document.hidden ||
    hub.sending ||
    hub.arm
  )
    throw Error("Start a sensor source with a live radio connection first.");
  let key = val("trigger"),
    threshold = el("threshold").valueAsNumber,
    gap = +val("reportEvery") * 1000,
    channel = +val("sensorChannel"),
    port = +val("sensorFormat"),
    report = buildReport(port);
  if (!val("sensorChannel") || !Object.hasOwn(channels, channel))
    throw Error("Select a configured channel.");
  let label = channel + " · " + channels[channel],
    fields = Object.keys(snapshot());
  if (
    auto &&
    key !== "timer" &&
    (!fields.includes(key) || !Number.isFinite(threshold))
  )
    throw Error("That trigger needs a live reading and a numeric threshold.");
  let description = auto
    ? key === "timer"
      ? "Every " + gap / 60000 + " min"
      : "When " +
        key +
        " crosses " +
        threshold +
        " " +
        units[key] +
        " · at least " +
        gap / 60000 +
        " min apart"
    : "One report";
  let gps = !hub.node && el("use_gps").checked && port !== 67;
  let sensors = hub.node
    ? ["Arduino motion and relative light"]
    : Object.keys(sources)
        .filter((k) => el("use_" + k).checked)
        .map((k) => sources[k][0]);
  if (
    !confirm(
      description +
        " to ALL listeners on channel " +
        label +
        "?\n" +
        report.summary +
        (auto
          ? "\nFuture readings from " +
            (port === 67 ? "lux only" : sensors.join(", ")) +
            " may be included."
          : "") +
        (gps ? "\nPrecise GPS coordinates may be shared." : "") +
        "\nMessages may be relayed or logged.",
    )
  )
    return;
  let plan = {
    epoch: hub.epoch,
    link: session,
    channel,
    label,
    port,
    key,
    threshold,
    gap,
    next: key === "timer" ? now() + gap : now(),
    high:
      (key === "roll" ? Math.abs(snapshot()[key]) : snapshot()[key]) >=
      threshold,
    report,
  };
  if (auto) {
    hub.arm = plan;
    hub.note = "Armed · " + description;
    drawHub();
  } else return transmitSensor(plan, true);
}
async function transmitSensor(plan, single = false) {
  if (hub.sending) return;
  let permitted = () =>
    hub.active &&
    !hub.sim &&
    !document.hidden &&
    mode === "live" &&
    session === plan.link &&
    hub.epoch === plan.epoch &&
    (single || hub.arm === plan) &&
    plan.channel + " · " + channels[plan.channel] === plan.label;
  if (!permitted()) throw Error("Report cancelled.");
  if (now() - hub.lastTX < 60000 && !single) return;
  let message = single ? plan.report : buildReport(plan.port);
  hub.sending = true;
  try {
    const id = random(),
      packet = {
        id,
        to: all,
        channel: plan.channel,
        wantAck: false,
        payloadVariant: {
          case: "decoded",
          value: { portnum: plan.port, payload: message.payload },
        },
      };
    let bytes = toBinary(
      Mesh.ToRadioSchema,
      create(Mesh.ToRadioSchema, {
        payloadVariant: { case: "packet", value: packet },
      }),
    );
    await enqueue(plan.link, () => {
      if (!permitted()) throw Error("Report cancelled before write.");
      let tx = plan.link.tx;
      return tx.writeValueWithResponse
        ? tx.writeValueWithResponse(bytes)
        : tx.writeValue(bytes);
    });
    hub.lastTX = now();
    if (!permitted()) return;
    log((hub.node ? "Arduino" : "Phone") + " report submitted · " + plan.label);
    if (plan.port === 1)
      add({
        to: "c" + plan.channel,
        from: me,
        id,
        t: now(),
        text: message.summary,
        status: "Sent to radio",
      });
    record({
      t: now(),
      from: me,
      to: all,
      port: plan.port,
      id,
      channel: plan.channel,
      sensorTX: true,
    });
    hub.note = "Submitted to radio · " + stamp(now()) + " · " + plan.label;
  } catch (e) {
    hub.note = "Write failed · " + e.message;
    hub.arm = null;
  } finally {
    hub.sending = false;
    drawHub();
  }
}
function zeroMotion(reset) {
  hub.zero = {};
  if (!reset)
    for (let k of motionAxes)
      if (Number.isFinite(hub.values[k])) hub.zero[k] = hub.values[k];
  hub.arm = null;
  hub.history = [];
  hub.buffer = [];
  hub.note = "Baseline changed. Reports disarmed.";
  sampleHub();
  drawHub();
}
Object.assign(commands, {
  startSensor() {
    startHub(false);
  },
  simulateSensor() {
    startHub(true);
  },
  stopSensor() {
    stopSensors("Stopped");
  },
  zeroSensor() {
    zeroMotion(false);
  },
  undoZero() {
    zeroMotion(true);
  },
  captureSensor() {
    hub.record = !hub.record;
    drawHub();
  },
  clearSensors() {
    if (confirm("Erase this in-memory sensor log?")) {
      sensorRows.length = 0;
      hub.record = false;
      drawHub();
    }
  },
  saveSensors() {
    csv("sensors.csv", [
      [
        "UTC",
        "source",
        "acceleration",
        "zeroed",
        "filter_samples",
        ...sensorKeys.map((k) => k + " (" + units[k] + ")"),
      ],
      ...sensorRows,
    ]);
  },
  saveInbox() {
    csv("received.csv", [
      ["received UTC", "sender", "gravity", "zero", ...sensorKeys],
      ...sensorInbox.map((r) => [
        new Date(r.t).toISOString(),
        r.sim ? "Loopback" : hex(r.from),
        r.sensor.gravity,
        r.sensor.zero,
        ...sensorKeys.map((k) => r.sensor.v[k] ?? ""),
      ]),
    ]);
  },
  sendSensor() {
    return approveSensor(false);
  },
  armSensor() {
    return approveSensor(true);
  },
  disarmSensor() {
    hub.arm = null;
    hub.note = "Automatic reports off.";
    drawHub();
  },
  testSensor() {
    let sample = { ax: 1.25, ay: -0.22, az: 2, peak: 2.37, light: 57 };
    sensorReceive(
      { from: 0, t: now(), sim: true, port: sensorPort },
      { portnum: sensorPort, payload: binarySensor(sample, now(), 0) },
    );
  },
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && hub.active) stopSensors("Page hidden");
});
window.addEventListener("pagehide", () => stopSensors("Page closed"));
