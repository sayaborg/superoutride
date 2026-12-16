import numpy as np
w=np.load('work/weld.npz'); X=w['X']; C=w['Cw']; lum=C.mean(1); x,y,z=X.T
def fit(zz,yy):
    for _ in range(10):
        A=np.stack([2*zz,2*yy,np.ones(len(zz))],1); b=zz*zz+yy*yy
        s,*_=np.linalg.lstsq(A,b,rcond=None); cz,cy=s[0],s[1]; r=np.sqrt(s[2]+cz*cz+cy*cy)
        res=np.hypot(zz-cz,yy-cy)-r; k=np.abs(res)<max(2.5*np.std(res),0.0003); zz,yy=zz[k],yy[k]
    return cz,cy,r,np.std(res),len(zz)
out={}
for ax,z0 in (('F',0.318),('R',-0.2335)):
    for side,sx in (('L',1),('R',-1)):
        xa=x*sx; near=(abs(z-z0)<0.09)&(y<0.15)&(xa>0.12)&(lum<60)
        g=near&(y<0.003); xin,xout=np.percentile(xa[g],2),np.percentile(xa[g],98)
        m=near&(xa>xin+0.3*(xout-xin))&(xa<xout-0.3*(xout-xin))
        y0=0.066; rr=np.hypot(y-y0,z-z0); m&=(rr>0.055)&(rr<0.08)&(y<y0+0.02)
        zz,yy=z[m],y[m]; ang=np.round(np.degrees(np.arctan2(yy-y0,zz-z0))/2).astype(int); keep=np.zeros(len(zz),bool); r_=rr[m]
        for a in np.unique(ang):
            mm=ang==a; keep[np.nonzero(mm)[0][r_[mm]>=np.percentile(r_[mm],90)]]=True
        cz,cy,r,sd,n=fit(zz[keep],yy[keep]); out[ax+side]=(cz,cy,r,xin,xout)
np.save('work/wheels0.npy',out,allow_pickle=True)
