"""a plan or elevation of texels with a metre grid: python3 tools/topmap.py <tex npy> <out> <u axis> <v axis> u0 u1 v0 v1 [filter axis lo hi] (looking for coordinates)"""
import sys, numpy as np
from PIL import Image, ImageDraw
pos=np.load('work/texpos.npy'); tex=np.load(sys.argv[1]); nrm=np.load('work/texnrm.npy')
ua,va=int(sys.argv[3]),int(sys.argv[4]); u0,u1,v0,v1=[float(s) for s in sys.argv[5:9]]; S=0.002
cov=~np.isnan(pos[...,0]); m=cov&(pos[...,ua]>u0)&(pos[...,ua]<u1)&(pos[...,va]>v0)&(pos[...,va]<v1)
da=3-ua-va
if len(sys.argv)>9: fa,lo,hi=int(sys.argv[9]),float(sys.argv[10]),float(sys.argv[11]); m&=(pos[...,fa]>lo)&(pos[...,fa]<hi)
p=pos[m]; c=tex[m]; o=np.argsort(p[:,da] if len(sys.argv)<13 else -p[:,da]); p=p[o]; c=c[o]
W=int((u1-u0)/S)+1; H=int((v1-v0)/S)+1; im=np.full((H,W,3),40,np.uint8)
iu=((p[:,ua]-u0)/S).astype(int); iv=H-1-((p[:,va]-v0)/S).astype(int)
for d in ((0,0),(1,0),(0,1),(1,1)): im[np.clip(iv+d[1],0,H-1),np.clip(iu+d[0],0,W-1)]=c
I=Image.fromarray(im); d=ImageDraw.Draw(I)
for g in np.arange(np.ceil(u0*10)/10,u1,0.1): px=int((g-u0)/S); d.line([(px,0),(px,H)],fill=(255,255,0) if abs(g)<1e-9 else (120,120,120)); d.text((px+2,2),'%.1f'%g,fill=(255,255,255))
for g in np.arange(np.ceil(v0*10)/10,v1,0.1): py=H-1-int((g-v0)/S); d.line([(0,py),(W,py)],fill=(120,120,120)); d.text((2,py+2),'%.1f'%g,fill=(255,255,255))
I.save(sys.argv[2]); print(I.size)
