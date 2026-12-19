#pragma once
#include <stdint.h>
#include <math.h>

// Green Shoe Garage • MeshDeck Node • wire version 1
// Always write bytes explicitly. No compiler padding or host endian dependence.
namespace md {
constexpr uint8_t kBytes=20;
constexpr uint8_t Accel=1, Gyro=2, Clear=4;
struct Sample {
  uint8_t valid=0;
  float g[3]={};
  float dps[3]={};
  uint16_t clear=0;
};
inline bool fresh(uint32_t now, uint32_t stamp, uint32_t limit) {
  return uint32_t(now-stamp) <= limit;
}
inline void put16(uint8_t* p,uint16_t x) {
  p[0]=uint8_t(x); p[1]=uint8_t(x>>8);
}
inline bool valid3(const float* v) {
  return isfinite(v[0]) && isfinite(v[1]) && isfinite(v[2]);
}
inline int16_t fixed(float x) {
  if(x>=32767.0f) return 32767;
  if(x<=-32768.0f) return -32768;
  return int16_t(lroundf(x));
}
inline void encode(uint8_t* out,uint16_t seq,const Sample& s) {
  uint8_t mask=s.valid & 7;
  if(!valid3(s.g)) mask &= ~Accel;
  if(!valid3(s.dps)) mask &= ~Gyro;
  out[0]='G'; out[1]='S'; out[2]=1; out[3]=mask;
  put16(out+4,seq);
  for(unsigned i=0;i<3;i++){
    put16(out+6+2*i,(mask&Accel)?fixed(s.g[i]*1000.0f):0);
    put16(out+12+2*i,(mask&Gyro)?fixed(s.dps[i]*10.0f):0);
  }
  put16(out+18,(mask&Clear)?s.clear:0);
}
inline void serialLine(char* line,const uint8_t* b) {
  const char* hex="0123456789ABCDEF";
  line[0]='M';line[1]='D';line[2]=':';
  for(uint8_t i=0;i<kBytes;i++) {
    line[3+2*i]=hex[b[i]>>4]; line[4+2*i]=hex[b[i]&15];
  }
  line[43]='\n'; line[44]=0;
}
}
