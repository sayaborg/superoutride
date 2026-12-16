import sys; sys.path.insert(0,'tools')
import numpy as np, view, rast
from PIL import Image
tag=sys.argv[1]; X=np.load(sys.argv[2])
w=np.load('work/weld.npz'); inv=w['inv']
js,binb,P,UV,I,img=view.mesh('in/f150-src.glb'); Pm=X[inv]; N=view.vnormals(Pm,I)
vs=['side_r','rear','front',rast.persp(35,18),rast.persp(205,25),'top']
ims=[rast.shade(Pm,I,N,None,v,W=1000,mode='zebra',ss=2) for v in vs]
cv=Image.new('RGB',(2000,sum(max(ims[i].height,ims[i+1].height) for i in (0,2,4))),(40,40,40)); y=0
for i in (0,2,4):
    cv.paste(ims[i],(0,y)); cv.paste(ims[i+1],(1000,y)); y+=max(ims[i].height,ims[i+1].height)
cv.save('out/%s.jpg'%tag,quality=85); print(cv.size)
