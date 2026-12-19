import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { Mesh, Telemetry } from "@meshtastic/protobufs";
import {
  createIcons,
  CircleHelp,
  Settings,
  Play,
  MessagesSquare,
  RadioTower,
  Activity,
  Zap,
  SendHorizontal,
  X,
  Bluetooth,
  Unplug,
  Radio,
  MessageCircle,
  List,
  Search,
  Download,
  MapPin,
  Wrench,
} from "lucide";
const icons = () =>
  createIcons({
    icons: {
      CircleHelp,
      Settings,
      Play,
      MessagesSquare,
      RadioTower,
      Activity,
      Zap,
      SendHorizontal,
      X,
      Bluetooth,
      Unplug,
      Radio,
      MessageCircle,
      List,
      Search,
      Download,
      MapPin,
      Wrench,
    },
  });
const $ = (s) => document.querySelector(s),
  el = (id) => $("#" + id),
  txt = (id, s) => (el(id).textContent = s);
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const hex = (id) => "!" + id.toString(16).padStart(8, "0"),
  stamp = (t) =>
    new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
  now = Date.now;
const input = $("form input"),
  dest = el("dest"),
  view = el("view"),
  form = $("form"),
  dialog = $("dialog"),
  encoder = new TextEncoder(),
  decoder = new TextDecoder();
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] || 1,
  all = 0xffffffff;
let mode = "off",
  session,
  me,
  nodes = {},
  channels = {},
  messages = [],
  events = [],
  page = 0,
  target = "c0",
  drafts = {},
  busy = false,
  retain = false,
  cache = false;
const ready = () => ["live", "demo"].includes(mode);
function pref(k, v) {
  try {
    if (v === undefined) return localStorage.getItem("md1:" + k);
    localStorage.setItem("md1:" + k, v);
  } catch {
    warn("Storage unavailable. Keep this page open to retain your session.");
  }
}
function warn(s = "") {
  txt("notice", s);
  el("notice").hidden = !s;
}
function save() {
  if (me && mode !== "demo" && retain)
    pref(hex(me), JSON.stringify(messages.slice(-limit())));
}
function name(n) {
  return (
    book[n]?.alias ||
    nodes[n]?.user?.longName ||
    nodes[n]?.user?.shortName ||
    hex(Number(n))
  );
}
function log(s) {
  events.unshift({ t: now(), s });
  events.length = Math.min(events.length, 300);
  if (page === 3) refreshMonitor();
}
function header() {
  let on = ready(),
    off = mode === "off",
    demo = mode === "demo";
  txt(
    "badge",
    {
      off: "DISCONNECTED",
      demo: "DEMO · SIMULATED",
      live: (session?.kind || "BLUETOOTH") + " CONNECTED",
      pair: "PAIRING",
      sync: "SYNCING RADIO",
    }[mode],
  );
  el("links").hidden = !off;
  el("badge").className = demo ? "sim" : on ? "on" : "";
  txt(
    "title",
    on
      ? name(me)
      : off
        ? "Connect your radio"
        : mode === "pair"
          ? "Choose a radio"
          : "Reading radio settings",
  );
  txt(
    "desc",
    on
      ? [
          hex(me),
          nodes[me]?.deviceMetrics?.batteryLevel <= 100
            ? nodes[me].deviceMetrics.batteryLevel + "% battery"
            : "",
          demo ? "No transmissions" : "Meshtastic",
        ]
          .filter(Boolean)
          .join(" · ")
      : off
        ? "Pair a Meshtastic device over Bluetooth."
        : "Keep this window open and your radio nearby.",
  );
  el("connect").innerHTML =
    '<i data-lucide="' +
    (off ? "bluetooth" : "unplug") +
    '"></i>' +
    (off ? "Connect radio" : demo ? "Exit demo" : on ? "Disconnect" : "Cancel");
  el("demo").hidden = !off;
  icons();
}
function reset() {
  resetSurvey();
  book = {};
  signals = {};
  replies = {};
  meta = {};
  me = undefined;
  nodes = {};
  messages = [];
  events = [];
  channels = {};
  drafts = {};
  target = "c0";
  input.value = "";
  busy = false;
  page = 0;
  warn();
  dialog.close?.();
}
function stop(reason = "") {
  stopSensors("Radio disconnected");
  cancelRetry();
  let s = session;
  session = null;
  if (s) {
    s.close?.();
    clearInterval(s.poll);
    clearInterval(s.beat);
    clearTimeout(s.timeout);
    try {
      s.device?.gatt.disconnect();
    } catch {}
  }
  if (mode === "demo") reset();
  mode = "off";
  busy = false;
  header();
  log(reason || "Disconnected");
  render();
  warn(reason);
}
function change(to) {
  storeDraft();
  target = to;
  input.value = drafts[to] || "";
  page = 0;
  render(true);
}
function check() {
  let n = encoder.encode(input.value).length;
  txt("bytes", n + "/200");
  el("bytes").style.color = n > 200 ? "#ff947e" : "";
  let r = replies[target];
  el("reply").hidden = !r || page !== 0;
  txt(
    "reply",
    r
      ? (r.reaction ? "Reacting" : "Replying") +
          " · " +
          r.text.slice(0, 36) +
          " ×"
      : "",
  );
  let ok =
    ready() && (target[0] === "d" || Object.hasOwn(channels, target.slice(1)));
  input.disabled = !ok;
  el("quick").disabled = !ok;
  form.querySelector("button").disabled =
    !ok || busy || !input.value.trim() || n > 200;
}
function empty(icon, title, body) {
  view.innerHTML =
    '<div class="empty"><i data-lucide="' +
    icon +
    '"></i><strong>' +
    title +
    "</strong>" +
    body +
    "</div>";
  icons();
}
function render(force = false) {
  el("panel").hidden = page >= 2;
  el("workspace").hidden = page < 2;
  workspace(force);
  let bottom = view.scrollHeight - view.clientHeight - view.scrollTop < 45;
  document.querySelectorAll("nav button").forEach((b, i) => {
    b.className = page === i ? "active" : "";
    b.setAttribute("aria-pressed", page === i);
  });
  el("directory").hidden = page !== 1;
  el("threads").disabled = !me;
  let peers = Object.keys(nodes).filter((k) => +k !== me);
  txt("count", peers.length || "");
  form.hidden = el("tools").hidden = page !== 0;
  if (page === 0)
    messages.forEach((m) => {
      if (m.to === target) m.unread = false;
    });
  txt("unread", messages.filter((m) => m.unread).length || "");
  if (page >= 2) return;
  let opts = Object.entries(channels)
    .map(([k, v]) => ["c" + k, "# " + v])
    .concat(peers.map((k) => ["d" + k, "DM · " + name(k) + " " + hex(+k)]));
  if (!opts.length) opts.push(["c0", "Primary channel"]);
  if (!opts.some(([k]) => k === target))
    opts.unshift([target, "# Channel " + target.slice(1)]);
  let html = opts
    .map(([k, v]) => {
      let n = messages.filter((m) => m.to === k && m.unread).length;
      return (
        '<option value="' +
        k +
        '">' +
        esc(v) +
        (n ? " (" + n + " new)" : "") +
        "</option>"
      );
    })
    .join("");
  if (dest._html !== html) {
    dest.innerHTML = html;
    dest._html = html;
  }
  dest.value = target;
  dest.disabled = !me;
  check();
  if (page === 0) {
    let list = messages.filter((m) => m.to === target);
    if (!list.length)
      return empty(
        "message-circle",
        ready() ? "No messages yet" : "No radio connected",
        ready()
          ? "Send the first message in this conversation."
          : "Connect a radio or try the demo to start chatting.",
      );
    let day = "";
    view.innerHTML = list
      .map((m) => {
        let date = new Date(m.t).toLocaleDateString(),
          label = date !== day ? '<small class="day">' + date + "</small>" : "";
        day = date;
        let parent = m.replyId && list.find((x) => x.id === m.replyId);
        return (
          label +
          '<div class="msg ' +
          (m.from === me ? "mine" : "") +
          '"><small>' +
          esc(m.from === me ? "You" : name(m.from)) +
          " · " +
          stamp(m.t) +
          (m.status ? " · " + statusIcon(m.status) + esc(m.status) : "") +
          '</small><button class="bubble" data-msg="' +
          messages.indexOf(m) +
          '">' +
          (m.replyId
            ? "<small>" +
              (m.reaction ? "Reaction to " : "↳ ") +
              esc(parent?.text.slice(0, 52) || "earlier message") +
              "</small>"
            : "") +
          esc(m.text) +
          "</button></div>"
        );
      })
      .join("");
    if (bottom || force) view.scrollTop = view.scrollHeight;
  } else if (page === 1) {
    if (!peers.length)
      return empty(
        "radio-tower",
        "No other nodes",
        ready()
          ? "Listening for mesh traffic."
          : "Connect to see nodes known to your radio.",
      );
    directory(peers);
  } else {
    if (!events.length)
      return empty(
        "activity",
        "No activity",
        "Connection and packet events will appear here.",
      );
    view.innerHTML = events
      .map(
        (e) =>
          '<div class="item"><time>' +
          stamp(e.t) +
          "</time> " +
          esc(e.s) +
          "</div>",
      )
      .join("");
  }
}
function add(m) {
  if (m.id && messages.some((x) => x.from === m.from && x.id === m.id)) return;
  messages.push({
    ...m,
    unread: m.from !== me && (page !== 0 || m.to !== target),
  });
  if (messages.length > limit()) messages.shift();
  if (mode === "live" && m.from !== me) alertUser();
  save();
  if (mode !== "sync") render(page === 0 && m.from === me);
}
function receive(bytes, s) {
  let { case: k, value: v } = fromBinary(
    Mesh.FromRadioSchema,
    bytes,
  ).payloadVariant;
  observe(k, v);
  if (k === "myInfo") {
    me = v.myNodeNum;
    if (nodes[me]?.user) configs.owner = nodes[me].user;
    nodes[me] ??= {};
    book = read("book" + me, {});
    drafts = read("draft" + me, {});
    input.value = drafts[target] || "";
    if (retain)
      try {
        messages = [...JSON.parse(pref(hex(me)) || "[]"), ...messages].slice(
          -limit(),
        );
      } catch {
        warn("Saved transcript could not be read.");
      }
  } else if (k === "metadata") {
    meta = v;
  } else if (k === "nodeInfo") {
    nodes[v.num] = { ...nodes[v.num], ...v };
    if (v.num === me && v.user) configs.owner = v.user;
  } else if (k === "channel" && v.role) {
    channels[v.index] =
      v.settings?.name || (v.index ? "Channel " + v.index : "Primary");
  } else if (k === "configCompleteId" && v === s.nonce && me) {
    clearTimeout(s.timeout);
    mode = "live";
    log("Configuration received · " + hex(me));
    header();
    render(true);
  } else if (k === "rebooted" && mode === "live") {
    stop("Radio restarted. Reconnect to refresh its settings.");
  } else if (k === "packet") {
    let p = v,
      d = p.payloadVariant.value,
      f = p.from || me;
    if (!f) return;
    inspect(p, f);
    let n = (nodes[f] ??= {});
    n.lastHeard = p.rxTime || Math.floor(now() / 1000);
    if (p.rxRssi) {
      n.rssi = p.rxRssi;
      n.snr = p.rxSnr;
      sample(f, n);
    }
    n.viaMqtt = p.viaMqtt;
    n.hopsAway =
      p.hopStart >= p.hopLimit && p.hopStart
        ? p.hopStart - p.hopLimit
        : undefined;
    if (p.payloadVariant.case !== "decoded") {
      log(hex(f) + " · encrypted packet");
      return;
    }
    log(
      hex(f) +
        " · " +
        ({
          1: "Text",
          3: "Position",
          4: "Node info",
          5: "Routing",
          67: "Telemetry",
        }[d.portnum] || "Port " + d.portnum) +
        (n.rssi ? " · " + n.rssi + " dBm" : ""),
    );
    if (d.portnum === 1 && (p.to === all || p.to === me || f === me)) {
      let to = p.to === all ? "c" + p.channel : "d" + (f === me ? p.to : f);
      if (p.to === all)
        channels[p.channel] ??= p.channel ? "Channel " + p.channel : "Primary";
      else if (f === me) nodes[p.to] ??= {};
      add({
        to,
        from: f,
        text: decoder.decode(d.payload),
        t: p.rxTime ? p.rxTime * 1000 : now(),
        id: p.id,
        replyId: d.replyId,
        reaction: !!d.emoji,
      });
    } else if (d.portnum === 4) n.user = fromBinary(Mesh.UserSchema, d.payload);
    else if (d.portnum === 3)
      n.position = fromBinary(Mesh.PositionSchema, d.payload);
    else if (d.portnum === 67) {
      let t = fromBinary(Telemetry.TelemetrySchema, d.payload).variant;
      if (t.case === "deviceMetrics") n.deviceMetrics = t.value;
    } else if (d.portnum === 5) {
      let r = fromBinary(Mesh.RoutingSchema, d.payload).variant,
        m = messages.find((x) => x.from === me && x.id === d.requestId);
      if (m && r.case === "errorReason" && m.status !== "Recipient ACK") {
        m.status = r.value
          ? "Error · " + (Mesh.Routing_Error[r.value] || r.value)
          : m.to === "d" + f
            ? "Recipient ACK"
            : "Mesh ACK";
        save();
      }
    }
    if (f === me && ready()) header();
    if (page === 3) refreshMonitor();
  }
}
const service = "6ba1b218-15a8-461f-9fa8-5dcae273eafd";
function enqueue(s, job) {
  let result = s.chain.then(() => {
    if (session !== s) throw Error("Disconnected");
    return job();
  });
  s.chain = result.catch(() => {});
  return result;
}
function write(s, k, v) {
  let bytes = toBinary(
    Mesh.ToRadioSchema,
    create(Mesh.ToRadioSchema, { payloadVariant: { case: k, value: v } }),
  );
  return enqueue(s, () =>
    s.tx.writeValueWithResponse
      ? s.tx.writeValueWithResponse(bytes)
      : s.tx.writeValue(bytes),
  );
}
async function drain(s) {
  if (session !== s || s.reading) return;
  s.reading = true;
  let iRead = false;
  try {
    for (let i = 0; i < 100 && session === s; i++) {
      let b = await enqueue(s, () => s.rx.readValue());
      if (!b.byteLength || session !== s) break;
      iRead = true;
      if (i === 99) setTimeout(() => drain(s), 0);
      if (mode === "sync" && i % 25 === 0) {
        clearTimeout(s.timeout);
        s.timeout = setTimeout(() => {
          if (session === s) stop("Configuration stalled. Reconnect.");
        }, 60000);
      }
      try {
        receive(new Uint8Array(b.buffer, b.byteOffset, b.byteLength), s);
      } catch (e) {
        log("Unreadable frame · " + e.message);
      }
    }
    if (s === session && ready() && iRead) render();
  } catch (e) {
    if (s === session) lost(s, "Bluetooth read failed. " + e.message);
  } finally {
    s.reading = false;
  }
}
async function connect(device) {
  cancelRetry();
  if (
    !device &&
    !nativeBLE() &&
    (!window.isSecureContext || !navigator.bluetooth?.requestDevice)
  )
    return warn(
      "Open this HTTPS page directly in Bluefy on iPhone or Chrome on Android, then allow Bluetooth access.",
    );
  reset();
  mode = "pair";
  header();
  render();
  prime();
  let s = (session = { nonce: random(), chain: Promise.resolve() });
  try {
    let dev = device || (await requestBLE());
    if (s !== session) return;
    s.device = dev;
    dev.addEventListener("gattserverdisconnected", () => {
      if (s === session) lost(s, "Radio disconnected.");
    });
    mode = "sync";
    header();
    s.timeout = setTimeout(() => {
      if (session === s)
        stop(
          "Sync timed out. Close other radio clients, check pairing and reconnect.",
        );
    }, 60000);
    let server = await dev.gatt.connect();
    if (s !== session) {
      server.disconnect();
      return;
    }
    let g = await server.getPrimaryService(service);
    s.tx = await g.getCharacteristic("f75c76d2-129e-4dad-a1dd-7866124401e7");
    s.rx = await g.getCharacteristic("2c55e69e-4993-11ed-b878-0242ac120002");
    let notify = await g.getCharacteristic(
      "ed9da18c-a800-4f66-a670-aa7547e34453",
    );
    try {
      notify.addEventListener("characteristicvaluechanged", () => drain(s));
      await notify.startNotifications();
    } catch {
      log("Notifications unavailable · polling");
    }
    await write(s, "wantConfigId", s.nonce);
    if (s !== session) return;
    s.poll = setInterval(() => drain(s), 3000);
    s.beat = setInterval(
      () =>
        write(s, "heartbeat", {}).catch(() => {
          if (s === session) lost(s, "Heartbeat failed.");
        }),
      30000,
    );
    drain(s);
  } catch (e) {
    if (s === session)
      stop(
        e.name === "NotFoundError"
          ? "No radio selected. Check that Meshtastic Bluetooth is enabled."
          : "Pairing failed. Close other clients and retry. " + e.message,
      );
  }
}
form.onsubmit = async (e) => {
  e.preventDefault();
  check();
  if (form.querySelector("button").disabled) return;
  let reply = replies[target];
  let s = session,
    m = {
      replyId: reply?.id || 0,
      reaction: !!reply?.reaction,
      text: input.value,
      from: me,
      to: target,
      id: random(),
      t: now(),
      status: "Simulated",
    };
  if (mode === "demo") {
    input.value = "";
    delete replies[target];
    storeDraft();
    add(m);
    log("Simulated transmission");
    return;
  }
  busy = true;
  check();
  try {
    let dm = target.startsWith("d");
    await write(s, "packet", {
      id: m.id,
      to: dm ? +target.slice(1) : all,
      channel: dm ? 0 : +target.slice(1),
      wantAck: true,
      payloadVariant: {
        case: "decoded",
        value: {
          portnum: 1,
          replyId: m.replyId,
          emoji: m.reaction ? 1 : 0,
          payload: encoder.encode(m.text),
        },
      },
    });
    if (session !== s) return;
    if (target === m.to && input.value === m.text) input.value = "";
    if (drafts[m.to] === m.text) drafts[m.to] = "";
    delete replies[m.to];
    storeDraft();
    track(m);
    m.status = "Sent to radio";
    add(m);
    log("Text submitted to radio");
    warn();
  } catch (e) {
    if (session === s)
      warn("Write failed. Check the connection before retrying. " + e.message);
  } finally {
    if (session === s) {
      busy = false;
      check();
    }
  }
};
el("links").onclick = () => {
  tool = "Connections";
  page = 4;
  render(true);
};
el("connect").onclick = () => (mode === "off" ? connect() : stop());
el("demo").onclick = () => {
  cancelRetry();
  reset();
  mode = "demo";
  me = 100;
  channels = { 0: "Primary", 1: "Field team" };
  ["MeshPocket · GSG", "Pine Ridge", "Canal Base", "Trail Crew"].forEach(
    (longName, i) =>
      (nodes[100 + i] = {
        user: { longName },
        snr: 8 - i * 3,
        rssi: -84 - i * 6,
        deviceMetrics: { batteryLevel: 92 - 9 * i },
        hopsAway: i % 2,
        lastHeard: Math.floor(now() / 1000) - i * 95,
      }),
  );
  for (let i = 0; i < 4; i++) {
    let n = nodes[100 + i];
    n.position = {
      latitudeI: 396520000 + i * 21000,
      longitudeI: -787600000 - i * 18000,
    };
    n.deviceMetrics.voltage = 4.05 - i * 0.08;
    for (let j = 0; j < 24; j++)
      sample(
        100 + i,
        {
          rssi: Math.round(n.rssi + Math.sin(j + i) * 6 + (j % 4)),
          snr: n.snr + (j % 4),
        },
        now() - (24 - j) * 60000,
      );
  }
  demoSurvey();
  header();
  log("Demo session started");
  [
    "Radio check from the ridge. How do I sound?",
    "Loud and clear at base.",
    "Copy that. Heading toward the canal.",
  ].forEach((text, i) =>
    add({
      id: i + 1,
      text,
      to: "c0",
      from: [101, 100, 103][i],
      t: now() - 60000 * (4 - i),
    }),
  );
};
function modal(title, body) {
  $("h2").textContent = title;
  $("article").innerHTML = body;
  if (!dialog.open) dialog.showModal();
}
el("help").onclick = () =>
  modal(
    "Pair a Meshtastic radio",
    "<p>1. Open the HTTPS link directly in Bluefy on iPhone or Chrome on Android. Allow Bluetooth access.</p><p>2. Turn on your MeshPocket with Meshtastic firmware. Disconnect other clients. Use the official app first to configure your region and channels.</p><p>3. Tap Connect radio, select your radio and enter the pairing PIN if asked. Wait for sync.</p><p>Keep this page in front. A locked screen may interrupt reception. Reconnect after a drop. Messages use your existing channel settings. DMs use channel index 0. A mesh ACK does not confirm recipient delivery.</p><p>Independent client by Green Shoe Garage. Radio edits require separate review under Tools.</p>",
  );
el("quick").onclick = () =>
  modal(
    "Quick messages",
    canned()
      .map((t) => "<button data-quick>" + esc(t) + "</button>")
      .join("") + '<button data-action="edit">Edit presets</button>',
  );
el("options").onclick = () =>
  modal(
    "Settings & data",
    '<button data-action="diag">Connection diagnostics</button><button data-action="prefs">Alerts, drafts & retention</button><p>Offline interface · ' +
      (cache ? "Cached" : "Cache unconfirmed") +
      '</p><button id="contrast">High contrast · ' +
      (document.body.className ? "On" : "Off") +
      '</button><button id="keep">Save live messages · ' +
      (retain ? "On" : "Off") +
      "</button><p>Optional history saves up to " +
      limit() +
      ' texts per radio in this browser as plain text. Turning it off keeps existing records. Reconnect to load saved messages.</p><button id="export" ' +
      (!messages.length ? "disabled" : "") +
      '>Export current messages (JSON)</button><button id="clear">Clear all MeshDeck history</button>',
  );
$("article").onclick = (e) => {
  let b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.action) {
    action(b);
    return;
  }
  if (b.dataset.do) return;
  if (
    b.id === "clear" &&
    !confirm("Delete all MeshDeck transcripts from this browser?")
  )
    return;
  dialog.close();
  if (b.hasAttribute("data-quick")) {
    delete replies[target];
    input.value += (input.value ? " " : "") + b.textContent;
    storeDraft();
    check();
    input.focus();
  }
  if (b.id === "contrast")
    pref("contrast", document.body.classList.toggle("contrast") ? "1" : "0");
  if (b.id === "keep") {
    retain = !retain;
    pref("save", retain ? "1" : "0");
    save();
  }
  if (b.id === "clear") {
    messages = [];
    drafts = {};
    replies = {};
    input.value = "";
    clearKeys("md1:draft");
    render();
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("md1:!"))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      warn("Could not clear browser storage.");
    }
  }
  if (b.id === "export") {
    let a = document.createElement("a");
    a.download = "MeshDeck-" + now() + ".json";
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            { radio: hex(me), demo: mode === "demo", channels, messages },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
};
el("close").onclick = () => dialog.close();
input.oninput = () => {
  if (replies[target]?.reaction) delete replies[target];
  storeDraft();
  check();
};
dest.onchange = () => change(dest.value);
view.onclick = (e) => {
  let b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.node) change("d" + b.dataset.node);
  else if (b.dataset.profile) profile(b.dataset.profile);
  else if (b.dataset.msg) messageMenu(messages[b.dataset.msg]);
};
document.querySelectorAll("nav button").forEach(
  (b, i) =>
    (b.onclick = () => {
      page = i;
      render(true);
    }),
);
let book = {},
  signals = {},
  meta = {},
  replies = {},
  retry,
  selected,
  ctx;
function read(key, fallback) {
  try {
    return JSON.parse(pref(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
const limit = () => Number(pref("limit")) || 500;
const canned = () =>
  read("presets", [
    "Radio check",
    "Copy that.",
    "On my way.",
    "Arrived safely.",
  ]);
function storeDraft() {
  drafts[target] = input.value;
  if (me && mode !== "demo" && pref("drafts") === "1")
    pref("draft" + me, JSON.stringify(drafts));
}
function cancelRetry() {
  clearTimeout(retry);
  retry = null;
}
function lost(s, reason) {
  const retryable = mode === "live" && pref("retry") === "1" && s.device?.gatt;
  stop(reason);
  if (retryable) {
    warn(reason + " Retrying once in 3 seconds.");
    retry = setTimeout(() => {
      if (mode === "off") connect(s.device);
    }, 3000);
  }
}
document.addEventListener("visibilitychange", () => {
  if (mode !== "live") return;
  if (document.hidden) {
    log("Page hidden · reception may pause");
    return;
  }
  if (session.device?.gatt.connected === false)
    lost(session, "Connection lost while away.");
  else if (session.rx) {
    log("Page resumed · checking queued packets");
    drain(session);
  }
});
function prime() {
  try {
    if (pref("tone") === "1") {
      ctx ??= new AudioContext();
      ctx.resume().catch(() => {});
    }
  } catch {}
}
function alertUser() {
  try {
    if (pref("buzz") === "1") navigator.vibrate?.(120);
    if (ctx && pref("tone") === "1") {
      let o = ctx.createOscillator(),
        g = ctx.createGain();
      o.frequency.value = 850;
      g.gain.value = 0.06;
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.12);
    }
  } catch {}
}
function statusIcon(s) {
  return s.startsWith("Error")
    ? "⚠ "
    : s === "Recipient ACK"
      ? "✓✓ "
      : s === "Mesh ACK"
        ? "✓ "
        : s === "Sent to radio"
          ? "↑ "
          : "";
}
function sample(k, n, t = now()) {
  let a = (signals[k] ??= []);
  a.push({ t, rssi: n.rssi, snr: n.snr });
  if (a.length > 100) a.shift();
}
function position(k) {
  let p = nodes[k]?.position;
  return p?.latitudeI != null &&
    p.longitudeI != null &&
    (p.latitudeI || p.longitudeI)
    ? [p.latitudeI / 1e7, p.longitudeI / 1e7]
    : null;
}
function range(k) {
  let a = position(me),
    b = position(k);
  if (!a || !b) return null;
  let R = Math.PI / 180,
    x = a[0] * R,
    y = b[0] * R,
    d = (b[1] - a[1]) * R;
  let h =
    Math.sin((x - y) / 2) ** 2 +
    Math.cos(x) * Math.cos(y) * Math.sin(d / 2) ** 2;
  let km = 12742 * Math.asin(Math.sqrt(Math.min(1, h))),
    deg =
      (Math.atan2(
        Math.sin(d) * Math.cos(y),
        Math.cos(x) * Math.sin(y) - Math.sin(x) * Math.cos(y) * Math.cos(d),
      ) /
        R +
        360) %
      360;
  return {
    km,
    label:
      km.toFixed(2) +
      " km" +
      (km ? " · " + (Math.round(deg) % 360) + "° true" : ""),
  };
}
const path = (n) =>
  n.viaMqtt
    ? "MQTT"
    : n.hopsAway === 0
      ? "Direct"
      : n.hopsAway > 0
        ? "Relayed"
        : "Unknown route";
function summary(k) {
  let n = nodes[k],
    m = n.deviceMetrics || {};
  return [
    path(n),
    n.hopsAway > 0 ? n.hopsAway + (n.hopsAway === 1 ? " hop" : " hops") : "",
    n.rssi ? n.rssi + " dBm" : "",
    n.snr != null && (n.snr || n.rssi) ? n.snr.toFixed(1) + " dB SNR" : "",
    m.batteryLevel <= 100 ? m.batteryLevel + "%" : "",
    m.voltage ? m.voltage.toFixed(2) + " V" : "",
    range(k)?.label,
  ]
    .filter(Boolean)
    .join(" · ");
}
function heard(k) {
  return nodes[k].lastHeard
    ? "Heard " + new Date(nodes[k].lastHeard * 1000).toLocaleString()
    : "Last heard unknown";
}
function directory(peers) {
  let q = $("#directory input").value.trim().toLowerCase(),
    f = el("filter").value;
  let list = peers.filter(
    (k) =>
      (name(k) + " " + hex(+k) + " " + (nodes[k].user?.longName || ""))
        .toLowerCase()
        .includes(q) &&
      (f === "All" ||
        f === path(nodes[k]) ||
        (f === "Favorites" && book[k]?.star)),
  );
  list.sort((a, b) =>
    ({
      Name: () => name(a).localeCompare(name(b)),
      Recent: () => (nodes[b].lastHeard || 0) - (nodes[a].lastHeard || 0),
      Signal: () => (nodes[b].rssi ?? -999) - (nodes[a].rssi ?? -999),
      Distance: () => (range(a)?.km ?? Infinity) - (range(b)?.km ?? Infinity),
    })[el("sort").value](),
  );
  view.innerHTML =
    list
      .map(
        (k) =>
          '<div class="item row"><button class="profile" data-profile="' +
          k +
          '"><strong>' +
          (book[k]?.star ? "★ " : "") +
          esc(name(k)) +
          "</strong><small>" +
          hex(+k) +
          " · " +
          heard(k) +
          "</small><small>" +
          summary(k) +
          '</small></button><button data-node="' +
          k +
          '">DM</button></div>',
      )
      .join("") || "<p>No matching nodes.</p>";
}
el("directory").oninput = () => render();
el("download").onclick = () => {
  if (!me) return warn("Connect a radio or try the demo first.");
  let rows = Object.keys(nodes).map((k) => {
    let n = nodes[k];
    return {
      id: hex(+k),
      name: name(k),
      hardware: Mesh.HardwareModel[n.user?.hwModel],
      lastHeard: n.lastHeard,
      position: position(k),
      route: path(n),
      hops: n.hopsAway,
      battery: n.deviceMetrics?.batteryLevel,
      voltage: n.deviceMetrics?.voltage,
      samples: signals[k],
    };
  });
  let a = document.createElement("a");
  a.download = "MeshDeck-nodes-" + now() + ".json";
  a.href = URL.createObjectURL(
    new Blob(
      [JSON.stringify({ demo: mode === "demo", nodes: rows }, null, 2)],
      { type: "application/json" },
    ),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
};
function chart(k, field, unit) {
  let a = (signals[k] || []).map((i) => i[field]);
  if (a.length < 2) return "";
  let min = Math.min(...a),
    max = Math.max(...a),
    points = a
      .map(
        (v, i) =>
          (i * 300) / (a.length - 1) +
          "," +
          (max === min ? 30 : 56 - (52 * (v - min)) / (max - min)),
      )
      .join(" ");
  return (
    "<small>" +
    field.toUpperCase() +
    " · " +
    min.toFixed(1) +
    " to " +
    max.toFixed(1) +
    " " +
    unit +
    '</small><svg class="chart" viewBox="0 0 300 60"><polyline fill="none" stroke="currentColor" stroke-width="2" points="' +
    points +
    '"/></svg>'
  );
}
function profile(k) {
  let n = nodes[k],
    p = position(k),
    b = book[k] || {},
    samples = signals[k]?.length || 0;
  selected = k;
  modal(
    name(k),
    "<p>" +
      esc(n.user?.longName || "") +
      " · " +
      hex(+k) +
      "<br>" +
      esc(Mesh.HardwareModel[n.user?.hwModel] || "Hardware unknown") +
      "<br>" +
      heard(k) +
      "</p><p>" +
      summary(k) +
      "<br>" +
      (p
        ? "Reported " + p.map((v) => v.toFixed(5)).join(", ")
        : "Position unknown") +
      "</p><p>" +
      samples +
      " received signal samples this session" +
      (samples < 2 ? " · need two for charts" : " · oldest to newest") +
      "</p>" +
      chart(k, "rssi", "dBm") +
      chart(k, "snr", "dB") +
      '<label>Private nickname<input id="alias" maxlength="40" value="' +
      esc(b.alias || "") +
      '"></label><label>Local notes<textarea id="notes" maxlength="600">' +
      esc(b.notes || "") +
      '</textarea></label><label><input type="checkbox" id="star" ' +
      (b.star ? "checked" : "") +
      '> Favorite node</label><button class="primary" data-action="saveNode">' +
      (mode === "demo" ? "Apply in demo" : "Save on device") +
      "</button>",
  );
}
function messageMenu(m) {
  selected = m;
  modal(
    "Message",
    "<p>" +
      esc(m.text) +
      '</p><button data-action="copy">Copy text</button>' +
      (navigator.share ? '<button data-action="share">Share…</button>' : "") +
      (m.id && ready()
        ? '<button data-action="reply">Reply</button><div class="row">' +
          ["👍", "❤️", "✅", "👀"]
            .map((x) => '<button data-action="react">' + x + "</button>")
            .join("") +
          "</div><small>Choose a reaction, then press Send.</small>"
        : ""),
  );
}
el("reply").onclick = () => {
  if (replies[target]?.reaction) input.value = "";
  delete replies[target];
  storeDraft();
  check();
};
const threadName = (k) =>
  k.startsWith("d")
    ? "DM · " + name(+k.slice(1))
    : "# " + (channels[k.slice(1)] || "Channel " + k.slice(1));
el("threads").onclick = () => {
  let keys = [
    ...new Set([
      ...Object.keys(channels).map((k) => "c" + k),
      ...messages.map((m) => m.to),
      ...Object.keys(drafts).filter((k) => drafts[k]),
    ]),
  ];
  let data = keys.map((k) => {
    let list = messages.filter((m) => m.to === k);
    return {
      k,
      last: list.at(-1),
      n: list.filter((m) => m.unread).length,
      fav: book["fav" + k],
    };
  });
  data.sort(
    (a, b) =>
      Number(!!b.fav) - Number(!!a.fav) || (b.last?.t || 0) - (a.last?.t || 0),
  );
  modal(
    "Conversations",
    ["c", "d"]
      .map(
        (prefix) =>
          "<p>" +
          (prefix === "c" ? "Channels" : "Direct messages") +
          "</p>" +
          data
            .filter((d) => d.k[0] === prefix)
            .map(
              ({ k, last, n, fav }) =>
                '<div class="row"><button class="profile" data-action="go" data-to="' +
                k +
                '">' +
                esc(threadName(k)) +
                (n ? " · " + n + " new" : "") +
                "<small>" +
                esc(
                  drafts[k]
                    ? "Draft · " + drafts[k].slice(0, 30)
                    : last?.text.slice(0, 40) || "No messages",
                ) +
                '</small></button><button class="star" aria-label="Favorite conversation" data-action="fav" data-to="' +
                k +
                '">' +
                (fav ? "★" : "☆") +
                "</button></div>",
            )
            .join(""),
      )
      .join("") + "<p>Start a new direct message from Nodes.</p>",
  );
};
el("find").onclick = () => {
  modal(
    "Search messages",
    '<input type="search" id="query" aria-label="Search text" placeholder="Text or sender"><div id="hits"></div>',
  );
  el("query").oninput = () => {
    let q = el("query").value.trim().toLowerCase();
    el("hits").innerHTML =
      messages
        .map((m, i) => ({ m, i }))
        .reverse()
        .filter(({ m }) =>
          (m.text + " " + name(m.from)).toLowerCase().includes(q),
        )
        .map(
          ({ m, i }) =>
            '<button class="profile" data-action="hit" data-index="' +
            i +
            '"><small>' +
            esc(threadName(m.to)) +
            " · " +
            new Date(m.t).toLocaleString() +
            "</small>" +
            esc(m.text) +
            "</button>",
        )
        .join("") || "<p>No matches.</p>";
  };
  el("query").oninput();
  el("query").focus();
};
function action(b) {
  let a = b.dataset.action,
    k = b.dataset.to;
  if (a === "diag")
    return modal(
      "Connection diagnostics",
      "<p>Secure page · " +
        (isSecureContext ? "Yes" : "No") +
        "<br>Bluetooth picker · " +
        (navigator.bluetooth?.requestDevice ? "Available" : "Unavailable") +
        "<br>Link · " +
        esc(el("badge").textContent) +
        "<br>Radio · " +
        esc(Mesh.HardwareModel[meta.hwModel] || "Unknown") +
        "<br>Firmware · " +
        esc(meta.firmwareVersion || "Unknown") +
        "<br>Channels · " +
        Object.keys(channels).length +
        "<br>Nodes including local · " +
        Object.keys(nodes).length +
        "</p><p>Use Bluefy on iPhone. Keep the screen awake and disconnect other clients. After a drop, reconnect manually if the browser declines automatic access.</p>",
    );
  if (a === "prefs")
    return modal(
      "Preferences",
      ["retry", "drafts", "tone", "buzz"]
        .map(
          (k, i) =>
            '<label><input type="checkbox" id="' +
            k +
            '" ' +
            (pref(k) === "1" ? "checked" : "") +
            "> " +
            [
              "Retry once after link loss",
              "Save drafts in plain text",
              "Incoming sound",
              "Vibrate if supported",
            ][i] +
            "</label>",
        )
        .join("") +
        '<label>Messages per radio <select id="limit">' +
        [100, 500, 1000]
          .map(
            (n) =>
              "<option " +
              (n === limit() ? "selected" : "") +
              ">" +
              n +
              "</option>",
          )
          .join("") +
        '</select></label><p>Lower limits trim the active history. Turning off draft storage clears saved drafts. Alerts depend on browser support.</p><button data-action="apply">Apply</button>',
    );
  if (a === "edit")
    return modal(
      "Quick messages",
      '<p>One preset per line, up to 20.</p><textarea rows="8" id="presets">' +
        esc(canned().join("\n")) +
        '</textarea><button data-action="presets">Save presets</button>',
    );
  if (a === "apply") {
    for (let key of ["retry", "drafts", "tone", "buzz"])
      pref(key, el(key).checked ? "1" : "0");
    if (!el("drafts").checked) clearKeys("md1:draft");
    pref("limit", el("limit").value);
    messages = messages.slice(-limit());
    storeDraft();
    save();
    prime();
    render();
  }
  if (a === "presets")
    pref(
      "presets",
      JSON.stringify(
        el("presets")
          .value.split("\n")
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 20),
      ),
    );
  if (a === "saveNode") {
    book[selected] = {
      alias: el("alias").value.trim(),
      notes: el("notes").value,
      star: el("star").checked,
    };
    saveBook();
    render();
  }
  if (a === "fav") {
    book["fav" + k] = !book["fav" + k];
    saveBook();
    return el("threads").onclick();
  }
  if (a === "go") change(k);
  if (a === "hit") {
    let i = b.dataset.index;
    if (messages[i]) {
      change(messages[i].to);
      let match = view.querySelector('[data-msg="' + i + '"]');
      match?.scrollIntoView({ block: "center" });
      match?.focus();
    }
  }
  if (a === "copy") {
    if (!navigator.clipboard)
      return modal(
        "Copy manually",
        "<textarea>" + esc(selected.text) + "</textarea>",
      );
    navigator.clipboard
      .writeText(selected.text)
      .catch(() => warn("Clipboard permission denied."));
  }
  if (a === "share") navigator.share({ text: selected.text }).catch(() => {});
  if (a === "reply" || a === "react") {
    if (
      a === "react" &&
      input.value &&
      !confirm("Replace the draft with this reaction?")
    )
      return;
    replies[target] = {
      id: selected.id,
      text: selected.text,
      reaction: a === "react",
    };
    if (a === "react") input.value = b.textContent;
    storeDraft();
    check();
  }
  dialog.close();
  if (a === "reply") input.focus();
}
function saveBook() {
  if (me && mode !== "demo") pref("book" + me, JSON.stringify(book));
}
function clearKeys(prefix) {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(prefix))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    warn("Could not clear stored data.");
  }
}

retain = pref("save") === "1";
document.body.classList.toggle("contrast", pref("contrast") === "1");
function boot() {
  header();
  render();
  registerWorker();
}
function registerWorker() {
  if (!nativeBLE() && "serviceWorker" in navigator)
    navigator.serviceWorker
      .register("./sw.js")
      .then(() => navigator.serviceWorker.ready)
      .then(() => (cache = true))
      .catch(() => {});
}
