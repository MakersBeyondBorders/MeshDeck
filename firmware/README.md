# MeshDeck Node

**Green Shoe Garage · Arduino companion 1.0.0-rc.1 · MeshDeck 2.5.0-rc.1**

Use an **Arduino Nano 33 BLE Sense Rev2** to measure acceleration, angular velocity and ambient light. The Nano sends readings to MeshDeck over Bluetooth Low Energy or USB. MeshDeck can forward a report to a MeshPocket or another connected Meshtastic radio.

**Bench status** — The sketch compiled and linked. The software tests used generated readings. Physical Bluetooth, optical response and over-the-air delivery still need a bench test.

## 1 · What to connect

Use the Sense **Rev2** with its onboard BMI270 and APDS9960. The original Sense, the plain Nano 33 BLE and the UNO R4 use different hardware. They are outside the scope of this sketch.

| Part | Connection |
| --- | --- |
| Nano 33 BLE Sense Rev2 | Micro-USB data cable to your computer for upload |
| BMI270 motion sensor | Already connected on the internal I²C bus |
| APDS9960 color and light sensor | Already connected. Keep the sensor window clear. |
| Phone or laptop | Bluetooth to the Nano or USB data cable on a supported laptop |
| MeshPocket, optional | Separate Bluetooth connection from the same browser, or use another compatible radio via USB or HTTP |

No breadboard, jumpers or connection between the two boards is needed. After upload, power the Nano from a USB supply or power bank. Do not apply 5 V to its 3.3 V GPIO.

## 2 · Install and upload

1. Extract the firmware ZIP. Open **MeshDeckNode/MeshDeckNode.ino** in Arduino IDE 2. Leave Frame.h in the same folder.
2. In Boards Manager install **Arduino Mbed OS Nano Boards 4.6.0**. Select **Arduino Nano 33 BLE**. This board menu entry covers the Sense Rev2.
3. In Library Manager install ArduinoBLE 2.1.1, Arduino_BMI270_BMM150 1.2.4 and Arduino_APDS9960 1.0.4. Accept dependencies, including Arduino_SpiNINA 0.0.2.
4. Select the Nano's USB port. Choose Verify, then Upload. Wait for the IDE to report success.
5. To identify multiple boards, change the NodeName string in the sketch and upload again. Keep it short, for example GSG-Node-02. This client handles one sensor node at a time.

### Command-line alternative

Run these commands from the extracted firmware directory. Replace PORT with the Nano's actual serial port. Confirm the identified device before uploading.

```sh
arduino-cli core update-index
arduino-cli core install arduino:mbed_nano@4.6.0
arduino-cli lib update-index
arduino-cli lib install Arduino_SpiNINA@0.0.2 ArduinoBLE@2.1.1
arduino-cli lib install Arduino_BMI270_BMM150@1.2.4 Arduino_APDS9960@1.0.4
arduino-cli board list
arduino-cli compile --fqbn arduino:mbed_nano:nano33ble --output-dir build MeshDeckNode
arduino-cli upload --fqbn arduino:mbed_nano:nano33ble --port PORT --input-dir build MeshDeckNode
```

The included binary is the Nano application image without a bootloader. Use the Arduino board package's upload recipe. Do not write it at flash address zero or erase the bootloader. The normal source upload above is the preferred route.

## 3 · Connect in MeshDeck

1. Open the HTTPS client directly in Bluefy on iPhone or Chrome on Android. Reload online if the footer still shows v2.3. For local measurement you can skip the radio entirely.
2. If you want to forward reports, connect your **MeshPocket first** using Connect radio. Let its node ID and channels synchronize. Close competing Bluetooth clients.
3. Open **Tools → Sensor Hub**. Stop any active phone acquisition or simulator. Choose **Connect Arduino** and select **GSG-Node-01**. Allow Bluetooth if prompted.
4. Look for LIVE, an increasing frame count and numeric readings. The app never starts transmitting automatically when you connect.
5. Desktop alternative — Close Serial Monitor and other programs holding the Nano port. Choose **USB serial inside the Arduino sensor node card** in Chrome or another Web Serial browser. Select the Nano. The USB serial control on the radio connections page expects a Meshtastic radio instead.

While connected, the Nano replaces the phone as the sensor source. Stop all, Disconnect node, navigating away from Sensor Hub, hiding the page or losing a connection ends acquisition and clears automatic reporting. Disconnect node leaves the radio session open. A stalled stream is stopped after about two seconds in the foreground. Bluetooth and USB data are unencrypted at the application layer. The node accepts no control commands. Use it in a trusted environment.

## 4 · Check and interpret readings

| Check | Expected result |
| --- | --- |
| Board resting flat | Acceleration magnitude near 9.81 m/s² before zeroing. Gravity is included. |
| Tilt the board slowly | Gravity shifts between axes. |
| Turn it, then stop | Gyroscope values change and settle near zero °/s. |
| Cover and uncover the sensor | Clear-channel counts drop and rise. |
| Record CSV, move the node, end recording | Export CSV includes Arduino BLE or Arduino USB as the source. |

Light is **relative brightness**, calculated as 100 × clear counts / reference and capped at 100%. The default 4096-count reference is a display scale. It does not calibrate illuminance. To define a working reference, observe the raw clear count under your preferred bright condition, disconnect the node, enter that positive count under Setup & light reference, then reconnect. If counts plateau, reduce the illumination. Relative brightness cannot be sent as standard lux.

The node checks sensors about every 10 ms and emits one 20-byte frame every 40 ms. The app logs at most one sample per frame, capped at 25 Hz. Lower local targets decimate arriving frames. Clock jitter and Bluetooth scheduling affect actual timing. Missed frames refer to sequence gaps before decimation. The 10-second peak and moving average use samples processed by the client. This is a field instrument for experiments, not a calibrated impact recorder.

## 5 · Forward a report

Choose a configured channel. Select **Text** for ordinary Meshtastic clients or **MeshDeck binary** for another MeshDeck station. Inspect the preview, choose Review & send once and confirm the destination. The second client displays binary reports under Sensor Hub → Received telemetry. Their sender is the forwarding radio. The binary fields use the existing MeshDeck port 320 format.

Periodic reports and threshold alerts require separate confirmation. Automatic reports use a minimum one-minute gap. A sensor validity change disarms them. Start with one manual packet and check the receiving station. A successful Bluetooth write alone cannot prove radio delivery.

The Nano has no LoRa transmitter. For the Bluetooth-only setup, the browser must maintain both links at the same time. If adding the Nano drops the MeshPocket in Bluefy, use a laptop with the Nano on USB and the radio on Bluetooth, or a compatible network radio and the Nano on Bluetooth.

## 6 · Troubleshoot

| Symptom | Check |
| --- | --- |
| Brief LED flash about every two seconds | Normal idle behavior, also used during USB-only operation |
| Steady LED | A Bluetooth client subscribed to notifications |
| Rapid blink | BLE initialization or at least one sensor stream is unavailable. Check the node status and restart the board. |
| No Nano in the picker | Confirm board revision and firmware, disconnect other centrals and check browser permissions. Select the Arduino button, not Connect radio. |
| USB opens without valid data | Confirm the selected port. At 115200 baud Serial Monitor should show MD followed by a colon and 40 hex characters. Close it before reconnecting. |
| Upload fails | Check the data cable. Double-tap reset to enter the bootloader, reselect its port and upload again. |
| No firmware sensor values | Initialization failures retry every 10 seconds. Stale axes disappear after 200 ms and stale light after 500 ms. Reset if the bus or BLE controller remains unresponsive. |

## 7 · Local protocol

BLE service `e4328400-7df2-47cb-91eb-65deaa266311` offers one read and notify characteristic `e4328401-7df2-47cb-91eb-65deaa266311`. USB carries the same frame as uppercase hex with an MD: prefix and LF terminator. Integers are little endian.

| Offset | Field |
| --- | --- |
| 0–2 | ASCII GS, then version byte 1 |
| 3 | Valid fields. Bit 0 acceleration, bit 1 gyroscope, bit 2 clear light |
| 4–5 | Sequence counter, unsigned, rolls over at 65536 |
| 6–11 | Signed X, Y, Z in thousandths of g |
| 12–17 | Signed X, Y, Z in tenths of a degree per second |
| 18–19 | Unsigned clear-channel count |

Example generated by the C++ test, with all fields valid and clear count 2048.

```text
MD:47530107FEFF06FFF401E8037D00E7FF01000008
```

## References

- [Arduino Nano 33 BLE Sense Rev2](https://docs.arduino.cc/hardware/nano-33-ble-sense-rev2/) and [schematic](https://docs.arduino.cc/resources/schematics/ABX00069-schematics.pdf)
- [ArduinoBLE](https://github.com/arduino-libraries/ArduinoBLE), [BMI270 driver](https://github.com/arduino-libraries/Arduino_BMI270_BMM150) and [APDS9960 driver](https://github.com/arduino-libraries/Arduino_APDS9960)
- [Arduino CLI](https://docs.arduino.cc/arduino-cli/) and [Arduino Mbed core](https://github.com/arduino/ArduinoCore-mbed)
