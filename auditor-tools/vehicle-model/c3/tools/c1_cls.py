import sys; sys.path.insert(0,'tools')
import numpy as np, view, rast
from PIL import Image
w=np.load('work/weld.npz'); inv=w['inv']; J=w['J']; X1=np.load('work/X1.npy')
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); wb=z['wb'].astype(np.float64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
t=tb[cov]; ww=wb[cov]
pos=np.full((T,T,3),np.nan,np.float32)
pos[cov]=(X1[J[t,0]]*ww[:,0:1]+X1[J[t,1]]*ww[:,1:2]+X1[J[t,2]]*ww[:,2:3]).astype(np.float32)
np.save('work/texpos.npy',pos)
r,g,b=[a[...,k].astype(float) for k in range(3)]; lum=(r+g+b)/3
beige=(r>120)&(g<0.45*r)&(b<0.45*r)
dark=(lum<62)&~beige
red=np.zeros_like(beige)
amber=(r>170)&(g>0.3*r)&(g<0.75*r)&(b<0.45*r)
c=np.zeros((T,T),np.uint8); c[beige&cov]=1; c[dark&cov]=2; c[red&cov]=4; c[amber&cov]=5
np.save('work/cls0.npy',c)
print({k:round(float((c[cov]==k).mean()),3) for k in (0,1,2,4,5)})
vis=a.copy().astype(np.uint8); vis[c==1]=(60,200,60); vis[c==2]=(40,40,200); vis[c==4]=(255,0,255); vis[c==5]=(0,255,0)
np.save('work/vis0.npy',vis)
js,binb,P,UV,I,img=view.mesh('in/c3-src.glb'); Pm=X1[inv]; N=view.vnormals(Pm,I)
vs=['side_r',rast.persp(35,18),'front','rear',rast.persp(150,22),'top']
ims=[rast.shade_uv(Pm,I,N,UV,vis,v,W=900,ss=1) for v in vs]
cv=Image.new('RGB',(1800,sum(max(ims[i].height,ims[i+1].height) for i in (0,2,4))),(40,40,40)); y=0
for i in (0,2,4):
    cv.paste(ims[i],(0,y)); cv.paste(ims[i+1],(900,y)); y+=max(ims[i].height,ims[i+1].height)
cv.save('out/cls0-views.jpg',quality=88)
