import sys; sys.path.insert(0,'tools')
import numpy as np, view, rast
from PIL import Image
tag=sys.argv[1]; files=sys.argv[3:]
VS={'q':(rast.persp(205,20),rast.persp(30,15)),'t':(rast.persp(180,60),rast.persp(90,10))}[sys.argv[2]]
w=np.load('work/weld.npz'); inv=w['inv']; tex=np.load('work/tex1.npy')
js,binb,P,UV,I,img=view.mesh('in/f150-src.glb'); rows=[]
for f in files:
    Pm=np.load(f)[inv]; N=view.vnormals(Pm,I)
    rows.append([rast.shade(Pm,I,N,None,v,W=850,mode='gloss',ss=2) for v in VS])
H=sum(max(i.height for i in r) for r in rows); cv=Image.new('RGB',(1700,H),(40,40,40)); y=0
for r in rows:
    for k,i in enumerate(r): cv.paste(i,(850*k,y))
    y+=max(i.height for i in r)
cv.save('out/%s.jpg'%tag,quality=88); print(cv.size)
