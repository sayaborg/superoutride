"""Nova: the rear panel made smooth (K 2026-11-26). The painted rear face between the bumper and the deck lid's edge, the lamps and
their frames left out; each vertex moves toward the mean of its neighbours and back (Taubin), so the panel keeps its shape and loses its grain."""
import sys; sys.path.insert(0,'tools')
import numpy as np, scipy.sparse as sp
w=np.load('work/weld.npz'); J=w['J']; Cw=w['Cw']; X0=np.load('work/X4.npy'); X=X0.copy(); n=len(X); ZR=X[:,2].min()
red=(Cw[:,0]>110)&(Cw[:,1]<0.45*Cw[:,0])&(Cw[:,2]<0.45*Cw[:,0])
x,y,z=X0.T; plate=(x>-0.215)&(x<0.195)&(y>0.575)&(y<0.73)
ramp=lambda a,lo,hi: np.clip((a-lo)/(hi-lo),0,1)
sel=(z<ZR+0.22)&(y>0.50)&(y<0.87)&(np.abs(x)<0.93)&(red|plate)
wgt=sel*ramp(ZR+0.22-z,0,0.03)*ramp(y,0.50,0.52)*ramp(0.87-y,0,0.02)
E=np.concatenate([J[:,[0,1]],J[:,[1,2]],J[:,[2,0]]]); A=sp.coo_matrix((np.ones(len(E)*2),(np.concatenate([E[:,0],E[:,1]]),np.concatenate([E[:,1],E[:,0]]))),shape=(n,n)).tocsr(); A.data[:]=1.0
ci=np.nonzero(wgt>0)[0]; deg=np.asarray(A[ci].sum(1)).ravel(); Ac=A[ci]; wc=wgt[ci][:,None]
for it in range(40):
    for lam in (0.5,-0.53):
        m=(Ac@X)/deg[:,None]; X[ci]+=lam*wc*(m-X[ci])
mv=np.linalg.norm(X-X0,axis=1)*1000
print('rear panel: %d vertices smoothed (40 rounds), moved mm pct 50/90/99/max %s | moved elsewhere %d'%(len(ci),np.percentile(mv[ci],[50,90,99,100]).round(2),int((mv>1e-9).sum()-(mv[ci]>1e-9).sum())))
print('rear end z before %.4f after %.4f | length %.4f'%(X0[:,2].min(),X[:,2].min(),X[:,2].max()-X[:,2].min()))
np.save('work/X5.npy',X)
