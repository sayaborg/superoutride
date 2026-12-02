"""BMW M3 1987: texel positions and normals on the final shape (work/X3.npy), and the first classes: the body's red, dark, amber."""
import sys; sys.path.insert(0,'tools')
import numpy as np
w=np.load('work/weld.npz'); inv=w['inv']; J=w['J']; X1=np.load('work/X3.npy')   # the final shape (fit, front wings, wheels)
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); wb=z['wb'].astype(np.float64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
t=tb[cov]; ww=wb[cov]
pos=np.full((T,T,3),np.nan,np.float32)
pos[cov]=(X1[J[t,0]]*ww[:,0:1]+X1[J[t,1]]*ww[:,1:2]+X1[J[t,2]]*ww[:,2:3]).astype(np.float32)
np.save('work/texpos.npy',pos)
fn=np.cross(X1[J[:,1]]-X1[J[:,0]],X1[J[:,2]]-X1[J[:,0]]); fn/=np.linalg.norm(fn,axis=1,keepdims=True)+1e-20
nrm=np.zeros((T,T,3),np.float32); nrm[cov]=fn[tb[cov]]; np.save('work/texnrm.npy',nrm)
r,g,b=[a[...,k].astype(float) for k in range(3)]; lum=(r+g+b)/3
red=(r>110)&(g<0.35*r)&(b<0.35*r)                         # the body's red (the paint candidates; the rear lamps' red lenses are among them)
dark=(lum<62)&~red
amber=(r>170)&(g>0.3*r)&(g<0.66*r)&(b<0.35*r)&(b<0.6*g)   # amber, not the pink of the paint's lit edges (b about g)
c=np.zeros((T,T),np.uint8); c[red&cov]=1; c[dark&cov]=2; c[amber&cov]=5
np.save('work/cls0.npy',c)
print({k:round(float((c[cov]==k).mean()),3) for k in (0,1,2,5)})
x,y,zz=pos[...,0],pos[...,1],pos[...,2]
print('extent x %.3f..%.3f y ..%.3f z %.3f..%.3f'%(np.nanmin(x),np.nanmax(x),np.nanmax(y),np.nanmin(zz),np.nanmax(zz)))
for nm,k in (('red',1),('dark',2),('amber',5),('other',0)):
    m=(c==k)&cov; print(nm,'median colour',np.median(a[m],0),'pct5',np.percentile(a[m],5,0),'pct95',np.percentile(a[m],95,0))
m=(c==5)&cov
for s,n in ((zz>0,'front'),(zz<0,'rear')):
    q=pos[m&s]; print('amber',n,len(q),'x',np.abs(q[:,0]).min().round(3),np.abs(q[:,0]).max().round(3),'y',q[:,1].min().round(3),q[:,1].max().round(3),'z',q[:,2].min().round(3),q[:,2].max().round(3))
