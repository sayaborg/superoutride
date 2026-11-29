"""Jeep Wrangler 1987 (YJ, four-cylinder, five-speed manual, bikini top): size the model to AMC's "Technical Specifications 1987 Wrangler" (press kit of 13 May 1986).
Metres; origin on the road, mid-wheelbase, centre line. Wheelbase 2,373, front overhang 607, treads 1,473 and 1,473, width 1,676, height of the open body 1,744 mm, tyres P215/75R15.
The sheet's length (3,862 mm) and rear overhang (882 mm) run to the spare tyre on the tailgate; K's model carries none, so the rear overhang is the model's own at the width's scale (an estimate).
The height: the sheet's open body, 1,744 mm, is taken for the top of the bikini top (an estimate: the cloth lies on the windscreen's frame and the roll bar)."""
import sys; sys.path.insert(0,'tools')
import numpy as np
WB=2.373; OFRONT=0.607
WID=1.676
RT=0.35175                                        # P215/75R15: 381 + 2 x 0.75 x 215 = 703.5 mm across
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']
wh=np.load('work/wheels0.npy',allow_pickle=True).item()
body0=(X[:,1]<0.29)   # below the mirrors: the body with its flares, bumpers and tyres
for k in wh:
    cz,cy,r=wh[k][:3]; body0&=~((np.hypot(X[:,2]-cz,X[:,1]-cy)<1.04*r)&(np.abs(X[:,0])>0.14))   # not the tyres (they stand a little outside the flares, on the real car too)
body=body0
xc=(X[body,0].max()+X[body,0].min())/2
print('centre-line offset of the body (model units)',xc,'| widest point of the body without tyres and mirrors: half-widths L %.4f R %.4f at y %.3f / %.3f'%(X[body,0].max(),-X[body,0].min(),X[body][X[body,0].argmax(),1],X[body][X[body,0].argmin(),1]))
OAH=1.744                                         # the top of the bikini top (see above)
bump=np.zeros(len(X),bool)
roof=X[~bump,1].max(); sy=OAH/roof; print('roof: highest point %.4f, of all %.4f (model units)'%(roof,X[:,1].max()))
rm=np.mean([wh[k][2] for k in ('FL','FR','RL','RR')]); print('height scale %.4f (the tyres alone would give %.4f; the model\'s tyres come out %.4f m in radius before the wheel step)'%(sy,RT/rm,rm*sy))
zf=(wh['FL'][0]+wh['FR'][0])/2; zr=(wh['RL'][0]+wh['RR'][0])/2
zrear=X[:,2].min(); zfront=X[:,2].max()
sx0=WID/(X[body,0].max()-X[body,0].min()); OF=OFRONT; OR=sx0*(zr-zrear)   # front overhang from the sheet; rear overhang the model's own at the width's scale
print('overhangs taken: front %.4f rear %.4f'%(OF,OR))
hz,t=0.11,0.030; s0=(OF+WB+OR)/(zfront-zrear)
zz=np.linspace(X[:,2].min(),X[:,2].max(),40001); dz=zz[1]-zz[0]
bmp=np.zeros_like(zz)
for c in (zf,zr):
    d=np.abs(zz-c); bmp=np.maximum(bmp,np.where(d<=hz,1.0,np.where(d>=hz+t,0.0,0.5+0.5*np.cos(np.pi*(d-hz)/t))))
mid=(zz>zr)&(zz<zf); fr=(zz>=zf)&(zz<=zfront); rr=(zz<=zr)&(zz>=zrear)
sm=(WB-s0*bmp[mid].sum()*dz)/((1-bmp[mid]).sum()*dz)
sf=(OF-s0*bmp[fr].sum()*dz)/((1-bmp[fr]).sum()*dz)
sr=(OR-s0*bmp[rr].sum()*dz)/((1-bmp[rr]).sum()*dz)
slope=s0*bmp+np.where(mid,sm,np.where(zz>=zf,sf,sr))*(1-bmp)
f=np.concatenate([[0],np.cumsum((slope[1:]+slope[:-1])/2)*dz]); fz=lambda z: np.interp(z,zz,f)
m0=(fz(zf)+fz(zr))/2; zq=fz(X[:,2])-m0; zF=fz(zf)-m0; zR=fz(zr)-m0
sxF=sxR=(WID/2)/np.abs(X[body,0]-xc).max()   # one width scale for the whole car: across the flares 1.676 m
sxv=np.full(len(X),sxF)
Q=np.stack([(X[:,0]-xc)*sxv,X[:,1]*sy,zq],1); sx=(sxF+sxR)/2
print('scales: x %.4f | y %.4f | z wheel zones %.4f, between axles %.4f, front overhang %.4f, rear overhang %.4f'%(sxF,sy,s0,sm,sf,sr))
np.save('work/X1.npy',Q); np.save('work/body.npy',body); np.save('work/sxv.npy',sxv)
np.save('work/fitinfo.npy',dict(sxF=sxF,sxR=sxR,s0=s0,sx=sx,sy=sy,sm=sm,so=sf,sr=sr,zf=zF,zr=zR,xc=xc),allow_pickle=True)
print('measured: length %.4f | height %.4f (roof %.4f) | width overall (mirrors) %.4f'%(Q[:,2].max()-Q[:,2].min(),Q[:,1].max(),Q[~bump,1].max(),Q[:,0].max()-Q[:,0].min()))
b=body
for nm,m in (('front flares',Q[:,2]>0.8),('doors',(Q[:,2]>-0.4)&(Q[:,2]<0.5)),('rear flares',Q[:,2]<-0.8),('all',Q[:,2]>-9)):
    print('  body width at',nm,'%.4f'%(Q[b&m,0].max()-Q[b&m,0].min()))
print('axles z: front %.4f rear %.4f wheelbase %.4f | front overhang %.4f | rear overhang %.4f'%(zF,zR,zF-zR,Q[:,2].max()-zF,zR-Q[:,2].min()))
for k,v in wh.items(): print(k,'wheel after fit: centre y %.4f r(y) %.4f r(z) %.4f  tread centre x %.4f'%(v[1]*sy,v[2]*sy,v[2]*s0,(v[3]+v[4])/2*sxF))
