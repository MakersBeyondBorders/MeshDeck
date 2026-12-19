# Build inputs

Arduino CLI 1.6.1, Arduino Mbed OS Nano Boards 4.6.0 and the arm-none-eabi-gcc 7-2017q4 tool package produced the target binary. See MeshDeckNode/sketch.yaml and evidence/versions.txt. Board and library managers install the dependencies. No third-party source is copied into the sketch.

| Software | Version | License and role |
| --- | --- | --- |
| [ArduinoCore-mbed](https://github.com/arduino/ArduinoCore-mbed) | 4.6.0 | Arduino core LGPL-2.1-or-later and Mbed OS components under their respective licenses |
| [ArduinoBLE](https://github.com/arduino-libraries/ArduinoBLE) | 2.1.1 | LGPL-2.1, peripheral and GATT server |
| [Arduino_SpiNINA](https://github.com/arduino-libraries/Arduino_SpiNINA) | 0.0.2 | MPL-2.0, ArduinoBLE manager dependency |
| [Arduino_BMI270_BMM150](https://github.com/arduino-libraries/Arduino_BMI270_BMM150) | 1.2.4 | LGPL-2.1 with Bosch vendor code, accelerometer and gyroscope |
| [Arduino_APDS9960](https://github.com/arduino-libraries/Arduino_APDS9960) | 1.0.4 | LGPL-2.1, clear light channel |

The pinned BMI driver configures both motion channels in its BOSCH_ACCELEROMETER_ONLY path. That path skips the separate BMM150 magnetometer. The APDS driver uses the four-output readColor call. The pin names and MCU mapping come from variants/ARDUINO_NANO33BLE in the pinned core. The release tested the official package and library index archives after checking their recorded hashes. Install with the README commands to rebuild or relink. The original firmware and frame test use the accompanying GPLv3 license.
