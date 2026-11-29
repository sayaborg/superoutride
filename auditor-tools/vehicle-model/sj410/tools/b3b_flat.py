"""Suzuki SJ 410 Pick-up 1983: the small bump at the roof's front centre and the ridge behind it (K 2026-11-30) are levelled.
Inside the box the roof takes the surface of the roof beside it: its height by 1 cm steps along the car plus one crown term across (x^2), fitted to the roof 6 cm either side of the box;
blended over 1.5 cm at the box's sides and rear end."""
import numpy as np
X=np.load('work/X3.npy').copy(); X0=X.copy()
x0,x1,z0,z1=-0.08,0.08,0.14,0.48
top=(X0[:,1]>1.50)
inb=top&(X0[:,0]>x0)&(X0[:,0]<x1)&(X0[:,2]>z0)&(X0[:,2]<z1)
band=top&(np.abs(X0[:,0])>=x1)&(np.abs(X0[:,0])<x1+0.06)&(X0[:,2]>z0)&(X0[:,2]<z1)
edges=np.arange(z0,z1+0.0101,0.01); nb=len(edges)-1
def design(z,x):
    t=np.clip((z-z0)/0.01,0,nb-1e-9); i=np.floor(t).astype(int); f=t-i                    # linear between the steps' nodes
    A=np.zeros((len(z),nb+2)); A[np.arange(len(z)),i]=1-f; A[np.arange(len(z)),i+1]=f; A[:,-1]=x*x; return A
A=design(X0[band,2],X0[band,0]); c,*_=np.linalg.lstsq(A,X0[band,1],rcond=None); res=X0[band,1]-A@c
k=np.abs(res)<0.003; c,*_=np.linalg.lstsq(A[k],X0[band,1][k],rcond=None)
yn=design(X0[inb,2],X0[inb,0])@c
e=np.minimum.reduce([X0[inb,0]-x0,x1-X0[inb,0],X0[inb,2]-z0]); f=np.clip(e/0.015,0,1); f=f*f*(3-2*f)
X[inb,1]=X0[inb,1]+f*(yn-X0[inb,1]); d=(X0[inb,1]-X[inb,1])*1000
print('roof bump: %d vertices in the box, band %d (fit sd %.2f mm, crown term %.4f /m) | lowered mm pct50/90/99/max %s, raised max %.1f'%(int(inb.sum()),int(k.sum()),res[k].std()*1000,c[-1],np.percentile(d,[50,90,99,100]).round(1),-d.min()))
# the bump's collapsed skirt leaves folded triangles: the vertices moved more than 2 mm (and two rings round them, inside the box) are spread out evenly, then set on the surface again
import scipy.sparse as sp
from scipy.sparse.linalg import splu
w=np.load('work/weld.npz'); J=w['J']; n=len(X)
E=np.concatenate([J[:,[0,1]],J[:,[1,2]],J[:,[2,0]]]); A_=sp.coo_matrix((np.ones(len(E)*2),(np.concatenate([E[:,0],E[:,1]]),np.concatenate([E[:,1],E[:,0]]))),shape=(n,n)).tocsr(); A_.data[:]=1.0
Lap=(sp.diags(np.asarray(A_.sum(1)).ravel())-A_).tocsr()
rel=np.zeros(n,bool); ii=np.nonzero(inb)[0]; rel[ii[np.abs(d)>2.0]]=True
for _ in range(2): rel=((A_@rel.astype(float))>0)&inb
ri=np.nonzero(rel)[0]; ci=np.nonzero(~rel)[0]; R=Lap[ri]; lu=splu(R[:,ri].tocsc()); Rc=R[:,ci]
for k_ in (0,2): X[ri,k_]=lu.solve(-(Rc@X[ci,k_]))
e2=np.minimum.reduce([X[ri,0]-x0,x1-X[ri,0],X[ri,2]-z0]); f2=np.clip(e2/0.015,0,1); f2=f2*f2*(3-2*f2)
yfit=design(np.clip(X[ri,2],z0,z1-1e-6),X[ri,0])@c; X[ri,1]=X0[ri,1]*(1-f2)+yfit*f2
print('roof bump: %d vertices spread out'%len(ri))
print('roof height: before %.4f after %.4f'%(X0[:,1].max(),X[:,1].max()))
np.save('work/X3b.npy',X)
