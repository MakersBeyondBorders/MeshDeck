# MeshDeck v2.5.0-rc.1 • Green Shoe Garage

An independent, browser-based Meshtastic text client. Hardware validation is pending.

## Installation

Upload the entire meshdeck folder from the release ZIP to your HTTPS web root. In the source tree this folder is called dist. Serve index.html by default and serve JS as JavaScript. No build or backend is required. Open the URL directly in Bluefy on iPhone or Chrome on Android. Avoid embedding it in an iframe. Use Settings to check whether the offline interface was cached. Test offline access before leaving coverage. Browser storage and Bluetooth background operation depend on your browser. Keep the app foregrounded.

## Radio check

1. Use an already configured Meshtastic radio. Verify its region and channels with the official client. Disconnect that client. Enable Bluetooth on the phone and radio.
2. Tap Connect radio, select the MeshPocket and enter its PIN if requested. Wait for Bluetooth connected and verify your node ID. For an interrupted sync, close competing clients and retry.
3. Pick a channel shared by a second test radio. Send a short test message, confirm reception there and reply. Check that the reply appears once. Check Nodes for the peer, select DM and test both ways. DMs use channel index 0. A DM label alone does not guarantee confidentiality.
4. Sent to radio means the Bluetooth write finished. Mesh ACK does not verify recipient delivery. Recipient ACK means a matching success response from the addressed node, not proof a person read the message.
5. Verify disconnect, reconnect, offline reload and screen-lock behavior with your phone and firmware. Do not rely on this experimental client for emergency communication.

## Data and scope

Demo radio traffic is simulated. Saved field notes and waypoints remain on this browser across all modes. Live messages are held in memory by default. Reconnecting starts a new session. Optional plain-text browser history stores 100, 500 (default), or 1000 messages per radio. Export makes a JSON transcript, not a settings backup. No channel secrets are included. Activity lists up to 300 session events. Signal measurements describe received packets and may reflect a relay. See the connection matrix and advanced tools below.

## Development

From the source directory use Node 24, npm ci, npm run build and npm test. Bump the cache version in dist/sw.js when changing files. The editable HTML, CSS and worker are in dist. Regenerate the illustration with python terrain.py. The test harness uses simulated GATT characteristics and real Meshtastic protobuf serialization. It cannot verify Bluefy permissions, BLE packet sizes or RF performance.

The bundle also includes Leaflet, MQTT.js, Capacitor and the community BLE plugin. It includes Meshtastic protobufs (GPLv3), Buf protobuf (Apache-2.0 and BSD-3-Clause), Lucide icons and locally hosted Barlow Condensed and IBM Plex Mono fonts. See licenses. The combined software is provided under GPLv3. Keep corresponding source available to recipients when distributing. No official Meshtastic affiliation.

## Batch 1 · v1.2.0-rc.1

If the footer still says v1.0 after upgrading, reload once online after the updated service worker installs. The release keeps the original transcript storage keys. No data is transferred between domains or browsers.

- Use the conversation list to pin channels and existing DMs. Tap a message for copy, share if supported, reply or reaction. Replies and reactions require a packet ID and compatible receiving software. Reactions require pressing Send.
- Use the search icon to find text and senders across loaded conversations. Use the bolt to edit quick messages.
- Tap a node for nickname, notes and favorites. These stay in this browser per radio. Demo edits disappear on exit. Signal plots show the latest 100 samples per node this session. Distance and true bearing use reported coordinates of the connected node and peer. They may be old or imprecise. Reported hardware appears when known. Local firmware is under Settings and Connection diagnostics.
- The node JSON includes locations and IDs. It excludes notes, keys and raw packets. Treat all exports as private. Clearing message history deletes saved messages and drafts, leaving node profiles intact.
- Settings offers opt-in sound, vibration, draft storage and one retry after connection loss. Browser support varies. History and drafts are off by default and may be lost on reconnect unless enabled. The app never resends a message on reconnect.
- Validation used a browser-width preview, a 351-peer simulated database, simulated service worker cache and simulated BLE. Physical Bluefy and Android Chrome checks, actual offline reload, background recovery and over-air interoperability remain open. Additional hardware testing should include a second Heltec model.

## MeshDeck 2.0.0-rc.1 · December 19, 2026

Use the five tabs for Messages, Nodes, Map, Monitor and Tools. After upgrading reload online and look for v2.5.0-rc.1 in the footer. Keep the v1.2 package to roll back. Save a local data backup and transcripts before replacing the folder. To downgrade, put the prior files back, reload twice online and verify the footer. Do not clear site storage without a backup.

### Batch 2 · Survey and monitor

Start with Try demo. Tap Map and Fit all. The blank grid is intentional until you choose a basemap. Tap a point to create a waypoint, or use Pin center and enter coordinates. Phone GPS reads a single fix without transmitting it. Bearing reports true bearings from the GPS fix or local node. A marker count indicates a cluster. Zoom or choose a row below to inspect an area. Use Measure to tap two positions. Export GPX, GeoJSON or KML before disconnecting to keep trails. Waypoints persist separately.

Online maps request OpenStreetMap tiles over the Internet. For offline maps use an authorized HTTPS XYZ template with CORS access and attribution. MeshDeck caches the visible tile rectangle, one zoom level at a time, up to 64 tiles per download. Repeat for other zooms. Check the Offline view before leaving coverage. Missing tiles show the grid. Do not download public OSM tiles in bulk.

Monitor shows available metrics and up to 2,000 decoded session records. Packet detail retains hex for supported app payloads, including text, and omits sensitive administration frames from raw capture. The session export may contain readable messages and locations. Handle it as private information. Replay opens a local JSON snapshot. The slider steps through the frames at fixed intervals. The live radio can continue receiving. Return to live to leave the snapshot. Only successful routing responses count as text ACKs. Errors are explicit failures and remaining sends are unconfirmed.

Routes can request a traceroute or telemetry response. Use sparingly on shared channels. A response time includes forwarding and processing. Unknown paths are omitted. Animation illustrates observed relationships and does not locate a packet in flight.

### Batch 3 · Radio and field work

Tools → Radio settings reads only fields made available during sync. Choose a section, save a backup, change one field and review the diff. Confirm only when ready to restart the radio. After a write reconnect to verify actual values. Firmware controls final acceptance. A sent write is not confirmation. Never change your only access method without another way back in.

Channel editing covers existing names and MQTT flags. Set keys and PINs in the official client. Compare backup stages supported fields for the selected section only. A backup is not a complete device image. Match the region and frequency plan to your location and hardware. The app performs basic input checks, not regulatory validation.

Field notebook stores journal entries, roster, inventory, reports, status and imported text locally. Check-in reminders require an open page. Draft status never sends automatically. Print uses the browser print dialog. Use Display for night, sunlight or reduced-motion conservation settings. Conserve does not control radio power.

### Batch 4 · Connections and engineering

| Path | How to use it | Evidence |
| --- | --- | --- |
| Bluetooth | Connect radio directly in Bluefy on iPhone or Chrome on Android | Simulated GATT |
| USB serial | Connections → USB serial on Web Serial browsers at 115200 baud | Simulated framing, split reads and writes |
| Radio HTTP API | Enter a trusted base URL serving GET /api/v1/fromradio and PUT /api/v1/toradio | Simulated request and response |
| Local gateway | Same API through a trusted local proxy with matching TLS and CORS | No live gateway test |
| MQTT | WSS endpoint and JSON topic filter, separate read-only feed | No live broker test |
| Native iOS and Android | Capacitor and native BLE, source only | Projects generated and synchronized |
| Demo and session files | Try demo or Monitor → Replay | Automated interaction tests |

Disconnect before switching radios. A network radio may need a trusted HTTPS proxy. Do not expose radio administration to the public Internet. The MQTT feed never forwards messages to the radio. Stop feed separately when finished. Credentials remain in memory for the MQTT connection. Browser support and local permissions vary.

RF calculators compare five illustrative LoRa configurations. Use the PHY frame size including protocol overhead. The range log saves the most recent received RF sample plus position data available when logged. Session CSV and range CSV are separate. RSSI and SNR are measurements of a received hop. They cannot establish end-to-end signal strength.

### Batch 5 · Dashboard, recovery and native projects

Monitor → Dashboard supports tile selection, wide-screen columns, fullscreen or focus mode, telemetry history, relative location plots and network relationships. Blue-to-orange values describe sampled data. They do not interpolate coverage. Availability bars count observed traffic by interval. Battery level and voltage are separate series.

Compare session loads a second session JSON. Gateways reads two trusted, CORS-enabled snapshot URLs in parallel. Each must return MeshDeck/1 JSON using the session export structure. The first snapshot becomes the recorded selection. This feature does not open two simultaneous BLE connections.

Tools → Backup & recovery exports browser records, including notes and messages, as plain JSON. It omits downloaded tile images, active sessions and radio configuration. Save those separately. Restoring requires a disconnected radio and confirmation. It overwrites matching records and reloads. Existing v1.2 browser keys remain readable on the same origin.

For native development run npm ci, npm run build and npx cap sync in source. Use npx cap open ios on macOS with Xcode and CocoaPods, or npx cap open android with Android Studio and the Android SDK. Configure signing for your team. Apple Bluetooth central background mode is declared. WebView execution, background delivery, native file export and GPS permissions require device validation. No signed application, background service guarantee or app-store submission is included.

### Release checks

Run npm test after building. The suite covers simulated BLE, 351 peers, message actions, drafts, mobile workflows in a DOM harness, settings review, mock HTTP and serial radios, dashboard behavior, cache logic and an axe-core scan of eight screens. The automated accessibility scan excludes visual contrast. It does not certify compliance. Check screen readers, outdoor contrast, touch sizing, GPS accuracy, map provider permissions, native background behavior, RF measurements and reconnect behavior on hardware before operational use.

The source includes the client modules, build script, static assets, tests, lockfile, native platform sources and notices. The web directory runs without Node. Native generated public assets are rebuilt by cap sync. The source uses GPLv3 with component licenses in licenses/.

## Sensor Hub · v2.3.0-rc.1

### First use with an iPhone and MeshPocket

1. Open the HTTPS client directly in Bluefy. Reload once online after an update and check for v2.5.0-rc.1 in the footer. Connect the radio first if you intend to transmit.
2. Choose Tools → Sensor Hub. Select Acceleration and Gyroscope, then Start phone. Accept the motion prompt. API detection alone does not establish sensor access. Look for Receiving and move the phone gently. If the browser withholds data, try one source at a time. Simulate and Test loopback work without hardware and do not transmit.
3. Keep the device stationary when using Zero axes. It subtracts a fixed six-axis offset. This does not compensate for gravity after reorientation. Reset zero to clear offsets. Stop all before changing the sample target, sources or filter.
4. To capture locally, choose Record CSV, then End recording and Export CSV. The log holds up to 60,000 rows in memory across runs. Export before reloading. A sampling target is a timer rate. A row may repeat the most recent browser reading. The dashboard peak and statistics cover up to ten seconds. The CSV peak column is instantaneous vector magnitude per row.
5. Choose a channel and inspect the payload. Use Text and Review & send once for an ordinary Meshtastic receiver. For another MeshDeck client use binary and inspect Received telemetry on the receiving phone. No sampling permission is required to receive.
6. Automatic mode requires separate confirmation. A timer sends the first report after the selected interval. Thresholds act on upward crossings of the current filtered reading, not the ten-second summary. Roll uses absolute values. The minimum automatic gap is one minute. A threshold crossing during cooldown is discarded. Use Disarm reports to keep sampling or Stop all to release sensors. Changing tools, hiding the page or losing the radio stops collection and disarms. No background transmission or retries are intended. A write already submitted cannot be recalled.

### Measurement and privacy limits

- Acceleration is in m/s². G+ marks gravity-inclusive fallback. Gyroscope X/Y/Z map to browser beta/gamma/alpha rates in degrees per second. The horizon is an orientation indicator, not a navigation instrument.
- Camera brightness is a relative percentage computed from downsampled image luminance, affected by framing and automatic exposure. Microphone readings are digital RMS in dBFS. No images or audio are recorded. Hardware lux is optional and generally unavailable in iPhone browsers. Standard lux telemetry is blocked unless a fresh AmbientLightSensor reading exists.
- Use GPS only if you intend to share coordinates. Camera, microphone and GPS are off initially. All selected fresh readings can enter a text or binary report. Standard lux sends only lux. Any listener with channel access may receive, relay or log broadcasts. Sending to a radio is not an acknowledgment of delivery.
- Local and received exports can disclose location. Session exports can contain raw binary sensor payloads. Simulation does not exercise real BLE, iOS permissions or RF propagation.

### MeshDeck binary wire format

The experimental channel application uses port 320. Other private apps can use the same port. The payload starts with bytes 4D 44 01 followed by one flags byte. Bit 0 marks gravity-inclusive acceleration and bit 1 marks a zeroed baseline. Offset 4 is a uint32 Unix timestamp in seconds. Offset 8 is a uint32 presence mask. At offset 12 each set bit contributes one float32. All multibyte fields are little endian. In ascending bit order the fields are ax, ay, az, peak, gx, gy, gz, pitch, roll, heading, light, lux, sound, lat, lon, alt, speed and accuracy. Angles and coordinates use degrees, distance uses meters and speed uses m/s. Peak is the rolling acceleration magnitude maximum. Text uses the same labels with MD1 prefix. Port 67 uses the standard Meshtastic environment metrics lux field.

### Validation

The sensor test uses two independent simulated GATT clients and real Meshtastic Protobuf serialization. It checks denied access, camera luminance math and cleanup, manual cancellation, CSV buffering, text, private packets, malformed packets, lux exclusion, standard lux, timer and threshold reports, cooldown and shutdown. Physical iPhone, radio and native builds remain unverified. Native projects include permission descriptions. They use the WebView sensor APIs and the native BLE adapter.

## Arduino sensor node · v2.5.0-rc.1

The companion firmware in firmware/MeshDeckNode is for the Nano 33 BLE Sense Rev2. Open dist/arduino-guide.html for installation, calibration, protocol and field-test instructions. You can also open the guide from Sensor Hub under Setup & light reference.

For local use, open Tools → Sensor Hub and choose Connect Arduino or the sensor card's USB serial control. For LoRa relay, connect your radio first, then attach the Arduino. Sensor traffic stays local until you review and confirm a report. No project setting bypasses the normal send confirmation. The app translates GS1 frames into the same text and binary report formats used for phone readings. The source appears in the local CSV. The relay radio remains the mesh sender.

Use npm ci, npm run build and npm test from the source directory. Arduino integration tests replay the firmware/evidence/frames.txt fixture generated by the C++ encoder. See firmware/VALIDATION.md to regenerate it. The offline asset list includes the guide. Keep all static files together on your server.
