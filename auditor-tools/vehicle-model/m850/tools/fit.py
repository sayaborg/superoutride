"""Morris 850 1960 (US export, Mark I, 848 cc): size the model to BMC's figures. Metres; origin on the road, mid-wheelbase, centre line.
Length 10 ft 0 1/4 in, width 4 ft 7 1/2 in, height 4 ft 5 in unladen, wheelbase 2.036 m (BMC's handbook and workshop manual AKD 4935);
treads 3 ft 11 3/4 in and 3 ft 9 7/8 in (BMC's US dealer sheet 'Austin 850 / Morris 850', 2/60)."""
import sys; sys.path.insert(0,'tools')
import numpy as np
WB=2.036; LEN=3.054
WF,WR=1.410,1.410                                 # 4 ft 7 1/2 in across the body
RT=0.250                                          # 5.20-10 cross-ply: 500 mm across (a present-day tyre of the size; the seller's figure)
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']
wh=np.load('work/wheels0.npy',allow_pickle=True).item()
body=(X[:,1]>0.10)&(X[:,1]<0.22)&(np.abs(X[:,0])>0.15)   # the body sides below the wing mirrors and the door handles, above the sills
xc=(X[body,0].max()+X[body,0].min())/2
print('centre-line offset of the body (model units)',xc)
OAH=1.346                                         # overall height, unladen: the roof
roof=X[np.abs(X[:,0])<0.1,1].max(); sy=OAH/roof   # the height scale is the roof's; the tyres are then made 5.20-10 by the wheel step
rm=np.mean([wh[k][2] for k in ('FL','FR','RL','RR')]); print('height scale %.4f (the tyres alone would give %.4f; the model\'s tyres come out %.4f m in radius before the wheel step)'%(sy,RT/rm,rm*sy))
zf=(wh['FL'][0]+wh['FR'][0])/2; zr=(wh['RL'][0]+wh['RR'][0])/2
zrear=X[X[:,1]>0.08,2].min(); zfront=X[X[:,1]>0.08,2].max()   # bumper to bumper (the over-riders); the tail pipe below is looked at apart
print('rearmost: all %.4f, above 0.08 %.4f | foremost: all %.4f, above 0.08 %.4f'%(X[:,2].min(),zrear,X[:,2].max(),zfront))
OF=(LEN-WB)*(zfront-zf)/((zfront-zf)+(zr-zrear)); OR=LEN-WB-OF   # the overhangs keep the model's own share (BMC gives none)
print('overhangs taken: front %.4f rear %.4f'%(OF,OR))
hz,t=0.10,0.030; s0=(OF+WB+OR)/(zfront-zrear)
zz=np.linspace(X[:,2].min(),X[:,2].max(),40001); dz=zz[1]-zz[0]
bump=np.zeros_like(zz)
for c in (zf,zr):
    d=np.abs(zz-c); bump=np.maximum(bump,np.where(d<=hz,1.0,np.where(d>=hz+t,0.0,0.5+0.5*np.cos(np.pi*(d-hz)/t))))
mid=(zz>zr)&(zz<zf); fr=(zz>=zf)&(zz<=zfront); rr=(zz<=zr)&(zz>=zrear)
sm=(WB-s0*bump[mid].sum()*dz)/((1-bump[mid]).sum()*dz)
sf=(OF-s0*bump[fr].sum()*dz)/((1-bump[fr]).sum()*dz)
sr=(OR-s0*bump[rr].sum()*dz)/((1-bump[rr]).sum()*dz)
slope=s0*bump+np.where(mid,sm,np.where(zz>=zf,sf,sr))*(1-bump)
f=np.concatenate([[0],np.cumsum((slope[1:]+slope[:-1])/2)*dz]); fz=lambda z: np.interp(z,zz,f)
m0=(fz(zf)+fz(zr))/2; zq=fz(X[:,2])-m0; zF=fz(zf)-m0; zR=fz(zr)-m0
sxF=sxR=(WF/2)/np.abs(X[body,0]-xc).max()   # one width scale for the whole car: its widest point below the mirrors is 1.410 m
sxv=np.full(len(X),sxF)
Q=np.stack([(X[:,0]-xc)*sxv,X[:,1]*sy,zq],1); sx=(sxF+sxR)/2
print('scales: x %.4f | y %.4f | z wheel zones %.4f, between axles %.4f, front overhang %.4f, rear overhang %.4f'%(sxF,sy,s0,sm,sf,sr))
np.save('work/X1.npy',Q); np.save('work/body.npy',body); np.save('work/sxv.npy',sxv)
np.save('work/fitinfo.npy',dict(sxF=sxF,sxR=sxR,s0=s0,sx=sx,sy=sy,sm=sm,so=sf,sr=sr,zf=zF,zr=zR,xc=xc),allow_pickle=True)
print('measured: length %.4f (bumper to bumper %.4f) | height %.4f | width overall (mirrors) %.4f'%(Q[:,2].max()-Q[:,2].min(),Q[Q[:,1]>0.25,2].max()-Q[Q[:,1]>0.25,2].min(),Q[:,1].max(),Q[:,0].max()-Q[:,0].min()))
b=body
for nm,m in (('front wings',Q[:,2]>0.6),('doors',(Q[:,2]>-0.3)&(Q[:,2]<0.4)),('rear wings',Q[:,2]<-0.6),('all',Q[:,2]>-9)):
    print('  body width at',nm,'%.4f'%(Q[b&m,0].max()-Q[b&m,0].min()))
print('axles z: front %.4f rear %.4f wheelbase %.4f | front overhang %.4f | rear overhang %.4f'%(zF,zR,zF-zR,Q[:,2].max()-zF,zR-Q[:,2].min()))
for k,v in wh.items(): print(k,'wheel after fit: centre y %.4f r(y) %.4f r(z) %.4f  tread centre x %.4f'%(v[1]*sy,v[2]*sy,v[2]*s0,(v[3]+v[4])/2*sxF))
