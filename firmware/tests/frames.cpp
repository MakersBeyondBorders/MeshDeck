#include "../MeshDeckNode/Frame.h"
#include <cassert>
#include <cstdio>
#include <cstring>

int main() {
  md::Sample s;
  uint8_t b[md::kBytes];
  char line[45];
  static_assert(md::kBytes==20,"BLE payload");
  assert(md::fresh(20,0xfffffff0u,36));
  assert(!md::fresh(20,0xfffffff0u,35));
  assert(md::fixed(1e6f)==32767 && md::fixed(-1e6f)==-32768);
  s.valid=7; s.g[0]=-0.25f; s.g[1]=0.50f; s.g[2]=1.0f;
  s.dps[0]=12.5f; s.dps[1]=-2.5f; s.dps[2]=0.1f;
  s.clear=2048;
  for(unsigned i=0;i<5;i++){
    if(i==2)s.clear=1024;
    if(i==3)s.g[1]=NAN;
    if(i==4)s.valid=0;
    md::encode(b,uint16_t(65534u+i+(i>1)),s);
    assert(b[3]==(i==4?0:i==3?6:7));
    md::serialLine(line,b);
    assert(strlen(line)==44);
    if(!i)assert(!strcmp(line,"MD:47530107FEFF06FFF401E8037D00E7FF01000008\n"));
    fputs(line,stdout);
  }
}
