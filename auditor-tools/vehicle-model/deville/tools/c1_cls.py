"""Cadillac Sedan deVille 1980 (K's model, burgundy with a lighter roof covering): texel positions and normals; first classes: 1 the body's paint, 4 the roof covering, 2 dark, 5 amber."""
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
r,g,b=[a[...,k].astype(float) for k in range(3)]; lum=(r+g+b)/3; sat=a.max(2)-a.min(2)
grey=(r>28)&(r<170)&(g<0.52*r)&(b<0.7*r)                       # the body's burgundy (class 1)
vinyl=(r>80)&(r<140)&(g>0.38*r)&(g<0.64*r)&(b>0.55*r)&(b<0.82*r)   # the roof's lighter covering (class 4)
dark=(lum<56)&(sat<34)&~grey
red=vinyl
amber=(r>170)&(g>0.3*r)&(g<0.75*r)&(b<0.45*r)
c=np.zeros((T,T),np.uint8); c[grey&cov]=1; c[dark&cov]=2; c[red&cov]=4; c[amber&cov]=5
np.save('work/cls0.npy',c)
print({k:round(float((c[cov]==k).mean()),3) for k in (0,1,2,4,5)})
