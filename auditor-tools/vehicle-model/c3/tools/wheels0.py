import sys; sys.path.insert(0,'tools')
import numpy as np
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']
lum=Cw.mean(1)
def fit(z,y):
    A_=np.stack([2*z,2*y,np.ones(len(z))],1); b=z*z+y*y
    for _ in range(8):
        s,*_=np.linalg.lstsq(A_,b,rcond=None); cz,cy=s[0],s[1]; r=np.sqrt(s[2]+cz*cz+cy*cy)
        res=np.hypot(z-cz,y-cy)-r; k=np.abs(res)<max(3*np.std(res),0.0005); A_,b,z,y=A_[k],b[k],z[k],y[k]
    return cz,cy,r,np.std(res)
out={}
for ax,z0 in (('F',float(sys.argv[1])),('R',float(sys.argv[2]))):
    for side,sx in (('L',1),('R',-1)):
        xa=X[:,0]*sx
        near=(np.abs(X[:,2]-z0)<0.09)&(X[:,1]<0.14)&(xa>0.12)&(lum<70)
        # tyre x extent: dark verts near the ground
        g=near&(X[:,1]<0.01)
        xin,xout=np.percentile(xa[g],[1,99])
        y0=0.076
        rr=np.hypot(X[:,1]-y0,X[:,2]-z0)
        s=near&(xa>xin+0.25*(xout-xin))&(xa<xout-0.25*(xout-xin))&(rr>0.055)&(rr<0.10)&(X[:,1]<y0)
        z,y=X[s,2],X[s,1]; ang=np.round(np.degrees(np.arctan2(y-y0,z-z0))/2).astype(int); keep=np.zeros(len(z),bool)
        for a in np.unique(ang):
            mm=ang==a; keep[np.nonzero(mm)[0][rr[s][mm]>=np.percentile(rr[s][mm],90)]]=True
        cz,cy,r,sd=fit(z[keep],y[keep])
        print(ax+side,'tyre x %.4f..%.4f width %.4f | centre z %.4f y %.4f r %.4f sd %.5f n %d'%(xin,xout,xout-xin,cz,cy,r,sd,keep.sum()))
        out[ax+side]=(cz,cy,r,xin,xout)
np.save('work/wheels0.npy',out,allow_pickle=True)
