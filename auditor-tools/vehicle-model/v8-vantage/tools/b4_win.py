"""Aston Martin V8 Vantage 1987: every window levelled (K, 2026-12-03: the windows' surfaces evened out).
A window is a connected run of the faces whose texels are mostly its glass (c2_paint: every dark texel inside its outline).
Its surface is taken in its own plane (its vertices' principal axes) as a least-squares cubic spline with knots 10 cm
apart, fitted through its vertices from 1 cm inside its border: the ripples K's model has under some 10 cm go, the
window's own form (its curve round to the pillars) stays. Each vertex moves along the window's normal onto that
surface; the glass within 1 cm of its border, where it meets its frame, stays where it is, the levelling coming in over
the next 2 cm.
The painted body never moves. Reads work/X3b.npy, writes work/X4.npy."""
import sys, warnings; sys.path.insert(0,'tools')
import numpy as np, scipy.sparse as sp, view
from scipy.sparse.csgraph import connected_components
from scipy.interpolate import LSQBivariateSpline
from scipy.spatial import cKDTree
w=np.load('work/weld.npz'); J=w['J']; inv=w['inv']; X=np.load('work/X3b.npy').copy(); n=len(X); F=len(J); X0=X.copy()
cls=np.load('work/cls1.npy'); z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
g=np.bincount(tb[cov],weights=(cls[cov]==3),minlength=F); a=np.bincount(tb[cov],minlength=F)
js,binb,P,UV,I,img=view.mesh('in/src.glb'); T=4096
tx=np.clip((UV[:,0]%1.0)*T,0,T-1).astype(int); ty=np.clip((UV[:,1]%1.0)*T,0,T-1).astype(int)
vg=np.zeros(n,bool); vg[inv[cls[ty,tx]==3]]=True
fg=np.where(a>0,g>0.5*a,vg[J].all(1))
e=np.concatenate([J[:,[0,1]],J[:,[1,2]],J[:,[2,0]]]); e.sort(1); fid=np.tile(np.arange(F),3)
key=e[:,0]*n+e[:,1]; o=np.argsort(key,kind='stable'); key=key[o]; fid=fid[o]
same=key[1:]==key[:-1]; fa=fid[:-1][same]; fb=fid[1:][same]; ok=fg[fa]&fg[fb]
nc,lab=connected_components(sp.coo_matrix((np.ones(ok.sum()),(fa[ok],fb[ok])),shape=(F,F)).tocsr(),directed=False)
lab[~fg]=-1; fn=np.cross(X0[J[:,1]]-X0[J[:,0]],X0[J[:,2]]-X0[J[:,0]]); area=np.linalg.norm(fn,axis=1)/2; cen=(X0[J[:,0]]+X0[J[:,1]]+X0[J[:,2]])/3
ar=np.bincount(lab[fg],weights=area[fg],minlength=nc)
body=np.load('work/body.npy'); KN=0.10; IN=0.01; RAMP=0.02
def window(faces,name):
    vi=np.unique(J[faces].ravel()); out=np.zeros(n,bool); out[J[~faces].ravel()]=True
    Q=X0[vi]; c=Q.mean(0); E=np.linalg.svd(Q-c,full_matrices=False)[2]; uv=(Q-c)@E[:2].T; d=(Q-c)@E[2]
    border=out[vi]; db=cKDTree(uv[border]).query(uv)[0]
    fit=db>=IN; u,v=uv[:,0],uv[:,1]
    kx=np.arange(u[fit].min()+KN,u[fit].max(),KN); ky=np.arange(v[fit].min()+KN,v[fit].max(),KN)
    with warnings.catch_warnings():
        warnings.simplefilter('ignore'); s=LSQBivariateSpline(u[fit],v[fit],d[fit],kx,ky,kx=3,ky=3)
    res=d-s.ev(u,v); t=np.clip((db-IN)/RAMP,0,1); t=t*t*(3-2*t); t[body[vi]]=0
    X[vi]=X0[vi]-np.outer(t*res,E[2])
    mv=np.abs(t*res)*1000; inner=db>=IN+RAMP
    print('%-16s area %.3f m2, %d vertices (%d on its border) | off the levelled surface 3 cm and more inside its border, mm pct50/90/99/max %s | moved, mm pct50/90/99/max %s'
          %(name,ar[lab[np.nonzero(faces)[0][0]]],len(vi),int(border.sum()),np.percentile(np.abs(res[inner])*1000,[50,90,99,100]).round(2),np.percentile(mv,[50,90,99,100]).round(2)))
for r in np.argsort(-ar)[:14]:
    if ar[r]<0.02: break
    m=lab==r; c=cen[m]
    if abs(c[:,0].mean())<0.1 and c[:,2].mean()>0: window(m,'windscreen')
    elif abs(c[:,0].mean())<0.1: window(m,'rear window')
    else: window(m,'side %s z %+.2f'%('L' if c[:,0].mean()>0 else 'R',c[:,2].mean()))
moved=np.abs(X-X0).max(1)>0
print('vertices moved %d | painted-body vertices moved %d | largest move %.2f mm'%(int(moved.sum()),int(moved[body].sum()),np.abs(X-X0).max()*1000))
np.save('work/X4.npy',X)
