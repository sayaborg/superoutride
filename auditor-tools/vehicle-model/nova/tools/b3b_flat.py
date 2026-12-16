"""Nova: the badges K asked to be made flat. Each patch's depth is filled smoothly from its border (the graph's harmonic fill).
The plate's pocket in the rear panel is the car's own shape and stays; the plate is painted over on the texture."""
import sys; sys.path.insert(0,'tools')
import numpy as np, view, scipy.sparse as sp
from scipy.sparse.linalg import splu
w=np.load('work/weld.npz'); J=w['J']; X=np.load('work/X3.npy').copy(); X0=X.copy(); n=len(X)
N=view.vnormals(X,J); ZR=X[:,2].min()
E=np.concatenate([J[:,[0,1]],J[:,[1,2]],J[:,[2,0]]]); A=sp.coo_matrix((np.ones(len(E)*2),(np.concatenate([E[:,0],E[:,1]]),np.concatenate([E[:,1],E[:,0]]))),shape=(n,n)).tocsr(); A.data[:]=1.0
def patch(name,dep,face,b):
    ia=[k for k in range(3) if k!=dep]; u,v=X0[:,ia[0]],X0[:,ia[1]]
    inner=face&(u>b[0])&(u<b[1])&(v>b[2])&(v<b[3]); fi=np.nonzero(inner)[0]
    sub=A[fi]; deg=np.asarray(sub.sum(1)).ravel(); Aii=sub[:,fi]; rest=np.ones(n,bool); rest[fi]=False; ri=np.nonzero(rest)[0]
    rhs=sub[:,ri]@X0[ri,dep]
    X[fi,dep]=splu((sp.diags(deg)-Aii).tocsc()).solve(rhs)
    dd=np.abs(X[fi,dep]-X0[fi,dep])*1000
    print('%-14s set %d vertices, moved mm pct50/90/99/max %s'%(name,len(fi),np.percentile(dd,[50,90,99,100]).round(2)))
rear=(X0[:,2]<ZR+0.30)
patch('rear badge',2,rear,(-0.33,-0.205,0.645,0.715))
patch('rear script',2,(X0[:,2]<ZR+0.45),(-0.70,-0.47,0.745,0.81))
patch('fender badge',0,(X0[:,0]<-0.6),(0.635,0.70,0.80,0.96))
np.save('work/X3b.npy',X); print('vertices moved',int((np.abs(X-X0).max(1)>1e-9).sum()))
