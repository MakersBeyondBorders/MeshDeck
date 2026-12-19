import L from "leaflet";
import { toJsonString } from "@bufbuild/protobuf";
const work = el("workspace"),
  commands = {},
  hooks = {},
  btn = (id, label, extra = "") =>
    '<button data-do="' + id + '" ' + extra + ">" + label + "</button>",
  row = (...items) => '<div class="strip">' + items.join("") + "</div>",
  box = (title, body) =>
    '<section class="box"><h3>' + title + "</h3>" + body + "</section>",
  options = (pairs, key) =>
    pairs
      .map(
        ([v, t]) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (String(key) === String(v) ? "selected" : "") +
          ">" +
          esc(t) +
          "</option>",
      )
      .join(""),
  field = (id, label, v = "", type = "text") =>
    "<label>" +
    label +
    '<input id="' +
    id +
    '" type="' +
    type +
    '" value="' +
    esc(v) +
    '"></label>',
  val = (id) => el(id).value;
function download(file, data, type = "application/json") {
  const a = document.createElement("a");
  a.download = "MeshDeck-" + file;
  a.href = URL.createObjectURL(
    new Blob(
      [typeof data === "string" ? data : JSON.stringify(data, null, 2)],
      { type },
    ),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
document.addEventListener("click", async (e) => {
  let b = e.target.closest("[data-do]");
  if (!b || b.disabled) return;
  try {
    await commands[b.dataset.do](b);
  } catch (err) {
    if (dialog.open)
      modal("Action unavailable", "<p>" + esc(err.message) + "</p>");
    else warn(err.message);
  }
});
let trace = [],
  routes = [],
  pending = {},
  trails = {},
  marks = read("pins", []),
  phone,
  atlas,
  layers,
  base,
  prev = -1,
  mon = "Health",
  archive = null,
  slider = 0,
  play,
  tool = "Home",
  source = "Grid",
  measure = [],
  lastRefresh = 0;
function resetSurvey() {
  stopSensors("Session ended");
  sensorInbox.length = 0;
  trace = [];
  routes = [];
  pending = {};
  trails = {};
  archive = null;
  compare = null;
  clearInterval(play);
  play = null;
  hooks.reset?.();
}
function observe(k, v) {
  hooks.config?.(k, v);
}
function workspace(force) {
  if (page !== 4 && hub.active) stopSensors("Sensor Hub closed");
  if (prev === page && !force) {
    if (page === 2) drawMap();
    return;
  }
  if (atlas) {
    atlas.remove();
    atlas = null;
  }
  clearInterval(play);
  play = null;
  prev = page;
  if (page === 2) mapPage();
  if (page === 3) monitor();
  if (page === 4) hooks.tools?.();
}
function located(p) {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 90 &&
    Math.abs(p[1]) <= 180
  );
}
function remember(k, p, t) {
  if (!located(p)) return;
  let a = (trails[k] ??= []);
  if (String(a.at(-1)?.p) !== String(p)) a.push({ p, t });
  if (a.length > 250) a.shift();
}
function geometry(a, b) {
  let r = Math.PI / 180,
    y = (b[1] - a[1]) * r,
    x = a[0] * r,
    z = b[0] * r;
  return (
    (L.latLng(a).distanceTo(b) / 1000).toFixed(3) +
    " km · " +
    (Math.round(
      (Math.atan2(
        Math.sin(y) * Math.cos(z),
        Math.cos(x) * Math.sin(z) - Math.sin(x) * Math.cos(z) * Math.cos(y),
      ) /
        r +
        360) %
        360,
    ) %
      360) +
    "° true"
  );
}
function geoItems() {
  let list = Object.keys(nodes)
    .map((k) => ({
      k,
      p: position(k),
      label: name(k),
      time: nodes[k].position?.time,
      accuracy: nodes[k].position?.gpsAccuracy,
    }))
    .filter((x) => located(x.p));
  return [...list, ...marks, ...(phone ? [phone] : [])].filter((x) =>
    located(x.p),
  );
}
function mapPage() {
  work.innerHTML =
    row(
      btn("fit", "Fit all"),
      btn("gps", "Phone GPS"),
      btn("compass", "Bearing"),
      btn("pins", "Waypoints"),
      btn("tiles", "Basemap"),
      btn("geo", "Export"),
    ) +
    '<div id="map"></div><p id="mapnote"></p>' +
    row(
      btn("mark", "Pin center"),
      btn("measure", "Measure"),
      btn("clearMeasure", "Clear measurement"),
    ) +
    '<div id="maplist"></div>';
  atlas = L.map("map", {
    attributionControl: true,
    preferCanvas: true,
  }).setView([39.65, -78.76], 11);
  L.control.scale().addTo(atlas);
  layers = L.layerGroup().addTo(atlas);
  atlas.on("zoomend", drawMap).on("click", (e) => {
    let p = [e.latlng.lat, e.latlng.wrap().lng];
    if (measuring) {
      if (measure.length === 2) measure = [];
      measure.push(p);
      drawMap();
    } else pinForm(p);
  });
  setBase();
  commands.fit();
  drawMap();
}
let measuring = false;
function drawMap() {
  if (!atlas) return;
  layers.clearLayers();
  let groups = new Map(),
    items = geoItems();
  for (let x of items) {
    let pt = atlas.project(x.p),
      id = Math.floor(pt.x / 34) + "," + Math.floor(pt.y / 34);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(x);
    let a = trails[x.k];
    if (a?.length > 1)
      L.polyline(
        a.map((e) => e.p),
        { color: "#82c8ff", weight: 3 },
      ).addTo(layers);
  }
  for (let group of groups.values()) {
    let x = group[0];
    L.marker(x.p, {
      icon: L.divIcon({
        className: "pin",
        html: esc(group.length > 1 ? group.length : x.label.slice(0, 4)),
        iconSize: [44, 32],
      }),
      title: x.label,
    })
      .addTo(layers)
      .bindPopup(group.map((y) => esc(y.label)).join("<br>"));
  }
  if (measure.length) L.polyline(measure, { color: "#ffbb59" }).addTo(layers);
  for (let p of measure)
    L.circleMarker(p, { radius: 6, color: "#ffbb59" }).addTo(layers);
  txt(
    "mapnote",
    source +
      " · " +
      (measuring
        ? measure.length === 2
          ? geometry(...measure)
          : "Tap two points to measure."
        : items.length
          ? "Tap the map to add a waypoint."
          : "No fixes yet. Showing Cumberland, MD as a starting view."),
  );
  el("maplist").innerHTML = items
    .map((x, i) =>
      btn(
        "focusPin",
        esc(x.label) +
          " · " +
          x.p.map((v) => v.toFixed(5)).join(", ") +
          "<small>" +
          (x.time
            ? new Date(x.time * 1000).toLocaleString()
            : x.k
              ? "Fix time unknown"
              : "Waypoint") +
          (x.accuracy ? " ±" + x.accuracy + " m" : "") +
          "</small>",
        'data-i="' + i + '"',
      ),
    )
    .join("");
}
function setBase() {
  if (base) base.remove();
  base = null;
  if (source === "Online")
    base = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(atlas);
  if (source === "Offline") {
    let Tile = L.GridLayer.extend({
      createTile(c, done) {
        let img = document.createElement("img");
        caches
          .open("md-tiles")
          .then((cache) => cache.match(tileKey(c)))
          .then((r) => r?.blob())
          .then((blob) => {
            if (!blob) return done(null, img);
            img.onload = () => {
              URL.revokeObjectURL(img.src);
              done(null, img);
            };
            img.src = URL.createObjectURL(blob);
          })
          .catch((err) => done(err, img));
        return img;
      },
    });
    base = new Tile({
      attribution: esc(pref("credit") || "Local tiles"),
    }).addTo(atlas);
  }
  drawMap();
}
const tileKey = (c) =>
  new URL("./tiles/" + c.z + "/" + c.x + "/" + c.y, location.href).href;
function pinForm(p) {
  modal(
    "Save waypoint",
    field("pinLabel", "Name", "Waypoint " + (marks.length + 1)) +
      field("pinLat", "Latitude", p[0].toFixed(6), "number") +
      field("pinLng", "Longitude", p[1].toFixed(6), "number") +
      btn("savePin", "Save locally"),
  );
}
function exportGeo(kind) {
  let a = geoItems(),
    lines = Object.entries(trails).filter(([, v]) => v.length > 1),
    coords = (p) => [p[1], p[0]];
  if (kind === "geojson")
    return download("field.geojson", {
      type: "FeatureCollection",
      features: [
        ...a.map((x) => ({
          type: "Feature",
          properties: { name: x.label },
          geometry: { type: "Point", coordinates: coords(x.p) },
        })),
        ...lines.map(([k, v]) => ({
          type: "Feature",
          properties: { name: name(k) },
          geometry: {
            type: "LineString",
            coordinates: v.map((x) => coords(x.p)),
          },
        })),
      ],
    });
  let g = kind === "gpx",
    point = (p) => 'lat="' + p[0] + '" lon="' + p[1] + '"',
    xml = g
      ? '<gpx version="1.1" creator="MeshDeck" xmlns="http://www.topografix.com/GPX/1/1">'
      : '<kml xmlns="http://www.opengis.net/kml/2.2"><Document>';
  for (let x of a)
    xml +=
      (g ? "<wpt " + point(x.p) + ">" : "<Placemark>") +
      "<name>" +
      esc(x.label) +
      "</name>" +
      (g
        ? "</wpt>"
        : "<Point><coordinates>" +
          coords(x.p) +
          "</coordinates></Point></Placemark>");
  for (let [k, v] of lines)
    xml +=
      (g ? "<trk>" : "<Placemark>") +
      "<name>" +
      esc(name(k)) +
      "</name>" +
      (g
        ? "<trkseg>" +
          v.map((x) => "<trkpt " + point(x.p) + "/>").join("") +
          "</trkseg></trk>"
        : "<LineString><coordinates>" +
          v.map((x) => coords(x.p)).join(" ") +
          "</coordinates></LineString></Placemark>");
  download(
    "field." + kind,
    xml + (g ? "</gpx>" : "</Document></kml>"),
    "application/xml",
  );
}
Object.assign(commands, {
  compass() {
    let origin = phone?.p || position(me);
    if (!located(origin))
      throw Error("Get a phone GPS fix or a position from your radio first.");
    let items = geoItems().filter((x) => String(x.p) !== String(origin));
    if (!items.length)
      throw Error("Save a waypoint or receive a peer position first.");
    modal(
      "True bearings",
      "<p>From " +
        (phone ? "phone GPS" : "local radio") +
        ". North up. Bearings use reported coordinates, not the handset orientation.</p>" +
        items
          .map((x) => {
            let g = geometry(origin, x.p),
              deg = parseInt(g.split("·")[1]);
            return (
              '<div class="row item"><svg style="width:38px;height:38px" viewBox="-20 -20 40 40" aria-hidden="true"><circle r="18" stroke="currentColor" fill="none"/><path transform="rotate(' +
              deg +
              ')" fill="#bcfa68" d="M0 -16L7 9 0 5 -7 9Z"/></svg><div>' +
              esc(x.label) +
              "<br>" +
              g +
              "</div></div>"
            );
          })
          .join(""),
    );
  },
  fit() {
    let a = geoItems().map((x) => x.p);
    if (a.length) atlas.fitBounds(a, { maxZoom: 15, padding: [36, 36] });
  },
  gps() {
    if (!navigator.geolocation) throw Error("GPS unavailable");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        phone = {
          k: "phone",
          p: [p.coords.latitude, p.coords.longitude],
          label: "Phone",
          accuracy: Math.round(p.coords.accuracy),
          time: p.timestamp / 1000,
        };
        remember("phone", phone.p, p.timestamp);
        atlas?.setView(phone.p, 15);
        drawMap();
      },
      (e) => warn(e.message),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  },
  focusPin(b) {
    let x = geoItems()[b.dataset.i];
    if (x) atlas.setView(x.p, 17);
  },
  mark() {
    let p = atlas.getCenter().wrap();
    pinForm([p.lat, p.lng]);
  },
  savePin() {
    let p = [Number(val("pinLat")), Number(val("pinLng"))];
    if (
      !located(p) ||
      !val("pinLat") ||
      !val("pinLng") ||
      !val("pinLabel").trim()
    )
      throw Error("Enter a name and valid coordinates.");
    marks.push({ p, label: val("pinLabel").trim() });
    pref("pins", JSON.stringify(marks));
    dialog.close();
    drawMap();
  },
  pins() {
    modal(
      "Waypoints",
      btn("mark", "Add coordinates") +
        marks
          .map((x, i) =>
            btn("removePin", "Remove " + esc(x.label), 'data-i="' + i + '"'),
          )
          .join(""),
    );
  },
  removePin(b) {
    if (confirm("Remove waypoint?")) {
      marks.splice(+b.dataset.i, 1);
      pref("pins", JSON.stringify(marks));
      commands.pins();
      drawMap();
    }
  },
  measure() {
    measuring = true;
    measure = [];
    drawMap();
  },
  clearMeasure() {
    measuring = false;
    measure = [];
    drawMap();
  },
  geo() {
    modal(
      "Export positions & trails",
      row(
        ...["gpx", "kml", "geojson"].map((x) =>
          btn("exportGeo", x.toUpperCase(), 'data-kind="' + x + '"'),
        ),
      ),
    );
  },
  exportGeo(b) {
    exportGeo(b.dataset.kind);
  },
  tiles() {
    modal(
      "Basemap",
      row(...["Grid", "Online", "Offline"].map((x) => btn("base", x))) +
        "<p>Online sends tile coordinates to OpenStreetMap. Offline uses your own licensed XYZ server. Download the current view at this zoom only, up to 64 tiles.</p>" +
        field("template", "Authorized HTTPS URL with {z}/{x}/{y}") +
        field("credit", "Attribution") +
        btn("cacheTiles", "Download visible area") +
        btn("forgetTiles", "Delete saved tiles") +
        '<p id="tileStatus"></p>',
    );
  },
  base(b) {
    source = b.textContent;
    dialog.close();
    setBase();
  },
  async forgetTiles() {
    if (confirm("Delete saved tiles?")) {
      await caches.delete("md-tiles");
      source = "Grid";
      setBase();
      dialog.close();
    }
  },
  async cacheTiles() {
    let template = val("template"),
      url = new URL(template),
      z = atlas.getZoom(),
      bounds = atlas.getPixelBounds(),
      a = bounds.min.divideBy(256).floor(),
      b = bounds.max.divideBy(256).floor();
    if (
      url.protocol !== "https:" ||
      /(^|\.)openstreetmap\.org$/i.test(url.hostname) ||
      !["{x}", "{y}", "{z}"].every((s) => template.includes(s)) ||
      !val("credit")
    )
      throw Error(
        "Enter an authorized HTTPS tile template and attribution. Public OSM tiles are excluded.",
      );
    if ((b.x - a.x + 1) * (b.y - a.y + 1) > 64)
      throw Error("Reduce the visible area.");
    if (pref("credit") && pref("credit") !== val("credit"))
      throw Error("Delete previous tiles before changing providers.");
    let cache = await caches.open("md-tiles"),
      n = 0;
    pref("credit", val("credit"));
    for (let x = a.x; x <= b.x; x++)
      for (let y = a.y; y <= b.y; y++) {
        let res = await fetch(
          template.replace("{x}", x).replace("{y}", y).replace("{z}", z),
          { credentials: "omit", redirect: "error" },
        );
        if (!res.ok || !res.headers.get("content-type")?.startsWith("image/"))
          throw Error("Tile unavailable. Check provider permissions and CORS.");
        await cache.put(tileKey({ x, y, z }), res);
        if (el("tileStatus")) txt("tileStatus", ++n + " tiles cached");
      }
    source = "Offline";
    if (atlas) setBase();
  },
});
const fmt = (n, u = "") =>
    Number.isFinite(n) ? Number(n.toFixed(2)) + u : "—",
  percent = (n) => fmt(n, "%"),
  portName = (n) =>
    ({
      1: "Text",
      3: "Position",
      4: "Identity",
      5: "Routing",
      67: "Telemetry",
      70: "Traceroute",
      320: "Sensor data",
    })[n] || "Port " + n;
function track(m) {
  pending[m.id] = now();
  record({
    t: now(),
    from: me,
    to: m.to[0] === "d" ? +m.to.slice(1) : all,
    port: 1,
    tx: true,
    id: m.id,
  });
}
function record(r) {
  trace.push(r);
  if (trace.length > 2000) trace.shift();
  refreshMonitor();
}
function inspect(p, f) {
  let d = p.payloadVariant.value;
  if (p.payloadVariant.case !== "decoded") return;
  let r = {
    t: now(),
    from: f,
    to: p.to,
    port: d.portnum,
    id: p.id,
    request: d.requestId,
    rssi: p.rxRssi || undefined,
    snr: p.rxRssi ? p.rxSnr : undefined,
    hops: p.hopStart ? p.hopStart - p.hopLimit : null,
    via: p.viaMqtt,
    channel: p.channel,
  };
  sensorReceive(r, d);
  if ([1, 3, 5, 67, 70].includes(d.portnum))
    r.raw = Array.from(d.payload, (b) => b.toString(16).padStart(2, "0")).join(
      " ",
    );
  if (d.portnum === 3) {
    let pos = fromBinary(Mesh.PositionSchema, d.payload);
    r.p = [pos.latitudeI / 1e7, pos.longitudeI / 1e7];
    if (!located(r.p)) delete r.p;
    else remember(f, r.p, r.t);
  }
  if (d.portnum === 67) {
    let t = fromBinary(Telemetry.TelemetrySchema, d.payload).variant;
    if (["deviceMetrics", "environmentMetrics"].includes(t.case))
      r.metrics = JSON.parse(JSON.stringify(t.value));
  }
  if (d.portnum === 5) {
    let a = fromBinary(Mesh.RoutingSchema, d.payload).variant;
    if (a.case === "errorReason") r.ack = a.value;
  }
  if (d.portnum === 70) {
    let v = fromBinary(Mesh.RouteDiscoverySchema, d.payload);
    if (d.requestId) r.route = [me, ...v.route, f];
    if (v.routeBack.length) r.back = [f, ...v.routeBack, me];
  }
  if (pending[d.requestId] && (r.route || r.ack != null || d.portnum === 67))
    r.ms = r.t - pending[d.requestId];
  record(r);
}
function demoSurvey() {
  hooks.demo?.();
  let t = now();
  for (let j = 0; j < 48; j++) {
    let f = 100 + (j % 4),
      p = position(f);
    p[0] -= (48 - j) * 0.00009;
    p[1] += Math.sin(j / 9) * 0.002;
    let r = {
      t: t - (48 - j) * 60000,
      from: f,
      to: all,
      id: 1000 + j,
      port: 67,
      rssi: -78 - (j % 14) - (f % 10),
      snr: 8 - (j % 12),
      p,
      hops: f % 2,
      metrics: {
        batteryLevel: 99 - Math.floor(j / 5) - (f % 10),
        channelUtilization: 10 + (j % 17),
        airUtilTx: 1 + (j % 5),
        temperature: 18 + Math.sin(j / 5) * 3,
        relativeHumidity: 51 + (j % 8),
      },
    };
    if (j % 12 === 5) {
      r.port = 70;
      r.route = [100, 102, 101];
      r.ms = 2400 + j * 30;
    }
    remember(f, p, r.t);
    record(r);
  }
}
let monitors = ["Health", "Packets", "Routes", "Replay", "Activity"];
function monitor() {
  work.innerHTML =
    '<div class="strip tabs">' +
    monitors
      .map((x) => btn("mon", x, 'aria-pressed="' + (mon === x) + '"'))
      .join("") +
    '</div><div id="readings"></div>';
  if (mon === "Packets")
    el("readings").innerHTML =
      '<input id="packetQ" placeholder="Filter by node, port or type" aria-label="Filter packets"><div id="results"></div>';
  if (mon === "Replay")
    el("readings").innerHTML =
      row(
        btn("saveLog", "Save session"),
        btn("openLog", "Open session"),
        btn("play", "Play / pause"),
        btn("liveLog", "Return to live"),
      ) +
      '<input type="range" aria-label="Session time" id="timeline" min="0" max="' +
      Math.max(0, (archive || trace).length - 1) +
      '" value="' +
      slider +
      '"><div id="results"></div>';
  if (el("timeline"))
    el("timeline").oninput = () => {
      slider = +val("timeline");
      paint();
    };
  if (el("packetQ")) el("packetQ").oninput = paint;
  paint();
}
function refreshMonitor() {
  if (page === 3 && !archive && !lastRefresh)
    lastRefresh = setTimeout(() => {
      lastRefresh = 0;
      if (page === 3) paint();
    }, 250);
}
const meter = (title, x) =>
  "<div><small>" + title + "</small><strong>" + esc(x) + "</strong></div>";
function paint() {
  if (!el("readings") || page !== 3) return;
  let a = archive || trace,
    out = el("results") || el("readings");
  if (el("timeline")) el("timeline").max = Math.max(0, a.length - 1);
  let data = mon === "Replay" ? a.slice(0, slider + 1) : a,
    last = data.at(-1),
    tx = data.filter((x) => x.tx),
    ack = tx
      .map((x) => data.find((y) => y.request === x.id && y.ack != null))
      .filter(Boolean),
    metrics =
      data
        .filter(
          (x) =>
            x.from === (archive ? archiveLocal : me) &&
            x.metrics?.channelUtilization != null,
        )
        .at(-1)?.metrics ||
      (!archive && nodes[me]?.deviceMetrics) ||
      {};
  let label = archive
    ? '<p class="flag">Recorded session · read only</p>' +
      btn("liveLog", "Return to live")
    : "";
  let health =
    '<div class="meters">' +
    meter("Frames", data.length) +
    meter("Channel use", percent(metrics.channelUtilization)) +
    meter("TX airtime", percent(metrics.airUtilTx)) +
    meter("Text ACKs", ack.filter((x) => !x.ack).length + " / " + tx.length) +
    meter("Errors", ack.filter((x) => x.ack).length) +
    meter(
      "Latest response",
      fmt(data.filter((x) => x.ms != null).at(-1)?.ms, " ms"),
    ) +
    "</div>";
  let edges = data.filter((x) => x.route),
    routeList = edges
      .slice(-10)
      .reverse()
      .map(
        (x) =>
          "<p>" +
          stamp(x.t) +
          " · " +
          x.route.map(hex).join(" → ") +
          (x.back ? "<br>" + x.back.map(hex).join(" → ") : "") +
          " · " +
          fmt(x.ms, " ms") +
          "</p>",
      )
      .join("");
  let h = "";
  if (mon === "Activity") {
    label = "";
    h =
      events
        .map((x) => "<p>" + stamp(x.t) + " · " + esc(x.s) + "</p>")
        .join("") || "No activity yet.";
  } else if (mon === "Packets")
    h =
      data
        .map((x, i) => [
          i,
          stamp(x.t) +
            " · " +
            hex(x.from) +
            " · " +
            portName(x.port) +
            " (" +
            x.port +
            ") · " +
            fmt(x.rssi, " dBm"),
        ])
        .filter(([, s]) =>
          s.toLowerCase().includes(val("packetQ").toLowerCase()),
        )
        .slice(-150)
        .reverse()
        .map(([i, s]) => btn("packet", esc(s), 'data-i="' + i + '"'))
        .join("") || "No matching decoded packets.";
  else if (mon === "Routes")
    h =
      (!archive
        ? '<label>Destination<select id="peer">' +
          options(
            Object.keys(nodes)
              .filter((k) => +k !== me)
              .map((k) => [k, name(k)]),
            el("peer")?.value,
          ) +
          "</select></label>" +
          row(
            btn("trace", "Request traceroute"),
            btn("ping", "Request telemetry"),
          )
        : "") +
      graph(data) +
      box("Reported routes", routeList || "No route replies yet.");
  else if (mon === "Replay")
    h =
      (last
        ? "<p>" +
          new Date(last.t).toLocaleString() +
          " · " +
          hex(last.from) +
          " · " +
          portName(last.port) +
          "</p>"
        : "No recorded frames.") +
      health +
      graph(data);
  else if (mon === "Health")
    h =
      health +
      "<p>Channel and airtime values come from local radio reports. Missing ACKs are unconfirmed.</p>" +
      box(
        archive ? "Recorded signal history" : "Signal history",
        archive
          ? lineSeries(
              data.map((x) => x.rssi),
              "RSSI",
              " dBm",
            )
          : Object.keys(signals)
              .slice(-12)
              .map(
                (k) =>
                  "<strong>" +
                  esc(name(k)) +
                  "</strong>" +
                  chart(k, "rssi", "dBm") +
                  chart(k, "snr", "dB"),
              )
              .join("") || "Waiting for signal samples.",
      );
  else h = hooks.monitor?.(mon, data) || "";
  out.innerHTML = label + h;
}
function graph(data) {
  let edges = [],
    ids = new Set();
  for (let x of data.slice(-150)) {
    let paths = x.route
      ? [x.route, x.back]
      : x.hops === 0 &&
          !x.via &&
          !x.tx &&
          x.from !== (archive ? archiveLocal : me) &&
          (archive ? archiveLocal : me)
        ? [[x.from, archive ? archiveLocal : me]]
        : [];
    for (let path of paths.filter(Boolean))
      for (let i = 1; i < path.length; i++) {
        let a = path[i - 1],
          b = path[i];
        if (a === all || b === all) continue;
        ids.add(a);
        ids.add(b);
        edges.push([a, b, !!x.route]);
      }
  }
  let list = [...ids].slice(0, 16),
    xy = (k) => {
      let t = (list.indexOf(k) * Math.PI * 2) / list.length;
      return [200 + 145 * Math.cos(t), 160 + 130 * Math.sin(t)];
    };
  return (
    '<svg class="net" viewBox="0 0 400 320" role="img" aria-label="Observed network">' +
    edges
      .filter(([a, b]) => list.includes(a) && list.includes(b))
      .slice(-40)
      .map(
        ([a, b, r]) =>
          '<path d="M' +
          xy(a) +
          " L" +
          xy(b) +
          '" stroke="' +
          (r ? "#bcfa68" : "#8bc4ff") +
          '" stroke-width="2" ' +
          (r ? "" : 'stroke-dasharray="4 4"') +
          "/>" +
          (document.body.dataset.theme === "Conserve" ||
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
            ? ""
            : '<circle r="3" fill="#fff"><animateMotion dur="3s" repeatCount="indefinite" path="M' +
              xy(a) +
              " L" +
              xy(b) +
              '"/></circle>'),
      )
      .join("") +
    list
      .map(
        (k) =>
          '<g transform="translate(' +
          xy(k) +
          ')"><circle r="7" fill="#bcfa68"/><text y="21" fill="white" text-anchor="middle" font-size="11">' +
          hex(k) +
          "</text></g>",
      )
      .join("") +
    "</svg><small>Solid · reported route. Dashed · observed zero-hop reception. Unknown paths omitted. Up to 16 nodes.</small>"
  );
}
function upload(accept, fn) {
  let i = document.createElement("input");
  i.type = "file";
  i.accept = accept;
  i.onchange = async () => {
    try {
      let f = i.files[0];
      if (!f) return;
      if (f.size > 12000000) throw Error("File exceeds 12 MB");
      await fn(await f.text());
    } catch (e) {
      warn("Import failed. " + e.message);
    }
  };
  i.click();
}
function validateSession(x) {
  if (
    x.format !== "MeshDeck/1" ||
    !Array.isArray(x.frames) ||
    x.frames.length > 2000 ||
    !x.frames.every(
      (r) =>
        Number.isFinite(r.t) &&
        Number.isInteger(r.from) &&
        Number.isInteger(r.port) &&
        (!r.route ||
          (Array.isArray(r.route) &&
            r.route.length <= 20 &&
            r.route.every(Number.isInteger))) &&
        (!r.back ||
          (Array.isArray(r.back) &&
            r.back.length <= 20 &&
            r.back.every(Number.isInteger))) &&
        (!r.p || located(r.p)) &&
        (!r.raw || (typeof r.raw === "string" && /^[a-f0-9 ]*$/.test(r.raw))),
    )
  )
    throw Error("Invalid MeshDeck session");
  if (x.local != null && !Number.isInteger(x.local))
    throw Error("Invalid radio ID");
}
function loadTrace(x) {
  validateSession(x);
  archiveLocal = x.local;
  archive = x.frames;
  slider = 0;
  monitor();
}
async function probe(port) {
  let to = +val("peer");
  if (!to || !ready() || archive)
    throw Error("Choose a peer on a connected radio.");
  let id = random();
  if (mode === "demo") {
    record({
      from: to,
      to: me,
      port,
      t: now(),
      ms: 1700,
      route: port === 70 ? [me, to] : undefined,
    });
    paint();
    return;
  }
  let payload =
    port === 70
      ? new Uint8Array()
      : toBinary(
          Telemetry.TelemetrySchema,
          create(Telemetry.TelemetrySchema, {
            variant: { case: "deviceMetrics", value: {} },
          }),
        );
  pending[id] = now();
  await write(session, "packet", {
    id,
    to,
    wantAck: true,
    payloadVariant: {
      case: "decoded",
      value: { portnum: port, payload, wantResponse: true },
    },
  });
  log("Request sent to " + hex(to));
  warn("Request submitted. Waiting for a response.");
}
Object.assign(commands, {
  mon(b) {
    clearInterval(play);
    play = null;
    mon = b.textContent;
    monitor();
  },
  packet(b) {
    let r = (archive || trace)[+b.dataset.i];
    if (!r) return;
    modal(
      "Packet details",
      "<pre>" + esc(JSON.stringify(r, null, 2)) + "</pre>",
    );
  },
  trace() {
    return probe(70);
  },
  ping() {
    return probe(67);
  },
  saveLog() {
    if (confirm("Export session including locations and raw text payloads?"))
      download("session.json", {
        format: "MeshDeck/1",
        local: archive ? archiveLocal : me,
        simulated: mode === "demo",
        frames: archive || trace,
      });
  },
  openLog() {
    upload(".json", (s) => loadTrace(JSON.parse(s)));
  },
  liveLog() {
    archive = null;
    slider = 0;
    clearInterval(play);
    play = null;
    monitor();
  },
  play() {
    if (play) {
      clearInterval(play);
      play = null;
      return;
    }
    let a = archive || trace;
    if (!a.length) return;
    if (slider >= a.length - 1) slider = 0;
    play = setInterval(() => {
      if (slider >= a.length - 1 || !el("timeline")) {
        clearInterval(play);
        play = null;
        return;
      }
      el("timeline").value = ++slider;
      paint();
    }, 550);
  },
});
