import random,math
random.seed(4)
f=open('dist/ridge.svg','w')
def out(s):print(s,file=f)
out('''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 260"><defs><radialGradient id="glow"><stop stop-color="#9dc964" stop-opacity=".48"/><stop offset="1" stop-color="#264737" stop-opacity="0"/></radialGradient><pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M0 32V0H32" fill="none" stroke="#c6ff81" opacity=".13"/></pattern></defs><ellipse fill="url(#glow)" cx="716" cy="158" rx="360" ry="240"/><path fill="url(#grid)" d="M0 0H960V260H0z"/>''')
for r in [28,51,78,110,147,190,240]:
 out(f'<circle cx="716" cy="65" r="{r}" opacity=".34" fill="none" stroke="#ceff92" stroke-dasharray="3 4"/>')
for i,c in enumerate(['#698952','#415f40','#284936','#122e26','#091f1b']):
 y=165+i*24
 pts=[]
 for x in range(0,964,3):
  h=y+23*math.sin(x/65+i*2)+7*math.sin(x/19+i)+random.random()*6
  if i==2:h=150+abs(x-716)*.39+5*math.sin(x/17)+random.random()*4
  pts.append(f'{x},{round(h)}')
  if i>=2 and random.random()<.67:
   a=random.randint(4,13)*(i-1)
   out(f'<path fill="{c}" d="M{x-5} {h+6:.0f}l5 -{a+6} 5 {a+6}z"/>')
 out(f'<polygon fill="{c}" points="0,270 {" ".join(pts)} 963,270"/>')
out('''<g fill="none" stroke="#cbff87" stroke-width="2" stroke-linejoin="round"><path d="M700 153L716 65 732 153M704 133l20-19-13-14 8-14M728 133l-20-19 13-14-8-14M704 133h24l-28 20m4-20 28 20"/><circle cx="716" cy="65" r="5" fill="#cbff87"/><path d="M705 54q-10 11 0 22M727 54q10 11 0 22M696 45q-18 20 0 40M736 45q18 20 0 40"/></g></svg>''')
