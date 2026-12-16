import sys; sys.path.insert(0,'tools')
import view, rast, numpy as np, time
from PIL import Image
src=sys.argv[1]; tag=sys.argv[2]
js,binb,P,UV,I,img=view.mesh(src)
print('verts',len(P),'tris',len(I)); print('min',P.min(0),'max',P.max(0))
T=np.asarray(img(0).convert('RGB')); print('tex',T.shape)
N=view.vnormals(P,I)
vs=['side_r',rast.persp(35,18),'front','rear',rast.persp(150,22),'top']
for mode in ('grey','tex'):
    t0=time.time()
    ims=[(rast.shade(P,I,N,None,v,W=900,mode='grey',ss=1) if mode=='grey' else rast.shade_uv(P,I,N,UV,T,v,W=900,ss=1)) for v in vs]
    c=Image.new('RGB',(1800,sum(max(ims[i].height,ims[i+1].height) for i in (0,2,4))),(40,40,40)); y=0
    for i in (0,2,4):
        c.paste(ims[i],(0,y)); c.paste(ims[i+1],(900,y)); y+=max(ims[i].height,ims[i+1].height)
    c.save(f'out/{tag}-{mode}.jpg',quality=88); print(mode,time.time()-t0)
