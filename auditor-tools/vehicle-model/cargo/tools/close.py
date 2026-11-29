import sys; sys.path.insert(0,'tools')
import numpy as np, view, rast
from PIL import Image
# usage: close.py <tex.npy> <X.npy> <out.jpg> view:x0,x1,y0,y1 ...   (bounds in the view's right/up axes, metres)
tex=np.load(sys.argv[1]); X=np.load(sys.argv[2]); w=np.load('work/weld.npz'); inv=w['inv']
js,binb,P,UV,I,img=view.mesh('in/cargo-src.glb'); Pm=X[inv]; N=view.vnormals(Pm,I)
ims=[]
for s in sys.argv[4:]:
    v,bb=s.split(':'); b=tuple(float(q) for q in bb.split(','))
    ims.append(rast.shade_uv(Pm,I,N,UV,tex,v,W=900,ss=1,bounds=b))
H=max(i.height for i in ims); cv=Image.new('RGB',(sum(i.width for i in ims),H),(40,40,40)); x=0
for i in ims: cv.paste(i,(x,0)); x+=i.width
cv.save(sys.argv[3],quality=90); print(cv.size)
