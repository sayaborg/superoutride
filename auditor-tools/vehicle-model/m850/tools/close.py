"""close-ups for looking: python3 tools/close.py <X npy> <tex npy> <out> <view> x0 x1 y0 y1 [W]  (bounds in the view's own right/up axes, metres)"""
import sys; sys.path.insert(0,'tools')
import numpy as np, view, rast
w=np.load('work/weld.npz'); inv=w['inv']
js,binb,P,UV,I,img=view.mesh('in/mini-src.glb')
X=np.load(sys.argv[1])[inv]; tex=np.load(sys.argv[2]); N=view.vnormals(X,I)
v=sys.argv[4]; v=rast.persp(*[float(s) for s in v.split(',')]) if ',' in v else v
b=tuple(float(s) for s in sys.argv[5:9]); W=int(sys.argv[9]) if len(sys.argv)>9 else 1000
rast.shade_uv(X,I,N,UV,tex,v,W=W,ss=2,bounds=b).save(sys.argv[3],quality=90)
