# Validation record

## Target build

Linux x86-64 with Arduino CLI 1.6.1, Arduino Mbed OS Nano Boards 4.6.0 and libraries in evidence/versions.txt. Arduino's official archives were downloaded into the CLI cache with their index checksums verified. Run the README installation commands on another machine. From this firmware directory the equivalent build and verification commands are

```sh
arduino-cli compile --fqbn arduino:mbed_nano:nano33ble --jobs 5 --output-dir build MeshDeckNode
sha256sum -c evidence/SHA256SUMS
```

Compilation and linking passed. The compiler reported 356,192 bytes of program storage (36%) and 71,800 bytes of global RAM (27%). See evidence/build.txt. The checksum covers the shipped application binary in binaries/. Rebuilds can differ with tools, paths and timestamps.

## Host tests

```sh
g++ -std=c++11 -Wall -Wextra -Werror tests/frames.cpp -o frame-test
./frame-test > frames-local.txt
diff -u evidence/frames.txt frames-local.txt
```

The host test exercises the same Frame.h as the sketch. Assertions check field order, signed little-endian encoding, saturated conversion, NaN exclusion, missing data, serial line length and millis rollover. The frames include sequence rollover and a missing packet.

The full MeshDeck source package includes arduino-test.mjs. Run npm ci, npm run build and npm test from source/. Simulated BLE and Web Serial transports consume the C++ fixture, including a split serial line. A mock radio forwards the result to a second client using real Meshtastic protobuf encoding. The test checks unit conversion, invalid and duplicate rejection, gaps, stale timeouts, independent disconnect, opt-in transmission and disarming. This is software integration testing, not a board or RF simulation.

## Physical validation still required

- Upload to a Nano 33 BLE Sense Rev2. Check USB output at 115200 and verify that battery-powered startup works without a terminal.
- Compare the resting magnitude to approximately 9.81 m/s². Rotate each axis and test light response with the sensor covered and exposed.
- Connect in Bluefy and verify a changing frame count. Walk out of range and verify the Arduino disconnects without sending another report.
- Connect the MeshPocket first and then the Nano. Check whether both BLE sessions remain active. Try the USB fallback on a desktop.
- On a private test channel, confirm one text message and one binary report with a second physical radio. Test foreground resume and notification loss separately.

No physical board or radio was attached. Native iOS and Android sources were synchronized, but no native binary was built or tested.
