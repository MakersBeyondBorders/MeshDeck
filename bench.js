import { Capacitor } from "@capacitor/core";
import { BleClient } from "@capacitor-community/bluetooth-le";
const nativeBLE = () => Capacitor.isNativePlatform();
async function requestBLE() {
  if (!nativeBLE())
    return navigator.bluetooth.requestDevice({
      filters: [{ services: [service] }],
      optionalServices: [service],
    });
  await BleClient.initialize({ androidNeverForLocation: true });
  let { deviceId: id } = await BleClient.requestDevice({ services: [service] }),
    lostLink;
  const dev = {
    addEventListener(_, cb) {
      lostLink = cb;
    },
    gatt: {
      connected: false,
      async connect() {
        await BleClient.connect(id, () => {
          dev.gatt.connected = false;
          lostLink?.();
        });
        dev.gatt.connected = true;
        return {
          disconnect: dev.gatt.disconnect,
          getPrimaryService: async () => ({
            getCharacteristic: async (uuid) => {
              let handler;
              return {
                addEventListener(_, cb) {
                  handler = cb;
                },
                startNotifications: () =>
                  BleClient.startNotifications(id, service, uuid, (x) =>
                    handler(x),
                  ),
                readValue: () => BleClient.read(id, service, uuid),
                writeValueWithResponse: (b) =>
                  BleClient.write(
                    id,
                    service,
                    uuid,
                    new DataView(b.buffer, b.byteOffset, b.byteLength),
                  ),
              };
            },
          }),
        };
      },
      disconnect() {
        BleClient.disconnect(id).catch(() => {});
      },
    },
  };
  return dev;
}
function serialFrame(b) {
  return Uint8Array.of(0x94, 0xc3, b.length >> 8, b.length & 255, ...b);
}
function parser(onFrame) {
  let a = [];
  return (chunk) => {
    for (let c of chunk) {
      a.push(c);
      while (a.length && (a[0] !== 148 || (a.length >= 2 && a[1] !== 195)))
        a.shift();
      if (a.length >= 4) {
        let n = 256 * a[2] + a[3];
        if (n > 512 || !n) a = [];
        else if (a.length === n + 4) {
          onFrame(new Uint8Array(a.slice(4)));
          a = [];
        }
      }
    }
  };
}
function netURL(url) {
  let u = new URL(url);
  if (
    !["http:", "https:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.search ||
    u.hash
  )
    throw Error(
      "Enter a radio or gateway base URL without credentials or query parameters.",
    );
  return u.href.replace(/\/$/, "");
}
async function link(kind, url) {
  if (mode !== "off") throw Error("Disconnect the current session first.");
  let port;
  if (kind === "USB") {
    if (!navigator.serial)
      throw Error("Web Serial is unavailable here. Try desktop Chrome.");
    port = await navigator.serial.requestPort();
  } else url = netURL(url);
  cancelRetry();
  reset();
  mode = "sync";
  let s = (session = { kind, nonce: random(), chain: Promise.resolve() });
  header();
  page = 0;
  render(true);
  s.timeout = setTimeout(() => {
    if (session === s) stop("Radio sync timed out.");
  }, 60000);
  try {
    if (port) {
      await port.open({ baudRate: 115200 });
      if (session !== s) {
        await port.close();
        return;
      }
      let writer = port.writable.getWriter(),
        reader = port.readable.getReader();
      s.close = async () => {
        try {
          await reader.cancel();
          reader.releaseLock();
          writer.releaseLock();
          await port.close();
        } catch {}
      };
      s.tx = { writeValue: (b) => writer.write(serialFrame(b)) };
      await writer.write(Uint8Array.of(148, 148, 148, 148));
      let feed = parser((b) => {
        if (s === session)
          try {
            receive(b, s);
            if (ready()) render();
          } catch {
            log("Unreadable serial frame");
          }
      });
      (async () => {
        try {
          while (s === session) {
            let { value, done } = await reader.read();
            if (done) break;
            feed(value);
          }
        } finally {
          if (s === session) stop("USB disconnected.");
        }
      })().catch(() => {});
    } else {
      let ac = new AbortController();
      s.close = () => ac.abort();
      async function call(path, args = {}) {
        let r = await fetch(url + "/api/v1/" + path, {
          signal: ac.signal,
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          ...args,
        });
        if (!r.ok) throw Error("HTTP " + r.status);
        return r;
      }
      s.tx = {
        writeValue: (b) =>
          call("toradio", {
            method: "PUT",
            body: b,
            headers: { "Content-Type": "application/x-protobuf" },
          }),
      };
      s.rx = {
        readValue: async () =>
          new DataView(await (await call("fromradio?all=false")).arrayBuffer()),
      };
    }
    await write(s, "wantConfigId", s.nonce);
    if (session !== s) return;
    if (s.rx) {
      s.poll = setInterval(() => drain(s), 2500);
      drain(s);
    }
    s.beat = setInterval(
      () =>
        write(s, "heartbeat", {}).catch(() => {
          if (session === s) stop("Connection lost.");
        }),
      30000,
    );
  } catch (e) {
    if (s === session) stop("Connection failed. " + e.message);
  }
}
let broker,
  brokerState = "Disconnected",
  feed = [],
  profiles = read("profiles", []);
function brokerLabel(s) {
  brokerState = s;
  if (el("brokerState")) txt("brokerState", s);
}
function updateFeed() {
  if (el("feed")) el("feed").textContent = feed.slice(0, 30).join("\n");
}
function connections() {
  return (
    box(
      "Radio link",
      row(
        btn("ble", "Bluetooth"),
        btn("usb", "USB serial"),
        btn("end", "Disconnect"),
      ) +
        "<p>Disconnect before switching radios. Web Serial requires a supported desktop browser.</p>",
    ) +
    box(
      "Arduino sensor node",
      btn("nodeHub", "Open Sensor Hub") +
        "<p>Connect a separate Nano over Bluetooth or USB. Keep your current radio link.</p>",
    ) +
    box(
      "Radio HTTP API or compatible local gateway",
      field("url", "Base URL", "https://") +
        field("profileName", "Local profile name") +
        row(btn("http", "Connect"), btn("saveProfile", "Save profile")) +
        profiles
          .map((x, i) =>
            row(
              btn("choose", esc(x.label), 'data-i="' + i + '"'),
              btn("forget", "Remove", 'data-i="' + i + '"'),
            ),
          )
          .join("") +
        "<p>Use a trusted endpoint with CORS support. HTTPS pages can block plain HTTP.</p>",
    ) +
    box(
      "MQTT · independent read-only feed",
      '<p id="brokerState">' +
        esc(brokerState) +
        "</p>" +
        field("broker", "Secure WebSocket URL", "wss://") +
        field("topic", "JSON topic filter") +
        field("username", "Username (optional)") +
        field("password", "Password (session only)", "", "password") +
        row(btn("subscribe", "Subscribe"), btn("unsubscribe", "Stop feed")) +
        '<pre id="feed">' +
        esc(feed.slice(0, 30).join("\n")) +
        "</pre>",
    )
  );
}
Object.assign(commands, {
  end() {
    stop();
    page = 4;
    render(true);
  },
  ble() {
    if (mode !== "off") throw Error("Disconnect first.");
    return connect();
  },
  usb() {
    return link("USB");
  },
  http() {
    return link("HTTP", val("url"));
  },
  saveProfile() {
    let url = netURL(val("url"));
    profiles.push({ url, label: val("profileName") || url });
    pref("profiles", JSON.stringify(profiles));
    hooks.tools();
  },
  choose(b) {
    let x = profiles[b.dataset.i];
    el("url").value = x.url;
    el("profileName").value = x.label;
  },
  forget(b) {
    profiles.splice(+b.dataset.i, 1);
    pref("profiles", JSON.stringify(profiles));
    hooks.tools();
  },
  async subscribe() {
    let url = new URL(val("broker")),
      topic = val("topic").trim(),
      username = val("username"),
      password = val("password");
    if (url.protocol !== "wss:" || !topic || url.username || url.password)
      throw Error("Provide a WSS broker URL and topic.");
    if (!window.mqtt)
      await new Promise((ok, no) => {
        let js = document.createElement("script");
        js.src = "./mqtt.js";
        js.onload = ok;
        js.onerror = () => no(Error("MQTT library unavailable"));
        document.head.append(js);
      });
    commands.unsubscribe();
    feed = [];
    brokerLabel("Connecting…");
    let c = (broker = window.mqtt.connect(url.href, {
      username: username || undefined,
      password: password || undefined,
      reconnectPeriod: 0,
      connectTimeout: 12000,
    }));
    c.on("connect", () =>
      c.subscribe(topic, (err, grant) =>
        brokerLabel(
          err || grant?.[0]?.qos === 128
            ? "Subscription denied"
            : "Subscribed · " + topic,
        ),
      ),
    );
    c.on("error", (e) => brokerLabel(e.message));
    c.on("close", () => {
      if (broker === c) brokerLabel("Closed");
    });
    c.on("message", (topic, b) => {
      if (broker !== c) return;
      feed.unshift(
        stamp(now()) +
          " " +
          topic.slice(0, 120) +
          " " +
          decoder.decode(b.slice(0, 800)),
      );
      feed.length = Math.min(100, feed.length);
      updateFeed();
    });
  },
  unsubscribe() {
    broker?.end(true);
    broker = null;
    brokerLabel("Disconnected");
  },
});
const presets = [
  ["Short Fast", 7, 250, 5],
  ["Medium Fast", 9, 250, 5],
  ["Long Fast", 11, 250, 5],
  ["Long Moderate", 11, 125, 8],
  ["Long Slow", 12, 125, 8],
];
function airtime(sf, bw, cr, bytes) {
  let ts = 2 ** sf / bw,
    low = ts >= 16 ? 1 : 0;
  return (
    (16 +
      4.25 +
      8 +
      Math.max(
        0,
        Math.ceil((8 * bytes - 4 * sf + 28 + 16) / (4 * (sf - 2 * low))) * cr,
      )) *
    ts
  );
}
function engineering() {
  let specs = [
    ["mhz", "Frequency (MHz)", 915],
    ["km", "Path (km)", 5],
    ["dbm", "TX (dBm)", 20],
    ["gain", "Combined gains (dBi)", 4],
    ["loss", "Cable & other loss (dB)", 2],
    ["sens", "Sensitivity (dBm)", -130],
    ["bytesN", "PHY payload bytes", 48],
    ["capacity", "Usable mAh", 3000],
    ["current", "Average mA", 35],
  ];
  return (
    '<div class="grid">' +
    specs.map(([k, l, v]) => field(k, l, v, "number")).join("") +
    '</div><div id="calc"></div><p>Free space, unobstructed midpoint Fresnel radius. Runtime assumes constant average draw. PHY estimates use explicit header, CRC and 16 preamble symbols. No retransmission or contention allowance.</p>'
  );
}
function recalc() {
  let [f, d, p, g, l, s, b, c, i] = [
    "mhz",
    "km",
    "dbm",
    "gain",
    "loss",
    "sens",
    "bytesN",
    "capacity",
    "current",
  ].map((k) => el(k).valueAsNumber);
  if (
    ![f, d, p, g, l, s, b, c, i].every(Number.isFinite) ||
    Math.min(f, d, c, i) <= 0 ||
    !Number.isInteger(b) ||
    b < 1 ||
    b > 255
  )
    return txt(
      "calc",
      "Enter valid values, positive distance, MHz, current, capacity and 1–255 whole bytes.",
    );
  let wave = 299.792458 / f,
    fs = 20 * Math.log10((4 * Math.PI * d * 1000) / wave),
    rx = p + g - l - fs;
  el("calc").innerHTML =
    '<div class="meters">' +
    meter("Free-space loss", fmt(fs, " dB")) +
    meter("RX estimate", fmt(rx, " dBm")) +
    meter("Link margin", fmt(rx - s, " dB")) +
    meter("Fresnel radius", fmt(Math.sqrt(wave * d * 250), " m")) +
    meter("Wavelength", fmt(wave * 100, " cm")) +
    meter("Quarter wave", fmt(wave * 25, " cm")) +
    meter("Runtime", fmt(c / i, " h")) +
    "</div>" +
    box(
      "Estimated time on air",
      presets
        .map(
          ([k, sf, bw, cr]) =>
            "<p>" +
            k +
            " · SF" +
            sf +
            " / " +
            bw +
            " kHz / 4:" +
            cr +
            " · " +
            fmt(airtime(sf, bw, cr, b), " ms") +
            "</p>",
        )
        .join(""),
    );
}
let tests = read("ranges", []);
function benchView() {
  return (
    row(
      btn("csv", "Session CSV"),
      btn("rangeCSV", "Range CSV"),
      btn("rangeLog", "Log range sample"),
    ) +
    field("rangeNote", "Test location / antenna notes") +
    "<p>" +
    tests.length +
    " saved samples. A sample uses the last received RF signal and reported positions. Relayed measurements reflect the last hop.</p>" +
    box(
      "Range log",
      tests
        .slice(-12)
        .reverse()
        .map((x) => "<p>" + esc(x.join(" · ")) + "</p>")
        .join("") || "No samples",
    ) +
    btn("eraseRanges", "Clear range log")
  );
}
function csv(file, rows) {
  download(
    file + ".csv",
    rows
      .map((row) =>
        row
          .map(
            (x) =>
              '"' +
              (typeof x === "string" && /^[\s]*[=+@-]/.test(x) ? "'" : "") +
              String(x ?? "").replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n"),
    "text/csv",
  );
}
Object.assign(commands, {
  rangeLog() {
    if (!ready()) throw Error("Connect a radio or select the demo.");
    let x = trace.filter((x) => x.rssi && x.from !== me).at(-1);
    if (!x) throw Error("Wait for a signal sample.");
    tests.push([
      new Date(x.t).toISOString(),
      mode,
      hex(x.from),
      x.rssi,
      x.snr,
      x.hops,
      range(x.from)?.km,
      ...(position(me) || ["", ""]),
      ...(position(x.from) || ["", ""]),
      val("rangeNote"),
    ]);
    pref("ranges", JSON.stringify(tests));
    hooks.tools();
  },
  rangeCSV() {
    csv("range", [
      [
        "UTC",
        "mode",
        "node",
        "RSSI",
        "SNR",
        "hops",
        "km",
        "local_lat",
        "local_lon",
        "peer_lat",
        "peer_lon",
        "notes",
      ],
      ...tests,
    ]);
  },
  eraseRanges() {
    if (confirm("Erase all range samples?")) {
      tests = [];
      pref("ranges", "[]");
      hooks.tools();
    }
  },
  csv() {
    csv("session", [
      [
        "UTC",
        "from",
        "to",
        "port",
        "RSSI",
        "SNR",
        "hops",
        "ms",
        "battery",
        "temperature",
        "humidity",
      ],
      ...(archive || trace).map((x) => [
        new Date(x.t).toISOString(),
        hex(x.from),
        x.to,
        x.port,
        x.rssi,
        x.snr,
        x.hops,
        x.ms,
        x.metrics?.batteryLevel,
        x.metrics?.temperature,
        x.metrics?.relativeHumidity,
      ]),
    ]);
  },
});
toolPages["Connections"] = connections;
toolPages["RF calculators"] = engineering;
toolPages["Range tests & CSV"] = benchView;
hooks.afterTools = () => {
  if (el("calc")) {
    recalc();
    work.querySelectorAll(".grid input").forEach((i) => (i.oninput = recalc));
  }
};
commands.packet = (b) => {
  let r = (archive || trace)[+b.dataset.i];
  if (!r) return;
  let decoded = "",
    schema = {
      3: Mesh.PositionSchema,
      5: Mesh.RoutingSchema,
      67: Telemetry.TelemetrySchema,
      70: Mesh.RouteDiscoverySchema,
    }[r.port];
  try {
    let bytes = Uint8Array.from(r.raw?.split(" ") || [], (x) =>
      parseInt(x, 16),
    );
    if (schema)
      decoded = toJsonString(schema, fromBinary(schema, bytes), {
        prettySpaces: 2,
      });
    else if (r.port === 1) decoded = decoder.decode(bytes);
  } catch {
    decoded = "Could not decode payload";
  }
  modal(
    "Packet details",
    "<h3>Decoded payload</h3><pre>" +
      esc(decoded || "No payload retained") +
      "</pre><h3>Fields & payload hex</h3><pre>" +
      esc(JSON.stringify(r, null, 2)) +
      "</pre>",
  );
};
