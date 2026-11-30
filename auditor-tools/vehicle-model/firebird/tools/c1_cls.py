"""Pontiac Firebird Trans Am 1979: texel positions and normals on the sized model; first classes: the body's green (1), dark (2), red (4), amber (5), gold (6)."""
import sys; sys.path.insert(0,'tools')
import numpy as np
w=np.load('work/weld.npz'); inv=w['inv']; J=w['J']; X1=np.load('work/X1.npy')
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); wb=z['wb'].astype(np.float64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
t=tb[cov]; ww=wb[cov]
pos=np.full((T,T,3),np.nan,np.float32)
pos[cov]=(X1[J[t,0]]*ww[:,0:1]+X1[J[t,1]]*ww[:,1:2]+X1[J[t,2]]*ww[:,2:3]).astype(np.float32)
np.save('work/texpos.npy',pos)
fn=np.cross(X1[J[:,1]]-X1[J[:,0]],X1[J[:,2]]-X1[J[:,0]]); fn/=np.linalg.norm(fn,axis=1,keepdims=True)+1e-20
nrm=np.zeros((T,T,3),np.float32); nrm[cov]=fn[tb[cov]]; np.save('work/texnrm.npy',nrm)
r,g,b=[a[...,k].astype(float) for k in range(3)]; lum=(r+g+b)/3
green=(g>1.25*r)&(g>34)&(lum<125)&(np.maximum(g,b)-r>18)      # the body's green, and the roof's bluer green
dark=(lum<40)&~green
red=(r>120)&(g<0.45*r)&(b<0.45*r)
amber=(r>170)&(g>0.3*r)&(g<0.75*r)&(b<0.4*r)&~red
gold=(r>120)&(g>0.6*r)&(g<0.95*r)&(b<0.62*r)&~amber
c=np.zeros((T,T),np.uint8); c[green&cov]=1; c[dark&cov]=2; c[red&cov]=4; c[amber&cov]=5; c[gold&cov]=6
np.save('work/cls0.npy',c)
print({k:round(float((c[cov]==k).mean()),3) for k in (0,1,2,4,5,6)})
x,y,zz=pos[...,0],pos[...,1],pos[...,2]
for nm,k in (('green',1),('dark',2),('red',4),('amber',5),('gold',6),('other',0)):
    m=(c==k)&cov; print(nm,'median colour',np.median(a[m],0),'pct5',np.percentile(a[m],5,0),'pct95',np.percentile(a[m],95,0))
vis=a.copy().astype(np.uint8); vis[c==1]=(60,200,60); vis[c==2]=(40,40,200); vis[c==4]=(255,0,255); vis[c==5]=(0,255,255); vis[c==6]=(255,255,0)
np.save('work/vis0.npy',vis)
