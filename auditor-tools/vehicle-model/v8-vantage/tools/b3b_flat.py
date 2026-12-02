"""Aston Martin V8 Vantage 1987: level the two pieces of lettering K had go (2026-12-03), as the Corvette's tail panel.
1. The boot's "VANTAGE" script (its plate stands up to 9 mm proud of the boot lid, on the car's right): inside the box the
   surface takes the one fitted to the lid round it (a cubic of x and y over a 3 cm band round the box), blended over
   0.5 cm at the box's edge.
2. The plate of lettering on each front wing's strake (5 mm proud of the strake over 23 cm of its length): the strake's
   own cross-section, read 1 mm by 1 mm of height on either side of the plate, carried across it (straight between the
   two sides); only what stands proud of it comes down.
Reads work/X3.npy, writes work/X3b.npy. The painted body is otherwise untouched."""
import numpy as np
X=np.load('work/X3.npy').copy(); X0=X.copy(); J=np.load('work/weld.npz')['J']
fn=np.cross(X0[J[:,1]]-X0[J[:,0]],X0[J[:,2]]-X0[J[:,0]]); N=np.zeros_like(X0)
for i in range(3): np.add.at(N,J[:,i],fn)
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-20
def T(u,v): return np.stack([u**a*v**b for a in range(4) for b in range(4-a)],1)
# 1. the boot script: dependent axis z, the lid looking rearwards (-z)
u0,u1,v0,v1=-0.548,-0.355,0.800,0.840; bw=0.030; sg=-1
slab0=(X0[:,2]>-2.40)&(X0[:,2]<-2.30); slab=slab0&(N[:,2]*sg>0.6); u=X0[:,0]; v=X0[:,1]
inb=slab&(u>u0)&(u<u1)&(v>v0)&(v<v1)
band=slab&(u>u0-bw)&(u<u1+bw)&(v>v0-bw)&(v<v1+bw)&~inb          # the plate is solid: the fit takes only the lid round it
A=T(u[band],v[band]); c,*_=np.linalg.lstsq(A,X0[band,2],rcond=None); res=X0[band,2]-A@c; k=np.abs(res)<0.003
for _ in range(4): c,*_=np.linalg.lstsq(A[k],X0[band,2][k],rcond=None); res=X0[band,2]-A@c; k=np.abs(res)<0.002
inb=slab0&(u>u0)&(u<u1)&(v>v0)&(v<v1)          # every vertex standing up to 15 mm proud of the surface (or 3 mm under it) comes down to it
r0=X0[inb,2]-T(u[inb],v[inb])@c; near=(r0*sg<0.015)&(r0*sg>-0.003); inb=np.nonzero(inb)[0][near]; r0=r0[near]
e=np.minimum.reduce([u[inb]-u0,u1-u[inb],v[inb]-v0,v1-v[inb]]); f=np.clip(e/0.005,0,1); f=f*f*(3-2*f)
X[inb,2]=X0[inb,2]-f*r0; dd=np.abs(X[inb,2]-X0[inb,2])*1000
print('boot script: %6d vertices, band %d kept %d (fit sd %.2f mm) | off the fitted surface before, mm pct50/90/99/max %s | moved %s'%(len(inb),int(band.sum()),int(k.sum()),res[k].std()*1000,np.percentile(np.abs(r0)*1000,[50,90,99,100]).round(1),np.percentile(dd,[50,90,99,100]).round(1)))
# 2. the strakes' plates: dependent axis |x|
P0,P1=0.615,0.845; L0,L1=(0.565,0.610),(0.850,0.895)
for nm,s in (('left',1),('right',-1)):
    a=X0[:,0]*s; rod=(a>0.885)&(X0[:,1]>0.668)&(X0[:,1]<0.714)&(X0[:,2]>0.50)&(X0[:,2]<1.00)
    ys=np.arange(0.668,0.714,0.001); prof=[]
    for lo,hi in (L0,L1):
        side=rod&(X0[:,2]>lo)&(X0[:,2]<hi); p=np.full(len(ys),np.nan)
        for i,y0 in enumerate(ys):
            mm=side&(X0[:,1]>=y0)&(X0[:,1]<y0+0.001)
            if mm.sum()>=3: p[i]=np.percentile(a[mm],95)
        ok=~np.isnan(p); prof.append(np.interp(ys,ys[ok],p[ok]))
    plate=np.nonzero(rod&(X0[:,2]>P0)&(X0[:,2]<P1))[0]
    t=np.clip((X0[plate,2]-np.mean(L0))/(np.mean(L1)-np.mean(L0)),0,1)
    yi=np.clip(((X0[plate,1]-ys[0])/0.001).astype(int),0,len(ys)-1)
    tgt=prof[0][yi]*(1-t)+prof[1][yi]*t
    up=a[plate]-tgt; dn=plate[up>0.0005]
    X[dn,0]=s*tgt[up>0.0005]
    print('strake %s: %d vertices of the plate, %d proud of the strake by up to %.1f mm (median %.1f) brought down | the strake\'s front beside it %.4f / %.4f (|x|, at its middle height)'
          %(nm,len(plate),len(dn),up.max()*1000,np.median(up[up>0.0005])*1000,prof[0][len(ys)//2],prof[1][len(ys)//2]))
np.save('work/X3b.npy',X)
print('vertices moved:',int((np.abs(X-X0).max(1)>0).sum()),'| largest move %.1f mm'%(np.abs(X-X0).max()*1000))
