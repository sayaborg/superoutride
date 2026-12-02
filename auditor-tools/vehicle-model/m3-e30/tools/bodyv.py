"""BMW M3 1987: the painted body's vertices (held still by b4_win, measured by b5_build). Writes work/bodyv.npy.
A vertex is the body's if its own texel is the paint, or a face round it has a painted texel, or it neighbours such a
vertex (the Corvette's rule, 2026-12-02)."""
import sys; sys.path.insert(0,'tools')
import numpy as np, scipy.sparse as sp, view
w=np.load('work/weld.npz'); inv=w['inv']; J=w['J']; n=len(w['X'])
cls=np.load('work/cls1.npy'); z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
js,binb,P,UV,I,img=view.mesh('in/src.glb'); T=4096
tx=np.clip((UV[:,0]%1.0)*T,0,T-1).astype(int); ty=np.clip((UV[:,1]%1.0)*T,0,T-1).astype(int)
body=np.zeros(n,bool); body[inv[cls[ty,tx]==1]]=True
pf=np.unique(tb[cov&(cls==1)]); body[J[pf].ravel()]=True
E=np.concatenate([J[:,[0,1]],J[:,[1,2]],J[:,[2,0]]]); A=sp.coo_matrix((np.ones(len(E)*2),(np.concatenate([E[:,0],E[:,1]]),np.concatenate([E[:,1],E[:,0]]))),shape=(n,n)).tocsr()
body|=(A@body.astype(float))>0
print('painted body vertices:',int(body.sum()),'of',n); np.save('work/bodyv.npy',body)
