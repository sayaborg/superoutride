"""BMW M3 1987: the four wheels at the treads, round, 205/55R15, upright (K, 2026-12-03: the tyres stand exactly at the
treads; with the top of a tyre inside its wing its foot may stand out; no camber).
K's four wheels (tyre and rim) are separate pieces of the mesh. In K's model each tyre sags round its rim: the rim is
round (its edge a circle to 1-2 mm) but the tread's circle is centred 12 mm under it, the foot is flattened, and the
front tyres' feet lean up to 10 mm outboard. Each wheel is taken from its own hub (the centre of its rim's edge) onto
its axle and made a true wheel, a body of revolution about its hub:
  1. the rim scaled about the hub so its edge is 0.208 m from it (a 15-inch rim's flange; all four alike); the tyre's
     rubber mapped, angle by angle about the hub, from the rim's edge to its tread as K drew it (its 99.5th percentile in
     2-degree sectors, smoothed over +-4 degrees; the flat foot included) onto the span from the rim's edge to a circle
     of 0.30325 m (205/55R15: 381 + 2 x 0.55 x 205 = 606.5 mm across);
  2. the tread made straight: angle by angle its band's centre (the rubber within 4 mm of the outermost, 10-degree
     sectors) brought onto the band's median centre, the rubber moved by that times its share of the way from the
     rim's edge (none) to the tread (all);
  3. across: the tread band's centre on the tread (BMW: 1,412 and 1,424 mm, the distance between the tyres' contact
     centres), the sidewalls' extremes 205 mm apart; the parts inboard of the tyre (disc, hub) move with its inner face;
  4. the lowest point put on the road (under a millimetre).
Reads work/X2.npy (the fender step), writes work/X3.npy, work/wheel_extras.npy, work/wheelmask.npy."""
import numpy as np
X=np.load('work/X2.npy').copy(); X0=X.copy(); n=len(X)
w=np.load('work/weld.npz'); Cw=w['Cw']; lum=Cw.mean(1)
lab=np.load('work/comp.npy'); fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh0=np.load('work/wheels0.npy',allow_pickle=True).item()
s0,sy=fi['s0'],fi['sy']; q=sy/s0
R=0.30325; WD=0.205; RIM=0.208
SPEC={'F':(fi['zf'],1.412),'R':(fi['zr'],1.424)}
cnt=np.bincount(lab); comps=[c for c in np.argsort(-cnt)[1:5]]
def circle(a,b):
    A=np.stack([2*a,2*b,np.ones(len(a))],1); b_=a*a+b*b
    for _ in range(6):
        s,*_=np.linalg.lstsq(A,b_,rcond=None); cz,cy=s[0],s[1]; r=np.sqrt(s[2]+cz*cz+cy*cy)
        res=np.hypot(a-cz,b-cy)-r; k=np.abs(res)<max(2.5*np.std(res),0.0005); A,b_,a,b=A[k],b_[k],a[k],b[k]
    return cz,cy,r,np.std(res)
def sectors(th,S): return np.floor((th+np.pi)/(2*np.pi)*S).astype(int)%S
def smooth(v,S,h):
    ok=~np.isnan(v); i=np.arange(S); v=np.interp(i,i[ok],v[ok],period=S); return np.array([np.mean(v[np.arange(b-h,b+h+1)%S]) for b in range(S)])
ex={}; moved=np.zeros(n,bool)
for ax_,(zt,track) in SPEC.items():
    za=(wh0[ax_+'L'][0]+wh0[ax_+'R'][0])/2
    for side,s in (('L',1),('R',-1)):
        k=ax_+side; czm,cym,rm,_,_=wh0[k]
        cz0=zt+(czm-za)*s0; cy0=cym*sy                       # the first circle (the tread's lower arc, wheels0), to start from
        c=[c for c in comps if np.sign(X0[lab==c,0].mean())==s and np.sign(X0[lab==c,2].mean())==np.sign(zt)]; assert len(c)==1
        V=np.nonzero(lab==c[0])[0]; P=X0[V]; a=P[:,0]*s; dark=lum[V]<70; bright=lum[V]>110
        zq=(P[:,2]-cz0)*q; yq=P[:,1]-cy0; rho=np.hypot(zq,yq); th=np.arctan2(zq,yq)
        # the hub: the centre of the rim's edge (in each 3-degree sector the outermost bright vertex)
        pts=[]
        for b in np.arange(-np.pi,np.pi,np.radians(3)):
            mm=bright&(th>=b)&(th<b+np.radians(3))&(rho<0.26)
            if mm.sum()>5: i=np.argmax(np.where(mm,rho,-1)); pts.append((zq[i],yq[i]))
        pts=np.array(pts); hz,hy,rr,sd=circle(pts[:,0],pts[:,1])
        zq=zq-hz; yq=yq-hy; rho=np.hypot(zq,yq); th=np.arctan2(zq,yq); rub=dark&(rho>rr)
        # 1. round: the rim to 0.208, the rubber from the rim's edge to the tread onto 0.208 .. 0.30325
        B=180; sec=sectors(th,B); T=np.full(B,np.nan)
        for b in range(B):
            mm=rub&(rho>rr+0.03)&(sec==b)
            if mm.sum()>3: T[b]=np.percentile(rho[mm],99.5)
        T=smooth(T,B,2); ang=(np.arange(B)+0.5)/B*2*np.pi-np.pi; Tv=np.interp(th,ang,T,period=2*np.pi)
        r2=np.where(rho<=rr,rho*RIM/rr,RIM+(rho-rr)*(R-RIM)/np.maximum(Tv-rr,1e-6))
        # 2. straight: the tread band's centre, angle by angle, onto its median
        S=36; sec2=sectors(th,S); cen=np.full(S,np.nan)
        for b in range(S):
            mm=rub&(sec2==b)
            if mm.sum()<20: continue
            band=mm&(r2>np.percentile(r2[mm],99.5)-0.004); cen[b]=(a[band].min()+a[band].max())/2
        cen=smooth(cen,S,1); cmed=np.median(cen); angc=(np.arange(S)+0.5)/S*2*np.pi-np.pi
        a2=a-(np.interp(th,angc,cen,period=2*np.pi)-cmed)*np.clip((r2-RIM)/(R-RIM),0,1)*rub
        # 3. across: the band's centre on the tread, the sidewalls 205 mm apart, the parts inboard with the inner face
        xin,xout=np.percentile(a2[dark],0.1),np.percentile(a2[dark],99.9); kx=WD/(xout-xin)
        inner=track/2+(xin-cmed)*kx
        xn=np.where(a2>=xin,track/2+(a2-cmed)*kx,a2+(inner-xin))
        zn=zt+r2*np.sin(th); yn=R+r2*np.cos(th)
        # 4. the lowest point on the road
        drop=yn.min(); yn=yn-drop
        X[V,0]=s*xn; X[V,1]=yn; X[V,2]=zn; moved[V]=True
        ex[k]=dict(centre=[round(float(s*track/2),4),round(float(R-drop),4),round(float(zt),4)],radius=R,rim=RIM,width=WD)
        print('%s: piece %d (%d vertices) | hub %+.1f mm along, %+.1f mm up from the first circle | rim edge %.1f mm (sd %.1f) -> 208.0 | tread as drawn %.1f..%.1f mm from the hub | band centre off its median %+.1f..%+.1f mm, the median %+.1f mm off the sidewalls\' mid-plane | sidewalls %.1f mm apart -> 205 | lowest %+.2f mm before the last step'
              %(k,c[0],len(V),hz/q*1000,hy*1000,rr*1000,sd*1000,T.min()*1000,T.max()*1000,(cen.min()-cmed)*1000,(cen.max()-cmed)*1000,(cmed-(xin+xout)/2)*1000,(xout-xin)*1000,drop*1000))
# measured on the result
body=~moved; mir=(X[:,1]>0.72)&(X[:,2]>0.25)&(X[:,2]<0.80)&(np.abs(X[:,0])>0.72)
for k,e in ex.items():
    s=1 if k[1]=='L' else -1; cx,cyy,zt=abs(e['centre'][0]),e['centre'][1],e['centre'][2]; track=2*cx
    V=np.nonzero(moved&(np.sign(X[:,0])==s)&(np.sign(X[:,2])==np.sign(zt)))[0]; P=X[V]; d=lum[V]<70
    u=np.abs(P[:,0])-cx; rr=np.hypot(P[:,1]-cyy,P[:,2]-zt)
    t=d&(np.abs(u)<0.03)&(rr>0.95*R); cz_,cy_,rf,sdf=circle(P[t,2]-zt,P[t,1]-cyy)
    gc=d&(P[:,1]<0.003); cc=(np.abs(P[gc,0]).min()+np.abs(P[gc,0]).max())/2
    top=d&(P[:,1]>cyy)
    wing=body&~mir&(np.abs(X[:,2]-zt)<0.30)&(X[:,1]>cyy)&(X[:,1]<cyy+R+0.08)&(np.sign(X[:,0])==s)
    print('%s after (measured): hub at %.4f | tread circle r %.4f (centre off %+.1f, %+.1f mm, sd %.1f mm), outermost %.4f | sidewalls %+.4f..%+.4f about the tread | lowest %.4f | footprint (within 3 mm of the road) centre |x| %.4f (half the tread %.4f)'
          %(k,cyy,rf,cz_*1000,cy_*1000,sdf*1000,rr[d].max(),u[d].min(),u[d].max(),P[:,1].min(),cc,track/2))
    print("    the tyre's upper half out to |x| %.4f, the wing over it %.4f: the top %.0f mm inside | the whole tyre out to %.4f"%(np.abs(P[top,0]).max(),np.abs(X[wing,0]).max(),(np.abs(X[wing,0]).max()-np.abs(P[top,0]).max())*1000,np.abs(P[d,0]).max()))
np.save('work/X3.npy',X); np.save('work/wheel_extras.npy',ex,allow_pickle=True); np.save('work/wheelmask.npy',moved)
print('vertices moved:',int(moved.sum()),'| body vertices moved:',int((np.abs(X-X0).max(1)[~moved]>0).sum()))
