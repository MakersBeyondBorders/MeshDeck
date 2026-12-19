/*
  Green Shoe Garage | MeshDeck Node 1.0.0-rc.1
  Arduino Nano 33 BLE Sense Rev2. No external wiring.
  BLE read + notify and USB serial, no commands or automatic LoRa traffic.
*/
#include <ArduinoBLE.h>
#include <Arduino_BMI270_BMM150.h>
#include <Arduino_APDS9960.h>
#include "Frame.h"

const char NodeName[]="GSG-Node-01"; // change suffix for another board
const char ServiceId[]="e4328400-7df2-47cb-91eb-65deaa266311";
const char StreamId[] ="e4328401-7df2-47cb-91eb-65deaa266311";
BLEService sensorService(ServiceId);
BLECharacteristic streamData(StreamId, BLERead | BLENotify, md::kBytes, true);

md::Sample sampleData;
uint32_t lastAcc=0,lastGyro=0,lastClear=0,lastRead=0,lastFrame=0,lastRetry=0;
uint16_t sequenceNumber=0;
bool imuOK=false,lightOK=false,bleOK=false;

void initMissingSensors() {
  // The pinned library initializes both BMI270 axes groups in this mode.
  if(!imuOK) imuOK=IMU.begin(BOSCH_ACCELEROMETER_ONLY);
  if(!lightOK) lightOK=APDS.begin();
}

void setup() {
  pinMode(LED_BUILTIN,OUTPUT);
  digitalWrite(LED_BUILTIN,LOW);
  Serial.begin(115200); // self-powered operation must not wait for a serial host
  initMissingSensors();
  bleOK=BLE.begin();
  if(bleOK) {
    BLE.setLocalName(NodeName);
    BLE.setAdvertisedService(sensorService);
    sensorService.addCharacteristic(streamData);
    BLE.addService(sensorService);
    uint8_t frame[md::kBytes];
    md::encode(frame,sequenceNumber,sampleData);
    streamData.writeValue(frame,sizeof(frame));
    bleOK=BLE.advertise();
  }
  lastRetry=millis();
}

void readSensors(uint32_t t) {
  float x,y,z;
  if(imuOK && IMU.accelerationAvailable() && IMU.readAcceleration(x,y,z)) {
    sampleData.g[0]=x; sampleData.g[1]=y; sampleData.g[2]=z;
    sampleData.valid |= md::Accel; lastAcc=t;
  }
  if(imuOK && IMU.gyroscopeAvailable() && IMU.readGyroscope(x,y,z)) {
    sampleData.dps[0]=x; sampleData.dps[1]=y; sampleData.dps[2]=z;
    sampleData.valid |= md::Gyro; lastGyro=t;
  }
  int r,g,b,c;
  if(lightOK && APDS.colorAvailable() && APDS.readColor(r,g,b,c) && c>=0) {
    sampleData.clear=uint16_t(c);
    sampleData.valid |= md::Clear; lastClear=t;
  }
  if(!md::fresh(t,lastAcc,200)) sampleData.valid &= ~md::Accel;
  if(!md::fresh(t,lastGyro,200)) sampleData.valid &= ~md::Gyro;
  if(!md::fresh(t,lastClear,500)) sampleData.valid &= ~md::Clear;
}

void sendFrame(uint32_t t) {
  uint8_t frame[md::kBytes];
  md::encode(frame,++sequenceNumber,sampleData);
  if(bleOK) streamData.writeValue(frame,sizeof(frame));
  if(Serial) {
    char line[45];
    md::serialLine(line,frame);
    Serial.write((const uint8_t*)line,44);
  }
  bool fault=!bleOK || frame[3]!=7;
  digitalWrite(LED_BUILTIN,fault ? ((t/200)%2) : ((bleOK && streamData.subscribed()) || t%2000<100));
}

void loop() {
  if(bleOK) BLE.poll();
  uint32_t t=millis();
  if((!imuOK || !lightOK) && uint32_t(t-lastRetry)>=10000) {
    lastRetry=t; initMissingSensors(); t=millis();
  }
  if(uint32_t(t-lastRead)>=10) { lastRead=t; readSensors(t); }
  if(uint32_t(t-lastFrame)>=40) { lastFrame=t; sendFrame(t); }
}
