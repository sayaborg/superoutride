"""BMW M3 1987: the front wings' flare (K, 2026-12-03: the wings front and rear are where the car is widest, 1,680 mm).
After the fit (one width scale, the rear wings' widest point 1.680 m) K's model's front wings come out 1.578 m across: little wider than the doors.
They are moved outward by one smooth field on the body alone (the four wheels are separate pieces and do not move):
  dx = D * Sz(z) * Sy(y - shoulder(z)) * Sx(|x|), D chosen so the front wings' widest point is the rear wings' 0.840 m a side.
  Sz: 0 at the door's leading edge (z 0.75) rising to 1 at the arch's rear edge (0.95), 1 over the arch, falling to 0 at the bumper's front corner (2.05).
  Sy: 1 up to 0.16 m under the wing's top edge (the line against the bonnet, 0.865 m up at z 1.0, 0.745 m at z 1.95), 0 from 0.04 m under it.
  Sx: 0 inboard of 0.60 m (bonnet, lamps, grille), 1 outboard of 0.70 m.
Writes work/X2.npy."""
import numpy as np
X=np.load('work/X1.npy').copy(); X0=X.copy(); lab=np.load('work/comp.npy'); bodyc=lab==np.bincount(lab).argmax()
body=np.load('work/body.npy')
def sstep(a,b,v):
    t=np.clip((v-a)/(b-a),0,1); return t*t*(3-2*t)
z,y,ax=X[:,2],X[:,1],np.abs(X[:,0])
Sz=sstep(0.75,0.95,z)*(1-sstep(1.65,2.05,z))
top=0.865-0.1263*(z-1.0)
Sy=1-sstep(top-0.16,top-0.04,y)
Sx=sstep(0.60,0.70,ax)
F=Sz*Sy*Sx*bodyc
mir=(X[:,1]>0.72)&(X[:,2]>0.25)&(X[:,2]<0.80)&(ax>0.72)
front=bodyc&~mir&(z>0.5)
rear_max=ax[body&~mir&(z<-0.5)].max(); print('rear wings: widest %.4f a side'%rear_max)
# D: the front wings' widest point equals the rear wings'
lo,hi=0.0,0.12
for _ in range(60):
    D=(lo+hi)/2; w=(ax+D*F)[front].max()
    lo,hi=(D,hi) if w<rear_max else (lo,D)
D=(lo+hi)/2
X[:,0]+=np.sign(X[:,0])*D*F
print('D = %.4f m; vertices moved %d (of the body %d); largest move %.1f mm'%(D,int((F>0).sum()),int(bodyc.sum()),D*F.max()*1000))
ax2=np.abs(X[:,0]); k=np.argmax(np.where(front,ax2,0)); print('front wings: widest %.4f a side at z %.3f y %.3f'%(ax2[k],X[k,2],X[k,1]))
for nm,m in (('front wings',z>0.75),('doors',(z>-0.6)&(z<0.75)),('rear wings',z<-0.6)):
    mm=body&~mir&m; print('  body width at %-11s %.4f (before %.4f)'%(nm,2*ax2[mm].max(),2*ax[mm].max()))
np.save('work/X2.npy',X); np.save('work/fenderF.npy',(D*F).astype(np.float32))
