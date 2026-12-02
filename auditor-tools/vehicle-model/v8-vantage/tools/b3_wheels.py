"""Aston Martin V8 Vantage 1987 (X-Pack): the four wheels at the treads, round, 255/50R16, upright and straight (as the
M3's, 2026-12-03: the tyres exactly at the treads, no camber).
In K's model the wheels lean and turn: the front ones toe out 2.4 and 6.5 degrees with 2.4 and 1.4 degrees of negative
camber, the rear ones toe in 1.1 and 1.4 degrees with 1.4 and 1.2 degrees of negative camber (left, right; the plane
through the middles of the tyres' sidewalls, 0.4 to 1.5 mm off it). Each tyre also sags round its rim (the tread's lower arc is centred 3 to 8 mm under the
rim's centre, measured on the turned wheel). The rear wheels are separate pieces of the mesh; the front ones are joined to the wheel arches' dark
lining, which hugs the top of each front tyre and its inner sidewall. The tyre and the lining are told apart by the way
their faces look: the tread's look away from the hub, the lining's over it back towards it; the tyre's inner sidewall
looks inboard, the lining beside it outboard. Each wheel is taken from its own hub (the centre of its rim's edge) onto its
axle and made a true wheel, a body of revolution about its hub:
  0. turned upright and straight about its hub: the plane through its sidewalls' middles (the innermost inboard-looking
     and the outermost outboard-looking rubber, 5-degree sectors) turned square to the axle;
  1. the rim scaled about the hub so its edge is 0.221 m from it (a 16-inch rim's flange, 203.2 + 17.5 mm; all four
     alike); the rubber mapped, angle by angle about the hub, from the rim's edge to the tread as K drew it (the 99.5th
     percentile, in 2-degree sectors smoothed over +-4 degrees, of the outward-looking tread in the middle half of its
     width, within 30 mm of the sector's median) onto the span from the rim's edge to a circle of 0.3307 m (255/50R16:
     406.4 + 2 x 0.50 x 255 = 661.4 mm across);
  2. across: the sidewalls' extremes (the innermost inboard-looking and the outermost outboard-looking rubber) 255 mm
     apart, the plane between them on the tread (astonmartins.com: 1,554 and 1,586 mm between the tyres' centres); the
     parts inboard of the tyre (disc, hub) move with its inner face;
  3. the lowest point put on the road (under a millimetre).
The rubber's lateral readings are taken within the tread's width as wheels0 found it, +-60 mm.
What moves: a rear wheel, its own piece, whole and alone; at a front wheel every vertex not of the painted body, fully
within 6 mm outside the tread as drawn and outboard of 20 mm inside the tyre's inner face, fading to none at 30 mm outside
the tread and 60 mm inside the face (the Corvette's blend, 2026-12-02).
Reads work/X1.npy (the fit), writes work/X3.npy, work/wheel_extras.npy, work/wheelmask.npy (the vertices moved in full)."""
import numpy as np
X=np.load('work/X1.npy').copy(); X0=X.copy(); n=len(X)
w=np.load('work/weld.npz'); Cw=w['Cw']; lum=Cw.mean(1); J=w['J']
body=np.load('work/body.npy'); lab=np.load('work/comp.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh0=np.load('work/wheels0.npy',allow_pickle=True).item()
s0,sy,sx=fi['s0'],fi['sy'],fi['sxF']; q=sy/s0; e=sy/sx           # the model's own units times sy: z by q, x by e
R=0.3307; WD=0.255; RIM=0.221
SPEC={'F':(fi['zf'],1.554),'R':(fi['zr'],1.586)}
fn=np.cross(X0[J[:,1]]-X0[J[:,0]],X0[J[:,2]]-X0[J[:,0]]); N=np.zeros_like(X0)
for i in range(3): np.add.at(N,J[:,i],fn)
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-20
cnt=np.bincount(lab); wheelpiece=[c for c in range(len(cnt)) if c!=np.argmax(cnt)]
def circle(a,b):
    A=np.stack([2*a,2*b,np.ones(len(a))],1); b_=a*a+b*b
    for _ in range(6):
        s,*_=np.linalg.lstsq(A,b_,rcond=None); cz,cy=s[0],s[1]; r=np.sqrt(s[2]+cz*cz+cy*cy)
        res=np.hypot(a-cz,b-cy)-r; k=np.abs(res)<max(2.5*np.std(res),0.0005); A,b_,a,b=A[k],b_[k],a[k],b[k]
    return cz,cy,r,np.std(res)
def hub(zq,yq,rho,th,bright):
    pts=[]
    for b in np.arange(-np.pi,np.pi,np.radians(3)):
        mm=bright&(th>=b)&(th<b+np.radians(3))&(rho<0.27)
        if mm.sum()>5: i=np.argmax(np.where(mm,rho,-1)); pts.append((zq[i],yq[i]))
    pts=np.array(pts); return circle(pts[:,0],pts[:,1])
def sectors(th,S): return np.floor((th+np.pi)/(2*np.pi)*S).astype(int)%S
def smooth(v,S,h):
    ok=~np.isnan(v); i=np.arange(S); v=np.interp(i,i[ok],v[ok],period=S); return np.array([np.mean(v[np.arange(b-h,b+h+1)%S]) for b in range(S)])
def walls(ai,th,rho,cand,nx,lo,S):
    I,O=[],[]; sec=sectors(th,S)
    for b in range(S):
        mm=cand&(sec==b)&(rho>lo); i_=mm&(nx<-0.5); o_=mm&(nx>0.5)
        if i_.sum()<10 or o_.sum()<10: continue
        I.append(np.nonzero(i_)[0][np.argmin(ai[i_])]); O.append(np.nonzero(o_)[0][np.argmax(ai[o_])])
    return np.array(I),np.array(O)
def tread(rho,th,mid,B):
    T=np.full(B,np.nan); sec=sectors(th,B)
    for b in range(B):
        mm=mid&(sec==b)
        if mm.sum()>3: mm=mm&(rho<np.median(rho[mm])+0.03); T[b]=np.percentile(rho[mm],99.5)   # a stray outward-looking speck far over the tread left out
    T=smooth(T,B,2); ang=(np.arange(B)+0.5)/B*2*np.pi-np.pi; return T,np.interp(th,ang,T,period=2*np.pi)
ex={}; full=np.zeros(n,bool); wsum=np.zeros(n)
for ax_,(zt,track) in SPEC.items():
    za=(wh0[ax_+'L'][0]+wh0[ax_+'R'][0])/2
    for side,s in (('L',1),('R',-1)):
        k=ax_+side; czm,cym,rm,xi,xo=wh0[k]
        cz0=zt+(czm-za)*s0; cy0=cym*sy                       # the first circle (the tread's lower arc, wheels0), to start from
        xt0,xt1=(xi-s*fi['xc'])*sx,(xo-s*fi['xc'])*sx        # the tread's width as wheels0 found it, |x|
        V=np.nonzero((~body)&(np.sign(X0[:,0])==s)&(np.abs(X0[:,2]-cz0)<0.5)&(X0[:,1]<cy0+0.45)&(X0[:,0]*s>0.45))[0]
        P=X0[V]; a=P[:,0]*s; dark=lum[V]<70; bright=lum[V]>110; NV=N[V]
        inw=(a>xt0-0.06)&(a<xt1+0.06); tmid=(a>xt0+0.25*(xt1-xt0))&(a<xt1-0.25*(xt1-xt0))
        zq=(P[:,2]-cz0)*q; yq=P[:,1]-cy0; rho=np.hypot(zq,yq); th=np.arctan2(zq,yq)
        hz,hy,rr,sd=hub(zq,yq,rho,th,bright)
        zq=zq-hz; yq=yq-hy; rho=np.hypot(zq,yq); th=np.arctan2(zq,yq)
        nI=np.stack([NV[:,0]*s/e,NV[:,2]/q,NV[:,1]],1); nI/=np.linalg.norm(nI,axis=1,keepdims=True)   # the normals in the even frame
        ai=a*e
        # what moves (read before the turn): the wheel, the lining round a front tyre fading out
        T0,Tv0=tread(rho,th,dark&((nI[:,1]*zq+nI[:,2]*yq)>0.5*rho)&tmid&(rho>rr+0.03),180)
        I,O=walls(ai,th,rho,dark&inw&(rho<Tv0+0.006),nI[:,0],rr+0.03,72)
        piece=np.isin(lab[V],wheelpiece)
        if piece.any(): wgt=piece.astype(float)                           # a wheel of its own piece moves whole and alone
        else:                                                              # a wheel joined to its arch's lining: the blend
            xin0=np.percentile(a[I],10)
            wgt=np.clip((Tv0+0.030-rho)/0.024,0,1)*np.clip((a-(xin0-0.06))/0.04,0,1)
        # 0. upright and straight: the plane through the sidewalls' middles square to the axle, about the hub
        M=np.stack([(ai[I]+ai[O])/2,(zq[I]+zq[O])/2,(yq[I]+yq[O])/2],1)
        A=np.stack([np.ones(len(M)),M[:,1],M[:,2]],1); c,*_=np.linalg.lstsq(A,M[:,0],rcond=None); res=M[:,0]-A@c
        nrm=np.array([1.0,-c[1],-c[2]]); nrm/=np.linalg.norm(nrm); kv=np.cross(nrm,[1.0,0,0]); sn=np.linalg.norm(kv); cs=nrm[0]; kv/=sn
        U=np.stack([ai-c[0],zq,yq],1)
        U=U*cs+np.cross(kv,U)*sn+np.outer(U@kv,kv)*(1-cs); Un=nI*cs+np.cross(kv,nI)*sn+np.outer(nI@kv,kv)*(1-cs)
        ai,zq,yq=U[:,0]+c[0],U[:,1],U[:,2]; nx=Un[:,0]
        toe,camber=np.degrees(np.arctan(c[1]*q/e)),np.degrees(np.arctan(c[2]/e))
        # the hub again, on the turned wheel
        rho=np.hypot(zq,yq); th=np.arctan2(zq,yq); hz2,hy2,rr,sd=hub(zq,yq,rho,th,bright)
        zq=zq-hz2; yq=yq-hy2; rho=np.hypot(zq,yq); th=np.arctan2(zq,yq); nr=(Un[:,1]*zq+Un[:,2]*yq)/np.maximum(rho,1e-9)
        # 1. round: the rim to 0.221, the rubber from the rim's edge to the tread onto 0.221 .. 0.3307
        T,Tv=tread(rho,th,dark&(nr>0.5)&tmid&(rho>rr+0.03),180)
        r2=np.where(rho<=rr,rho*RIM/rr,RIM+(rho-rr)*(R-RIM)/np.maximum(Tv-rr,1e-6))
        # 2. across: the sidewalls 255 mm apart, the plane between them on the tread, the parts inboard with the inner face
        I,O=walls(ai,th,rho,dark&inw&(rho<Tv+0.006),nx,rr+0.03,72)
        sp=(ai[O]+ai[I])/2
        xin,xout=np.percentile(ai[I],5),np.percentile(ai[O],95); cm=(xin+xout)/2; kx=WD/(xout-xin)
        inner=track/2-WD/2
        xn=np.where(ai>=xin,track/2+(ai-cm)*kx,inner-(xin-ai)/e)
        zn=zt+r2*np.sin(th); yn=R+r2*np.cos(th)
        # 3. the lowest point on the road (of what moves in full)
        drop=yn[wgt>0.999].min(); yn=yn-drop
        X[V,0]=P[:,0]+wgt*(s*xn-P[:,0]); X[V,1]=P[:,1]+wgt*(yn-P[:,1]); X[V,2]=P[:,2]+wgt*(zn-P[:,2])
        full[V[wgt>0.999]]=True; wsum[V]=np.maximum(wsum[V],wgt)
        ex[k]=dict(centre=[round(float(s*track/2),4),round(float(R-drop),4),round(float(zt),4)],radius=R,rim=RIM,width=WD)
        print('%s: %d vertices near the wheel, %d moved in full, %d in part | turned: toe %+.2f deg (+ front out), camber %+.2f deg (+ top out), the sidewalls\' middles %.1f mm off their plane | hub %+.1f mm along, %+.1f mm up from the first circle | rim edge %.1f mm (sd %.1f) -> 221.0 | tread as drawn %.1f..%.1f mm from the hub | sidewalls\' middle, sector by sector, %+.1f..%+.1f mm about their plane | sidewalls %.1f mm apart -> 255 | lowest %+.2f mm before the last step'
              %(k,len(V),int((wgt>0.999).sum()),int(((wgt>0)&(wgt<=0.999)).sum()),toe,camber,res.std()/e*1000,(hz+hz2)/q*1000,(hy+hy2)*1000,rr*1000,sd*1000,T.min()*1000,T.max()*1000,(sp.min()-cm)/e*1000,(sp.max()-cm)/e*1000,(xout-xin)/e*1000,drop*1000))
# measured on the result
for k,e_ in ex.items():
    s=1 if k[1]=='L' else -1; cx,cyy,zt=abs(e_['centre'][0]),e_['centre'][1],e_['centre'][2]; track=2*cx
    V=np.nonzero(full&(np.sign(X[:,0])==s)&(np.sign(X[:,2])==np.sign(zt)))[0]; P=X[V]; d=lum[V]<70
    u=np.abs(P[:,0])-cx; rr=np.hypot(P[:,1]-cyy,P[:,2]-zt)
    t=d&(np.abs(u)<0.03)&(rr>0.95*R)&(rr<R+0.002); cz_,cy_,rf,sdf=circle(P[t,2]-zt,P[t,1]-cyy)
    gc=d&(P[:,1]<0.003); cc=(np.abs(P[gc,0]).min()+np.abs(P[gc,0]).max())/2
    tyre=d&(rr<R+0.002)&(rr>RIM+0.01); top=tyre&(P[:,1]>cyy)
    wing=body&(np.abs(X[:,2]-zt)<0.40)&(X[:,1]>cyy)&(X[:,1]<cyy+R+0.10)&(np.sign(X[:,0])==s)
    print('%s after (measured): hub at %.4f | tread circle r %.4f (centre off %+.1f, %+.1f mm, sd %.1f mm) | tyre sidewalls %+.4f..%+.4f about the tread | lowest %.4f | footprint (within 3 mm of the road) |x| %.4f..%.4f, centre %.4f (half the tread %.4f)'
          %(k,cyy,rf,cz_*1000,cy_*1000,sdf*1000,u[tyre].min(),u[tyre].max(),P[:,1].min(),np.abs(P[gc,0]).min(),np.abs(P[gc,0]).max(),cc,track/2))
    print("    the tyre's upper half out to |x| %.4f, the wing over it %.4f: the top %.0f mm inside | the whole tyre out to %.4f"%(np.abs(P[top,0]).max(),np.abs(X[wing,0]).max(),(np.abs(X[wing,0]).max()-np.abs(P[top,0]).max())*1000,np.abs(P[tyre,0]).max()))
np.save('work/X3.npy',X); np.save('work/wheel_extras.npy',ex,allow_pickle=True); np.save('work/wheelmask.npy',full)
print('vertices moved in full:',int(full.sum()),'| in part:',int(((wsum>0)&~full).sum()),'| painted-body vertices moved:',int((np.abs(X-X0).max(1)[body]>0).sum()))
