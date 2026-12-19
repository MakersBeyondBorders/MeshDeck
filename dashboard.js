let overlay = "rssi",
  dashboard = read("widgets", [
    "Coverage",
    "Power",
    "Environment",
    "Availability",
    "Network",
  ]),
  compare = null,
  compareName = "",
  archiveLocal = null;
const widgetNames = [
  "Coverage",
  "Power",
  "Environment",
  "Availability",
  "Network",
];
monitors.splice(1, 0, "Dashboard");
function lineSeries(a, label, unit) {
  let values = a.filter(Number.isFinite);
  if (!values.length) return "";
  let min = Math.min(...values),
    max = Math.max(...values),
    pts = values.map(
      (x, i) =>
        4 +
        (i * 292) / Math.max(1, values.length - 1) +
        "," +
        (max === min ? 30 : 54 - ((x - min) * 48) / (max - min)),
    );
  return (
    "<small>" +
    esc(label) +
    " · " +
    fmt(values.at(-1), unit) +
    " · " +
    values.length +
    ' samples</small><svg class="chart" role="img" aria-label="' +
    esc(label) +
    '" viewBox="0 0 300 60"><polyline fill="none" stroke="#bcfa68" stroke-width="2.5" points="' +
    pts.join(" ") +
    '"/><circle cx="' +
    pts.at(-1).split(",")[0] +
    '" cy="' +
    pts.at(-1).split(",")[1] +
    '" r="3" fill="#bcfa68"/></svg>'
  );
}
function coverage(a) {
  let byNode = {},
    points = [];
  for (let r of a) {
    let b = (byNode[r.from] ??= {});
    if (located(r.p)) b.p = r.p;
    if (!b.p && !archive && located(position(r.from))) b.p = position(r.from);
    let v = r[overlay] ?? r.metrics?.[overlay];
    if (b.p && Number.isFinite(v)) points.push({ p: b.p, v, k: r.from });
  }
  if (!points.length)
    return "Waiting for reported positions and matching samples.";
  let ys = points.map((x) => x.p[0]),
    xs = points.map((x) => x.p[1]),
    lat = (Math.max(...ys) + Math.min(...ys)) / 2,
    lng = (Math.max(...xs) + Math.min(...xs)) / 2,
    c = Math.cos((lat * Math.PI) / 180),
    scale = Math.min(
      320 / Math.max(0.0001, (Math.max(...xs) - Math.min(...xs)) * c),
      205 / Math.max(0.0001, Math.max(...ys) - Math.min(...ys)),
    );
  let vs = points.map((x) => x.v),
    lo = Math.min(...vs),
    hi = Math.max(...vs);
  return (
    '<svg class="net" viewBox="0 0 400 280" role="img" aria-label="North-up relative sensor locations"><text x="12" y="20" fill="white">N ↑</text>' +
    points
      .slice(-400)
      .map(
        ({ p, v, k }) =>
          '<circle cx="' +
          (200 + (p[1] - lng) * scale * c) +
          '" cy="' +
          (140 - (p[0] - lat) * scale) +
          '" r="16" opacity=".56" fill="hsl(' +
          (220 - (200 * (v - lo)) / (hi - lo || 1)) +
          ' 85% 60%)"><title>' +
          hex(k) +
          " · " +
          fmt(v) +
          "</title></circle>",
      )
      .join("") +
    "</svg><p>Blue " +
    fmt(lo) +
    " → orange " +
    fmt(hi) +
    " · " +
    esc(overlay) +
    "</p><small>Relative reported locations. RSSI is measured at the receiver, possibly via relay. This is not a coverage prediction.</small>"
  );
}
function dashboardBody(data) {
  let keys = [...new Set(data.map((x) => x.from))].slice(-16),
    series = keys.map((k) => [k, data.filter((x) => x.from === k)]);
  function plot(fields) {
    return (
      series
        .map(([k, rows]) =>
          fields
            .map(([f, u]) =>
              lineSeries(
                rows.map((r) => r.metrics?.[f]),
                hex(k) + " " + f,
                u,
              ),
            )
            .join(""),
        )
        .join("") || "No telemetry in this session."
    );
  }
  let content = {
    Coverage: () =>
      row(
        ...["rssi", "temperature", "relativeHumidity"].map((x) =>
          btn("overlay", x, 'aria-pressed="' + (x === overlay) + '"'),
        ),
      ) + coverage(data),
    Power: () =>
      plot([
        ["batteryLevel", "%"],
        ["voltage", " V"],
      ]),
    Environment: () =>
      plot([
        ["temperature", " °C"],
        ["relativeHumidity", "%"],
        ["barometricPressure", " hPa"],
      ]),
    Availability: () =>
      "<small>Each bar indicates traffic in one of 24 equal session intervals. Gaps do not prove a node was offline.</small>" +
      series
        .map(([k, rows]) => {
          let start = data[0].t,
            span = Math.max(1, data.at(-1).t - start);
          let slots = new Set(
            rows.map((r) => Math.floor((23 * (r.t - start)) / span)),
          );
          return (
            "<p>" +
            hex(k) +
            '</p><div class="slots">' +
            Array.from(
              { length: 24 },
              (_, i) => '<i class="' + (slots.has(i) ? "seen" : "") + '"></i>',
            ).join("") +
            "</div>"
          );
        })
        .join(""),
    Network: () => graph(data),
  };
  return (
    '<div class="dash">' +
    dashboard
      .filter((k) => widgetNames.includes(k))
      .map((k) => box(k, content[k]()))
      .join("") +
    "</div>"
  );
}
function compareCards(a, label) {
  let r = a.filter((x) => x.rssi).map((x) => x.rssi),
    avg = r.length ? r.reduce((x, y) => x + y, 0) / r.length : null;
  return box(
    esc(label),
    "<p>" +
      a.length +
      " frames · " +
      new Set(a.map((x) => x.from)).size +
      " senders · mean RSSI " +
      fmt(avg, " dBm") +
      "</p>" +
      a
        .filter((x) => x.route)
        .slice(-4)
        .map((x) => "<p>" + x.route.map(hex).join(" → ") + "</p>")
        .join(""),
  );
}
hooks.monitor = (k, data) =>
  row(
    btn("widgets", "Widgets"),
    btn("full", "Fullscreen"),
    btn("compare", "Compare session"),
    btn("gateway", "Gateways"),
  ) +
  (compare
    ? '<div class="dash">' +
      compareCards(data, "Current selection") +
      compareCards(compare, compareName) +
      "</div>" +
      btn("endCompare", "Close comparison")
    : "") +
  dashboardBody(data);
Object.assign(commands, {
  overlay(b) {
    overlay = b.textContent;
    paint();
  },
  widgets() {
    modal(
      "Dashboard",
      widgetNames
        .map(
          (k) =>
            '<label class="check"><input type="checkbox" value="' +
            k +
            '" ' +
            (dashboard.includes(k) ? "checked" : "") +
            "> " +
            k +
            "</label>",
        )
        .join("") + btn("applyWidgets", "Apply"),
    );
  },
  applyWidgets() {
    dashboard = [...document.querySelectorAll("article input:checked")].map(
      (x) => x.value,
    );
    pref("widgets", JSON.stringify(dashboard));
    dialog.close();
    paint();
  },
  async full() {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (document.documentElement.requestFullscreen)
      try {
        await document.documentElement.requestFullscreen();
        return;
      } catch {}
    document.body.classList.toggle("focus");
  },
  compare() {
    upload(".json", (s) => {
      let x = JSON.parse(s);
      validateSession(x);
      compare = x.frames;
      compareName = Number.isInteger(x.local) ? hex(x.local) : "Second session";
      paint();
    });
  },
  endCompare() {
    compare = null;
    paint();
  },
  gateway() {
    modal(
      "Compare gateways",
      "<p>Enter two trusted HTTPS endpoints returning MeshDeck/1 session JSON with CORS access. This reads snapshots without draining either radio.</p>" +
        field("ga", "Gateway A") +
        field("gb", "Gateway B") +
        btn("readGate", "Compare now"),
    );
  },
  async readGate() {
    let results = await Promise.all(
      ["ga", "gb"].map(async (k) => {
        let r = await fetch(netURL(val(k)), {
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
        });
        if (!r.ok) throw Error("HTTP " + r.status);
        let x = await r.json();
        validateSession(x);
        return x;
      }),
    );
    archive = results[0].frames;
    archiveLocal = results[0].local;
    compare = results[1].frames;
    compareName = "Gateway B";
    dialog.close();
    paint();
  },
  backupLocal() {
    if (
      !confirm(
        "Export plain-text messages, notes, waypoints, profiles and preferences? Keep the file private.",
      )
    )
      return;
    download("local.json", {
      format: "MeshDeck-local/2",
      values: Object.fromEntries(
        Object.keys(localStorage)
          .filter(validKey)
          .map((k) => [k, localStorage.getItem(k)]),
      ),
    });
  },
  restoreLocal() {
    upload(".json", (s) => {
      let { format, values } = JSON.parse(s);
      if (
        !["MeshDeck-local/1", "MeshDeck-local/2"].includes(format) ||
        !values ||
        typeof values !== "object" ||
        Array.isArray(values)
      )
        throw Error("Unsupported backup");
      let entries = Object.entries(values);
      for (let [k, v] of entries) {
        if (!validKey(k) || typeof v !== "string")
          throw Error("Unknown setting");
        let key = k.slice(4);
        if (
          ["save", "contrast", "retry", "tone", "buzz", "drafts"].includes(key)
        ) {
          if (!["0", "1"].includes(v)) throw Error("Invalid preference");
          continue;
        }
        if (key === "theme" || key === "limit") {
          if (
            ![
              "Default",
              "Night",
              "Sunlight",
              "Conserve",
              "100",
              "500",
              "1000",
            ].includes(v)
          )
            throw Error("Invalid preference");
          continue;
        }
        let x = JSON.parse(v);
        if (
          ["pins", "ranges", "widgets", "profiles", "presets"].includes(key) ||
          key.startsWith("!")
        ) {
          if (!Array.isArray(x)) throw Error("Invalid list");
          if (
            key === "pins" &&
            !x.every((p) => located(p.p) && typeof p.label === "string")
          )
            throw Error("Invalid waypoint");
          if (key === "ranges" && !x.every(Array.isArray))
            throw Error("Invalid samples");
          if (
            key === "profiles" &&
            !x.every((p) => netURL(p.url) && typeof p.label === "string")
          )
            throw Error("Invalid profile");
          if (
            ["widgets", "presets"].includes(key) &&
            !x.every((p) => typeof p === "string")
          )
            throw Error("Invalid list");
          if (
            key.startsWith("!") &&
            !x.every(
              (m) =>
                typeof m.text === "string" &&
                typeof m.to === "string" &&
                /^[dc]\d+$/.test(m.to) &&
                Number.isInteger(m.from) &&
                Number.isFinite(m.t) &&
                (!m.status || typeof m.status === "string"),
            )
          )
            throw Error("Invalid transcript");
        } else if (
          !x ||
          typeof x !== "object" ||
          Array.isArray(x) ||
          (key.startsWith("draft") &&
            !Object.entries(x).every(
              ([k, v]) => /^[dc]\d+$/.test(k) && typeof v === "string",
            ))
        )
          throw Error("Invalid record");
      }
      if (mode !== "off") throw Error("Disconnect before restoring.");
      if (
        !confirm(
          "Overwrite " + entries.length + " matching local records and reload?",
        )
      )
        return;
      let prior = entries.map(([k]) => [k, localStorage.getItem(k)]);
      try {
        entries.forEach(([k, v]) => localStorage.setItem(k, v));
      } catch (e) {
        prior.forEach(([k]) => localStorage.removeItem(k));
        prior.forEach(([k, v]) => {
          if (v !== null) localStorage.setItem(k, v);
        });
        throw e;
      }
      location.reload();
    });
  },
  guide() {
    modal("MeshDeck field guide", guide());
  },
});
function validKey(k) {
  return /^md1:(?:![a-f0-9]{8}|book\d+|draft\d+|limit|drafts|contrast|save|tone|buzz|retry|kit|theme|widgets|pins|ranges|profiles|presets)$/.test(
    k,
  );
}
function guide() {
  return [
    [
      "Start",
      "Use Bluefy on iPhone or Chrome on Android over HTTPS. Close other clients. Pair, wait for sync, then check node identity. Use Try demo to practice.",
    ],
    [
      "Messaging",
      "Select the channel or DM. Tap a message to reply. An upward arrow means submitted. Mesh ACK does not establish delivery. Check channel privacy before sending.",
    ],
    [
      "Map",
      "Fit all includes saved pins. GPS reads this phone once and never transmits the fix. Positions may be stale. Online maps disclose the viewed area. Save authorized tiles for each zoom before leaving coverage.",
    ],
    [
      "Monitor",
      "Health and dashboard report decoded session traffic. Packets may contain personal data. Routes requests transmit on the mesh. Replay uses the slider, not real-time spacing. Return to live before testing.",
    ],
    [
      "Tools",
      "Connect via BLE, USB or a trusted network API. Review local radio edits before writing. Backups omit credentials. Keep local data exports private. Save a recovery copy before upgrades.",
    ],
    [
      "Field use",
      "Save references as plain text. Reminders depend on an open client. Keep the page foregrounded. Check offline startup, link recovery and your backup communication plan before departure.",
    ],
    [
      "Troubleshooting",
      "For lost Bluetooth close other clients, check PIN and reconnect. For HTTP check TLS and CORS. Reload once online after upgrades. If a browser lacks Web Bluetooth use the demo or a compatible transport.",
    ],
  ]
    .map(([h, s]) => "<h3>" + h + "</h3><p>" + s + "</p>")
    .join("");
}
toolPages["Backup & recovery"] = () =>
  box(
    "Browser data",
    "<p>Restore matching records from a MeshDeck local backup while disconnected. Excludes tile downloads, broker credentials and radio secrets. Your v1.2 history remains under the same browser keys.</p>" +
      row(
        btn("backupLocal", "Export data"),
        btn("restoreLocal", "Restore data"),
      ),
  );
toolPages["Field guide"] = guide;
