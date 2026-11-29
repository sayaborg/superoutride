"""F-700 tyres: after the fit they are 9.00-20 size by construction; make each a true circle standing on the road.
Tracks and widths stay as the model has them (no 1980 source); painted parts are not moved."""
import sys; sys.path.insert(0,'tools')
import numpy as np
w=np.load('work/weld.npz'); Cw=w['Cw']; X0=np.load('work/X1.npy'); X=X0.copy(); n=len(X); lum=Cw.mean(1)
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
sx,sy=fi['sx'],fi['sy']; R=1.019/2
held=((Cw[:,0]>150)&(Cw[:,1]<70)&(Cw[:,2]<70))|(Cw.min(1)>165)          # paint red and whites: fenders, body, rims are not tyre
def fit(zc,y):
    A_=np.stack([2*zc,2*y,np.ones(len(zc))],1); b=zc*zc+y*y
    for _ in range(8):
        s,*_=np.linalg.lstsq(A_,b,rcond=None); cz,cy=s[0],s[1]; r=np.sqrt(s[2]+cz*cz+cy*cy)
        res=np.hypot(zc-cz,y-cy)-r; k=np.abs(res)<max(3*np.std(res),0.001); A_,b,zc,y=A_[k],b[k],zc[k],y[k]
    return cz,cy,r,np.std(res)
def tread(Xq,zt,y0,xa,xin,xout,rlo,rhi):
    zq=Xq[:,2]-zt; rr=np.hypot(Xq[:,1]-y0,zq)
    s=(lum<70)&(xa>xin+0.25*(xout-xin))&(xa<xout-0.25*(xout-xin))&(rr>rlo)&(rr<rhi)&(Xq[:,1]<y0)
    zc,y=zq[s],Xq[s,1]; ang=np.round(np.degrees(np.arctan2(y-y0,zc))/2).astype(int); keep=np.zeros(len(zc),bool)
    for a in np.unique(ang):
        mm=ang==a; keep[np.nonzero(mm)[0][rr[s][mm]>=np.percentile(rr[s][mm],90)]]=True
    return fit(zc[keep],y[keep])
ex={}; total=np.zeros(n)
for k in ('FL','FR','RL','RR'):
    side=1 if k[1]=='L' else -1; xa=X0[:,0]*side; zt=fi['zf'] if k[0]=='F' else fi['zr']
    sa=fi['sxF'] if k[0]=='F' else sx; runs=wh[k][3]; bands=[((a-side*fi['xc'])*sa,(b-side*fi['xc'])*sa) for a,b in runs]
    if k[0]=='F': bands=[(bands[0][0],bands[-1][1])]
    xin_all=bands[0][0]; cy0=wh[k][1]*sy
    # one circle for the axle end, from the outer tyre
    xi,xo=bands[-1]; dz,cy,r,sd=tread(X0,zt,cy0,xa,xi,xo,R-0.07,R+0.03); cz=zt+dz
    rho=np.hypot(X0[:,2]-cz,X0[:,1]-cy)
    wr=np.clip((r+0.030-rho)/0.024,0,1); wx=np.clip((xa-(xin_all-0.06))/0.04,0,1); wgt=wr*wx*(~held)
    zq=X0[:,2]-cz; yq=X0[:,1]-cy; th=np.arctan2(zq,-yq)
    th0=np.arccos(min(cy/r,1.0)); env=cy/np.cos(np.clip(th,-1.2,1.2)); flat=np.abs(th)<th0
    dr=np.where(flat,(r-env)*np.clip((rho-0.62*r)/np.maximum(env-0.62*r,1e-9),0,1),0.0); f=(rho+dr)/np.maximum(rho,1e-9); kR=R/r
    zn=zt+zq*f*kR; yn=R+yq*f*kR
    X[:,2]+=wgt*(zn-X0[:,2]); X[:,1]+=wgt*(yn-X0[:,1]); total=np.maximum(total,wgt)
    print(k,'before: centre z %+.4f (axle %+.4f) y %.4f radius %.4f (sd %.1f mm) | flat on the road %.1f mm over +-%.1f deg | scale %.4f | tyres x %s'%(cz,zt,cy,r,sd*1000,(r-cy)*1000,np.degrees(th0),kR,[(round(a,3),round(b,3)) for a,b in bands]))
    for j,(xi,xo) in enumerate(bands):
        name=k if len(bands)==1 else k+('i' if j==0 else 'o')
        ex[name]=dict(centre=[round(side*(xi+xo)/2,4),round(R,4),round(float(zt),4)],radius=round(R,4),width=round(xo-xi,4))
    # fender / body clearance above the tyre
    bsel=held&(xa>xin_all)&(np.abs(X0[:,2]-zt)<0.9)&(X0[:,1]>R*0.6)&(xa<bands[-1][1]+0.02)
    d=np.hypot(X0[bsel,2]-zt,X0[bsel,1]-R)
    if len(d): print('   nearest painted or white vertex over the tyre: %.0f mm above the tread'%((d.min()-R)*1000))
moved=np.abs(X-X0).max(1); print('vertices moved: %d (max %.1f mm) | held vertices moved: %d'%(int((moved>1e-9).sum()),moved.max()*1000,int((moved[held]>1e-9).sum())))
np.save('work/X3.npy',X); np.save('work/wheel_extras.npy',ex,allow_pickle=True); np.save('work/wheelw.npy',total)
for k in ('FL','FR','RL','RR'):
    side=1 if k[1]=='L' else -1; xa=X[:,0]*side; zt=fi['zf'] if k[0]=='F' else fi['zr']
    sa=fi['sxF'] if k[0]=='F' else sx; runs=wh[k][3]; bands=[((a-side*fi['xc'])*sa,(b-side*fi['xc'])*sa) for a,b in runs]
    for j,(xi,xo) in enumerate(bands if k[0]=='R' else [(bands[0][0],bands[-1][1])]):
        dz,cy,r,sd=tread(X,zt,R,xa,xi,xo,R-0.07,R+0.03)
        g=(lum<70)&(total>0.99)&(X[:,1]<0.02)&(np.abs(X[:,2]-zt)<0.2)&(xa>xi-0.01)&(xa<xo+0.01)
        print(k,j,'after (measured): centre z %+.4f y %.4f radius %.4f (sd %.1f mm) | x %.3f..%.3f | lowest point %.4f'%(zt+dz,cy,r,sd*1000,xi,xo,X[g,1].min()))
