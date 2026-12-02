"""look only: python3 tools/gridview.py <X npy> <tex npy> <out> <view> h0 h1 v0 v1 W step  — a view with a metre grid in the view's own axes"""
import sys; sys.path.insert(0,'tools')
import numpy as np, view, rast
from PIL import ImageDraw
w=np.load('work/weld.npz'); inv=w['inv']
js,binb,P,UV,I,img=view.mesh('in/src.glb')
X=np.load(sys.argv[1])[inv]; tex=np.load(sys.argv[2]); N=view.vnormals(X,I)
v=sys.argv[4]; v=rast.persp(*[float(s) for s in v.split(',')]) if ',' in v else v
b=tuple(float(s) for s in sys.argv[5:9]); W=int(sys.argv[9]); st=float(sys.argv[10])
r,u,f=rast.basis(v); px=X@np.asarray(r,float); py=X@np.asarray(u,float); tx=px[I]; ty=py[I]
keep=(tx.max(1)>b[0])&(tx.min(1)<b[1])&(ty.max(1)>b[2])&(ty.min(1)<b[3])
im=rast.shade_uv(X,I[keep],N,UV,tex,v,W=W,ss=1,bounds=b); d=ImageDraw.Draw(im)
s=(W-20)/(b[1]-b[0]); H=im.height
for g in np.arange(np.ceil(b[0]/st)*st,b[1]+1e-9,st):
    x=10+(g-b[0])*s; d.line([(x,0),(x,H)],fill=(0,255,255) if abs(g/0.5-round(g/0.5))<1e-6 else (0,120,140)); d.text((x+2,2),'%.2f'%g,fill=(255,255,0))
for g in np.arange(np.ceil(b[2]/st)*st,b[3]+1e-9,st):
    y=H-10-(g-b[2])*s; d.line([(0,y),(im.width,y)],fill=(0,255,255) if abs(g/0.5-round(g/0.5))<1e-6 else (0,120,140)); d.text((2,y-12),'%.2f'%g,fill=(255,255,0))
im.save(sys.argv[3],quality=90); print(im.size)
