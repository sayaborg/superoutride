"""close-ups for looking: python3 tools/close.py <X npy> <tex npy> <out> <view> x0 x1 y0 y1 [W]  (bounds in the view's own right/up axes, metres).
Triangles wholly outside the bounds are dropped first (the rasteriser does not clip, and is slow on a small window otherwise)."""
import sys; sys.path.insert(0,'tools')
import numpy as np, view, rast
w=np.load('work/weld.npz'); inv=w['inv']
js,binb,P,UV,I,img=view.mesh('in/w123-src.glb')
X=np.load(sys.argv[1])[inv]; tex=np.load(sys.argv[2]); N=view.vnormals(X,I)
v=sys.argv[4]; v=rast.persp(*[float(s) for s in v.split(',')]) if ',' in v else v
b=tuple(float(s) for s in sys.argv[5:9]); W=int(sys.argv[9]) if len(sys.argv)>9 else 1000
r,u,f=rast.basis(v); px=X@np.asarray(r,float); py=X@np.asarray(u,float); tx=px[I]; ty=py[I]
keep=(tx.max(1)>b[0])&(tx.min(1)<b[1])&(ty.max(1)>b[2])&(ty.min(1)<b[3])
rast.shade_uv(X,I[keep],N,UV,tex,v,W=W,ss=2,bounds=b).save(sys.argv[3],quality=90)
