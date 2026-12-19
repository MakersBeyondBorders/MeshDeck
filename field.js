import { Admin, Config, ModuleConfig, Channel } from "@meshtastic/protobufs";
let configs = {},
  stage = null,
  formKeys = [],
  kit = read("kit", {
    journal: "",
    roster: "",
    gear: "",
    status: "",
    docs: "",
    report: "",
    due: "",
  }),
  toolPages = {};
const configFields = {
  owner: { longName: ["Node name", 39], shortName: ["Short name", 4] },
  device: { role: ["Role", Config.Config_DeviceConfig_Role] },
  lora: {
    region: ["Region", Config.Config_LoRaConfig_RegionCode],
    usePreset: ["Use preset", true],
    modemPreset: ["Preset", Config.Config_LoRaConfig_ModemPreset],
    hopLimit: ["Hop limit", 0, 7],
    txPower: ["Power in dBm · 0 for firmware default", 0, 30],
  },
  position: {
    positionBroadcastSecs: ["Broadcast interval (s)", 0, 86400],
    positionBroadcastSmartEnabled: ["Smart broadcast", true],
  },
  bluetooth: {
    enabled: ["Bluetooth enabled", true],
    mode: ["Pairing mode", Config.Config_BluetoothConfig_PairingMode],
  },
  power: {
    isPowerSaving: ["Power saving", true],
    waitBluetoothSecs: ["Bluetooth idle time (s)", 0, 86400],
  },
  display: {
    screenOnSecs: ["Screen time (s)", 0, 86400],
    flipScreen: ["Flip screen", true],
    use12hClock: ["12-hour clock", true],
  },
  telemetry: {
    deviceUpdateInterval: ["Device interval (s)", 0, 86400],
    environmentUpdateInterval: ["Environment interval (s)", 0, 86400],
    environmentMeasurementEnabled: ["Environmental sensor", true],
  },
  channel: {
    name: ["Channel name", 11],
    uplinkEnabled: ["MQTT uplink", true],
    downlinkEnabled: ["MQTT downlink", true],
  },
};
const shape = (k) => configFields[k.startsWith("channel") ? "channel" : k];
hooks.reset = () => {
  configs = {};
  stage = null;
  formKeys = [];
};
hooks.config = (k, v) => {
  if (k === "channel" && v.role && v.settings) configs["channel" + v.index] = v;
  if (k === "config" || k === "moduleConfig") {
    let c = v.payloadVariant;
    if (Object.hasOwn(configFields, c.case)) configs[c.case] = c.value;
  }
  if (k === "nodeInfo" && v.num === me && v.user) configs.owner = v.user;
};
hooks.demo = () => {
  configs = {
    owner: { longName: name(me), shortName: "GSG" },
    channel0: { index: 0, settings: { name: "Primary" } },
    channel1: { index: 1, settings: { name: "Field team" } },
  };
  for (let k of [
    "device",
    "display",
    "position",
    "power",
    "bluetooth",
    "lora",
    "telemetry",
  ])
    configs[k] = create(
      k === "telemetry"
        ? ModuleConfig.ModuleConfig_TelemetryConfigSchema
        : Config[
            "Config_" +
              (k === "lora" ? "LoRa" : k[0].toUpperCase() + k.slice(1)) +
              "ConfigSchema"
          ],
    );
  Object.assign(configs.lora, { region: 1, hopLimit: 3, usePreset: true });
  configs.bluetooth.enabled = true;
};
function cleanConfig() {
  return Object.fromEntries(
    Object.entries(configs).map(([k, v]) => [
      k,
      Object.fromEntries(
        Object.keys(shape(k)).map((f) => [f, (v.settings || v)[f] ?? false]),
      ),
    ]),
  );
}
function validateConfig(k, values) {
  let result = {};
  for (let [f, [label, a, b]] of Object.entries(shape(k))) {
    let v = values[f];
    if (a === true) {
      if (typeof v !== "boolean") throw Error(label + " must be on or off");
    } else if (typeof a === "object") {
      if (!Number.isInteger(v) || !Object.hasOwn(a, v))
        throw Error("Invalid " + label);
    } else if (b != null) {
      if (!Number.isInteger(v) || v < a || v > b)
        throw Error(label + " must be " + a + " to " + b);
    } else if (
      typeof v !== "string" ||
      encoder.encode(v).length > a ||
      (!v.trim() && k === "owner")
    )
      throw Error(label + " must fit " + a + " UTF-8 bytes");
    result[f] = v;
  }
  if (
    k === "bluetooth" &&
    result.mode === 1 &&
    configs.bluetooth.mode !== 1 &&
    !configs.bluetooth.fixedPin
  )
    throw Error(
      "Configure a fixed PIN in the official client before selecting this mode.",
    );
  if (k === "bluetooth" && result.mode === 2 && configs.bluetooth.mode !== 2)
    throw Error("Choose a PIN-protected pairing mode.");
  return result;
}
function configView() {
  if (!ready() || !Object.keys(configs).length)
    return box(
      "Radio settings",
      "Connect and synchronize a radio or start the demo.",
    );
  return (
    "<p>Local radio only · " +
    esc(name(me)) +
    " · " +
    hex(me) +
    "</p>" +
    row(btn("backup", "Back up settings"), btn("restore", "Compare backup")) +
    '<p>Only supported fields are included. PINs, keys, and network credentials stay out of the backup. Restore one section at a time.</p><select id="section" aria-label="Settings section">' +
    options(Object.keys(configs).map((k) => [k, k.toUpperCase()])) +
    '</select><div id="settingsBody"></div>'
  );
}
function renderConfig(k, values = cleanConfig()[k]) {
  formKeys = Object.keys(shape(k));
  el("settingsBody").innerHTML =
    formKeys
      .map((f) => {
        let [l, a, b] = shape(k)[f],
          v = values[f],
          id = "cfg_" + f;
        if (a === true)
          return (
            '<label><input id="' +
            id +
            '" type="checkbox" ' +
            (v ? "checked" : "") +
            "> " +
            l +
            "</label>"
          );
        if (typeof a === "object")
          return (
            "<label>" +
            l +
            '<select id="' +
            id +
            '">' +
            options(
              Object.entries(a).filter(([n]) => /^\d+$/.test(n)),
              v,
            ) +
            "</select></label>"
          );
        return field(id, l, v, b == null ? "text" : "number");
      })
      .join("") + btn("review", "Review changes");
}
function compareConfig(k, input) {
  let original = cleanConfig()[k],
    data = validateConfig(k, input),
    changes = Object.keys(data).filter((f) => data[f] !== original[f]);
  if (!changes.length) {
    modal("No changes", "Values match the current snapshot.");
    return;
  }
  stage = { k, data, radio: me, link: session, original };
  let label = (f, v) =>
    typeof shape(k)[f][1] === "object" ? shape(k)[f][1][v] : v;
  modal(
    "Review " + k,
    changes
      .map(
        (f) =>
          "<p>" +
          esc(shape(k)[f][0]) +
          "<br>" +
          esc(label(f, original[f])) +
          " → " +
          esc(label(f, data[f])) +
          "</p>",
      )
      .join("") +
      "<p>Changes may reboot or disconnect the radio. Check local frequency and power rules. A channel rename may change interoperability.</p>" +
      btn(
        "applyConfig",
        mode === "demo" ? "Apply to simulation" : "Write to " + hex(me),
      ),
  );
}
function adminBytes(k, data) {
  let value = { ...configs[k], ...data },
    kind = "setConfig";
  if (k === "owner") kind = "setOwner";
  else if (k.startsWith("channel")) {
    kind = "setChannel";
    value = { ...configs[k], settings: { ...configs[k].settings, ...data } };
  } else {
    if (k === "telemetry") kind = "setModuleConfig";
    value = { payloadVariant: { case: k, value } };
  }
  return toBinary(
    Admin.AdminMessageSchema,
    create(Admin.AdminMessageSchema, { payloadVariant: { case: kind, value } }),
  );
}
Object.assign(commands, {
  backup() {
    download("settings.json", {
      format: "MeshDeck-settings/1",
      node: me,
      values: cleanConfig(),
    });
  },
  restore() {
    upload(".json", (s) => {
      let x = JSON.parse(s),
        k = val("section");
      if (x.format !== "MeshDeck-settings/1" || !x.values?.[k])
        throw Error("Choose a settings backup with this section.");
      compareConfig(k, x.values[k]);
    });
  },
  review() {
    compareConfig(
      val("section"),
      Object.fromEntries(
        formKeys.map((f) => {
          let e = el("cfg_" + f);
          return [
            f,
            e.type === "checkbox"
              ? e.checked
              : e.type === "number"
                ? e.valueAsNumber
                : e.tagName === "SELECT"
                  ? Number(e.value)
                  : e.value,
          ];
        }),
      ),
    );
  },
  async applyConfig(b) {
    if (
      !stage ||
      !ready() ||
      stage.link !== session ||
      stage.radio !== me ||
      JSON.stringify(stage.original) !== JSON.stringify(cleanConfig()[stage.k])
    )
      throw Error("Settings changed. Review again.");
    let { k, data } = stage;
    if (mode === "demo") {
      Object.assign(configs[k].settings || configs[k], data);
      if (k === "owner") Object.assign(nodes[me].user, data);
      if (k.startsWith("channel")) channels[configs[k].index] = data.name;
      dialog.close();
      header();
      renderConfig(k);
      return;
    }
    if (
      !confirm(
        "Write " +
          k +
          " to local radio " +
          hex(me) +
          " now? The radio may restart.",
      )
    )
      return;
    b.disabled = true;
    let payload = adminBytes(k, data);
    await write(session, "packet", {
      id: random(),
      to: me,
      wantAck: true,
      hopLimit: 0,
      payloadVariant: { case: "decoded", value: { portnum: 6, payload } },
    });
    stage = null;
    dialog.close();
    stop(
      "Settings submitted. Reconnect and verify the values before editing again.",
    );
  },
});
const fieldLabels = {
  journal: "Field journal",
  roster: "Team roster",
  gear: "Equipment inventory",
  status: "Custom status",
  docs: "Offline reference notes",
  report: "Field report",
};
function kitPage() {
  return (
    row(
      btn("entry", "Timestamp entry"),
      btn("template", "Insert report"),
      btn("status", "Draft status"),
      btn("rally", "Rally point"),
      btn("reference", "Import text"),
      btn("print", "Print report"),
    ) +
    box(
      "Check-in reminder",
      field("due", "Local date and time", kit.due, "datetime-local") +
        btn("schedule", "Set reminder") +
        "<p>Runs while MeshDeck is open. Background timers can pause. No message is sent automatically.</p>",
    ) +
    Object.entries(fieldLabels)
      .map(
        ([k, l]) =>
          "<label>" +
          l +
          '<textarea rows="4" data-kit="' +
          k +
          '">' +
          esc(kit[k]) +
          "</textarea></label>",
      )
      .join("") +
    '<small id="saved">Local notebook · plain text on this device</small>' +
    box(
      "Last reported positions",
      geoItems()
        .map(
          (x) =>
            "<p>" +
            esc(x.label) +
            " · " +
            x.p.map((v) => v.toFixed(5)).join(", ") +
            " · " +
            (x.time
              ? new Date(x.time * 1000).toLocaleString()
              : "Time unknown") +
            "</p>",
        )
        .join("") || "No positions",
    )
  );
}
function persistKit() {
  try {
    localStorage.setItem("md1:kit", JSON.stringify(kit));
    if (el("saved")) txt("saved", "Saved on device · " + stamp(now()));
  } catch {
    warn("Notebook could not be saved. Export your report.");
  }
}
work.addEventListener("input", (e) => {
  let k = e.target.dataset.kit;
  if (k) {
    kit[k] = e.target.value;
    persistKit();
  }
});
function appendKit(k, t) {
  kit[k] += (kit[k] ? "\n" : "") + t;
  persistKit();
  let area = $('[data-kit="' + k + '"]');
  if (area) area.value = kit[k];
}
function checkDue() {
  if (kit.due && Date.parse(kit.due) <= now()) {
    kit.due = "";
    persistKit();
    if (el("due")) el("due").value = "";
    alertUser();
    warn("Check-in due. Contact your team when ready.");
  }
}
setInterval(checkDue, 15000);
document.addEventListener("visibilitychange", checkDue);
Object.assign(commands, {
  entry() {
    appendKit("journal", new Date().toLocaleString() + " — ");
    $("[data-kit=journal]").focus();
  },
  template() {
    appendKit(
      "report",
      new Date().toLocaleString() +
        "\nLocation · \nTeam · \nSituation · \nActions taken · \nNeeds · \nNext check-in · ",
    );
  },
  status() {
    if (!ready() || !kit.status.trim())
      throw Error("Connect a radio and enter a status first.");
    if (input.value && !confirm("Replace current draft?")) return;
    change(target);
    delete replies[target];
    input.value = kit.status;
    storeDraft();
    check();
    input.focus();
  },
  schedule() {
    kit.due = val("due");
    persistKit();
    warn(
      kit.due
        ? "Check-in set for " + new Date(kit.due).toLocaleString()
        : "Reminder cleared",
    );
    checkDue();
  },
  rally() {
    page = 2;
    render(true);
    commands.mark();
    el("pinLabel").value = "Rally point";
  },
  reference() {
    upload(".txt,.md", (s) => {
      if (s.length > 250000) throw Error("Use up to 250,000 characters.");
      appendKit("docs", s);
    });
  },
  print() {
    let area = document.createElement("section");
    area.id = "paper";
    area.innerHTML =
      "<h1>MeshDeck · Field report</h1><p>" +
      new Date().toLocaleString() +
      "</p>" +
      Object.entries(fieldLabels)
        .map(([k, l]) => "<h3>" + l + "</h3><pre>" + esc(kit[k]) + "</pre>")
        .join("") +
      $(".box:last-child")?.outerHTML;
    document.body.append(area);
    window.print();
    area.remove();
  },
  tool(b) {
    tool = b.dataset.tool;
    hooks.tools();
  },
  theme(b) {
    pref("theme", b.dataset.theme);
    applyTheme();
  },
});
function applyTheme() {
  document.body.dataset.theme = pref("theme") || "Default";
}
applyTheme();
toolPages = {
  "Radio settings": configView,
  "Field notebook": kitPage,
  Display: () =>
    box(
      "Display mode",
      row(
        ...["Default", "Night", "Sunlight", "Conserve"].map((x) =>
          btn("theme", x, 'data-theme="' + x + '"'),
        ),
      ) +
        "<p>Night uses red light. Conserve hides the landscape and pauses decorative motion.</p>",
    ),
};
hooks.tools = () => {
  if (hub.active) stopSensors("Sensor Hub closed");
  work.innerHTML =
    tool === "Home"
      ? '<h3>Field tools</h3><div class="toolgrid">' +
        Object.keys(toolPages)
          .map((k) => btn("tool", k, 'data-tool="' + k + '"'))
          .join("") +
        "</div>"
      : row(
          btn("tool", "‹ All tools", 'data-tool="Home"'),
          "<h3>" + esc(tool) + "</h3>",
        ) + toolPages[tool]();
  if (el("section")) {
    el("section").onchange = () => renderConfig(val("section"));
    renderConfig(val("section"));
  }
  hooks.afterTools?.();
  if (tool === "Sensor Hub") initHub();
};
