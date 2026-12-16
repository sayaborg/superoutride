import sys; sys.path.insert(0,'tools')
import numpy as np, scipy.sparse as sp
from scipy.spatial import cKDTree
# K 2026-11-25: the tailgate's outer face and the rear bumper are made smooth. Each is a section drawn along the car's width:
# the section is taken from a clean stretch of the part itself, thinned to a line, and every vertex of the part is set on it (x is kept).
w=np.load('work/weld.npz'); J=w['J']; X0=np.load(sys.argv[1]); X=X0.copy(); n=len(X); body=np.load('work/body.npy'); bm=np.load('work/bumper.npy')
def thin(T,h=0.004,it=6):
    T=T.copy()
    for _ in range(it):
        tr=cKDTree(T); nb=tr.query_ball_point(T,h); out=T.copy()
        for i,l in enumerate(nb):
            if len(l)<4: continue
            q=T[l]; c=q.mean(0); u,s,vt=np.linalg.svd(q-c,full_matrices=False); d=vt[0]; out[i]=c+((T[i]-c)@d)*d
        T=out
    return T
def snap(P,T,k=10):
    tr=cKDTree(T); d,ix=tr.query(P,k=k); q=T[ix]; c=q.mean(1); dq=q-c[:,None,:]
    cov=np.einsum('nki,nkj->nij',dq,dq); wv,v=np.linalg.eigh(cov); dirn=v[:,:,1]
    t=np.einsum('ni,ni->n',P-c,dirn); return c+t[:,None]*dirn
def extrude(sel,tmpl,wgt,name,zc=None):
    off=np.zeros(n) if zc is None else zc
    Y=np.stack([X0[:,1],X0[:,2]-off],1)
    T=thin(Y[tmpl]); S=snap(Y[sel],T); d=np.linalg.norm(S-Y[sel],axis=1)*1000
    X[sel,1]=X0[sel,1]+wgt[sel]*(S[:,0]-Y[sel,0]); X[sel,2]=X0[sel,2]+wgt[sel]*(S[:,1]-Y[sel,1])
    print('%-22s section from %d vertices | set %d vertices | distance to the section mm pct 50/90/99/max %s'%(name,int(tmpl.sum()),int(sel.sum()),np.percentile(d,[50,90,99,100]).round(1)))
ramp=lambda a,lo,hi: np.clip((a-lo)/(hi-lo),0,1)
xa=np.abs(X0[:,0]); y=X0[:,1]; z=X0[:,2]
# tailgate outer face (paint and the handle on it)
tg=(~bm)&(z<-2.875)&(y>0.655)&(y<1.24)&(xa<0.69)
wt=ramp(0.69-xa,0.0,0.015)
extrude(tg,tg&(xa>0.61)&(xa<0.675),wt,'tailgate outer face')
# rear bumper: the straight outer stretches and the stretch behind the number plate
wa=ramp(xa,0.36,0.39)*ramp(0.90-xa,0.0,0.03); A=bm&(xa>0.36)&(xa<0.90)
extrude(A,bm&(xa>0.50)&(xa<0.78),wa,'bumper, outer stretches')
wb=ramp(0.17-xa,0.0,0.03); B=bm&(xa<0.17)
extrude(B,bm&(xa<0.13),wb,'bumper, behind the plate')
# front bumper: the same section along a bar that bows back toward its ends
Cw=w['Cw']; fb0=(~body)&(Cw.mean(1)>90)&(y>0.40)&(y<0.60)&(z>2.2)
xb=np.arange(0,0.90,0.03); zm=np.array([z[fb0&(xa>=a)&(xa<a+0.03)].max() for a in xb]); pc=np.polyfit(xb+0.015,zm,2); zc=np.polyval(pc,xa)
fbm=fb0&(z-zc>-0.11); wf=ramp(0.92-xa,0.0,0.04); FB=fbm&(xa<0.92)
print('front bumper bows back %.0f mm at x = 0.9 m'%((np.polyval(pc,0)-np.polyval(pc,0.9))*1000))
extrude(FB,fbm&(xa>0.15)&(xa<0.75),wf,'front bumper',zc)
# the rest of the bumper (the two steps beside the plate and the ends): light smoothing only
C=(bm&~((wa>0.999)|(wb>0.999)))|(fbm&(xa>=0.88))
E=np.concatenate([J[:,[0,1]],J[:,[1,2]],J[:,[2,0]]]); Aj=sp.coo_matrix((np.ones(len(E)*2),(np.concatenate([E[:,0],E[:,1]]),np.concatenate([E[:,1],E[:,0]]))),shape=(n,n)).tocsr(); Aj.data[:]=1.0
deg=np.asarray(Aj.sum(1)).ravel(); ci=np.nonzero(C)[0]
for it in range(6):
    for lam in (0.5,-0.53):
        m=(Aj[ci]@X)/deg[ci][:,None]; X[ci]+=lam*(m-X[ci])
mv=np.linalg.norm(X-X0,axis=1)*1000
print('bumpers, steps and ends: %d vertices smoothed, moved mm pct 50/90/99/max %s'%(len(ci),np.percentile(mv[ci],[50,90,99,100]).round(1)))
print('vertices moved: %d | painted body moved: %d (all on the tailgate outer face: %s) | moved outside the tailgate face and the bumpers: %d'%(int((mv>1e-6).sum()),int(((mv>1e-6)&body).sum()),bool((((mv>1e-6)&body)<=tg).all()),int(((mv>1e-6)&~tg&~bm&~fbm).sum())))
np.save(sys.argv[2],X); np.save('work/tgface.npy',tg)
