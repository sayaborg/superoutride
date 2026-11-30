"""Pontiac Firebird Trans Am 1979: level what K asked to go (2026-12-01): the sunk rectangle and the block on the roof, the letters on the front wings and doors, the letters on the tail panel.
Inside each box the surface takes the one fitted to a band round the box (a cubic of the two other axes), blended over 1.5 cm at the box's edge (0.5 cm for the letters). The painted body is otherwise untouched."""
import numpy as np
X=np.load('work/X3.npy').copy(); X0=X.copy(); J=np.load('work/weld.npz')['J']
fn=np.cross(X0[J[:,1]]-X0[J[:,0]],X0[J[:,2]]-X0[J[:,0]]); N=np.zeros_like(X0)
for i in range(3): np.add.at(N,J[:,i],fn)
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-20
def T(u,v): return np.stack([u**a*v**b for a in range(4) for b in range(4-a)],1)
# only the outer skin moves: vertices whose normal looks out along the box's axis and that lie within the stated reach of the fitted surface
#        name, dependent axis, (axis, lo, hi) x2, slab of the dependent axis, band width
BOX=[('roof',1,(0,-0.47,0.47),(2,-0.73,-0.20),(1.19,1.30),0.06,1,0.015),
     ('tail panel',2,(0,-0.57,0.57),(1,0.798,0.878),(-2.46,-2.30),0.012,-1,0.006),
     ('left wing',0,(2,0.645,1.05),(1,0.570,0.660),(0.84,1.0),0.03,1,0.006),('right wing',0,(2,0.645,1.05),(1,0.570,0.660),(-1.0,-0.84),0.03,-1,0.006),
     ('left door',0,(2,-0.83,-0.63),(1,0.570,0.660),(0.84,1.0),0.03,1,0.006),('right door',0,(2,-0.83,-0.63),(1,0.570,0.660),(-1.0,-0.84),0.03,-1,0.006)]
for nm,d,(ua,u0,u1),(va,v0,v1),(d0,d1),bw,sg,reach in BOX:
    slab0=(X0[:,d]>d0)&(X0[:,d]<d1); slab=slab0&(N[:,d]*sg>0.6); u=X0[:,ua]; v=X0[:,va]
    inb=slab&(u>u0)&(u<u1)&(v>v0)&(v<v1)
    band=slab&(u>u0-bw)&(u<u1+bw)&(v>v0-bw)&(v<v1+bw)&~inb
    if nm!='roof': band=band|inb          # letters stand a little proud of a panel that is mostly its own surface: the fit takes the box too and throws out what is over 2 mm off
    A=T(u[band],v[band]); c,*_=np.linalg.lstsq(A,X0[band,d],rcond=None); res=X0[band,d]-A@c
    k=np.abs(res)<0.003
    for _ in range(4): c,*_=np.linalg.lstsq(A[k],X0[band,d][k],rcond=None); res=X0[band,d]-A@c; k=np.abs(res)<0.002
    if nm!='roof': inb=slab0&(u>u0)&(u<u1)&(v>v0)&(v<v1)   # a letter's sides look sideways: every vertex standing up to 15 mm proud of the surface (or 3 mm under it) comes down to it
    r0=X0[inb,d]-T(u[inb],v[inb])@c; near=(np.abs(r0)<reach) if nm=='roof' else ((r0*sg<0.015)&(r0*sg>-0.003)); inb=np.nonzero(inb)[0][near]; r0=r0[near]
    e=np.minimum.reduce([u[inb]-u0,u1-u[inb],v[inb]-v0,v1-v[inb]]); f=np.clip(e/(0.015 if nm=='roof' else 0.005),0,1); f=f*f*(3-2*f)
    X[inb,d]=X0[inb,d]-f*r0; dd=np.abs(X[inb,d]-X0[inb,d])*1000
    print('%-10s: %6d vertices, band %d kept %d (fit sd %.2f mm) | off the fitted surface before, mm pct50/90/99/max %s | moved %s'%(nm,len(inb),int(band.sum()),int(k.sum()),res[k].std()*1000,np.percentile(np.abs(r0)*1000,[50,90,99,100]).round(1),np.percentile(dd,[50,90,99,100]).round(1)))
np.save('work/X3b.npy',X)
