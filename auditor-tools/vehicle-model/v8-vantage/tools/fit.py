"""Aston Martin V8 Vantage 1987 (X-Pack): size the model.
Metres; origin on the road, mid-wheelbase, centre line.
Length 4,667, height 1,327, wheelbase 2,610 mm: Aston Martin Lagonda's 1980 brochure, page 8 (the V8 saloon; the Vantage
"as for standard car except" engine, fuel, gearbox, tyres, lamps and the front spoiler), the X-Pack's body being the same.
Width 1,892 over the wheel arches (flared from 1983, the X-Pack's too), treads 1,554 and 1,586 mm, tyres 255/50VR16:
astonmartins.com's record of the X-Pack (secondary). The 1980 brochure's width, 1,829 mm, is the body's without the
flares: the doors are measured against it."""
import sys; sys.path.insert(0,'tools')
import numpy as np
WB=2.610; LEN=4.667
WF,WR=1.892,1.892
RT=0.3307                                          # 255/50R16: 406.4 + 2 x 0.50 x 255 = 661.4 mm across
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']
wh=np.load('work/wheels0.npy',allow_pickle=True).item()
r_,g_,b_=Cw[:,0],Cw[:,1],Cw[:,2]; lum_=Cw.mean(1); body=(g_>1.3*r_)&(g_>40)&(lum_<140)&(b_<1.1*g_)&~((X[:,1]>0.19)&(X[:,2]>0.025)&(X[:,2]<0.075)&(np.abs(X[:,0])>0.196))   # the painted body's green, not the door mirrors
xc=(X[body,0].max()+X[body,0].min())/2
print('centre-line offset of the body (model units)',xc)
OAH=1.327                                         # overall height: the roof (the 1980 brochure)
bump=np.zeros(len(X),bool)
roof=X[~bump,1].max(); sy=OAH/roof; print('roof: highest point %.4f, of all %.4f (model units)'%(roof,X[:,1].max()))
rm=np.mean([wh[k][2] for k in ('FL','FR','RL','RR')]); print('height scale %.4f (the tyres alone would give %.4f; the model\'s tyres come out %.4f m in radius before the wheel step)'%(sy,RT/rm,rm*sy))
zf=(wh['FL'][0]+wh['FR'][0])/2; zr=(wh['RL'][0]+wh['RR'][0])/2
zrear=X[:,2].min(); zfront=X[:,2].max()
OF=(LEN-WB)*(zfront-zf)/((zfront-zf)+(zr-zrear)); OR=LEN-WB-OF   # the overhangs keep the model's own share (the catalogue gives none)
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
sxF=sxR=(WF/2)/np.abs(X[body,0]-xc).max()   # one width scale for the whole car: the painted body's widest point, over the arches
sxv=np.full(len(X),sxF)
Q=np.stack([(X[:,0]-xc)*sxv,X[:,1]*sy,zq],1); sx=(sxF+sxR)/2
print('scales: x %.4f | y %.4f | z wheel zones %.4f, between axles %.4f, front overhang %.4f, rear overhang %.4f'%(sxF,sy,s0,sm,sf,sr))
np.save('work/X1.npy',Q); np.save('work/body.npy',body); np.save('work/sxv.npy',sxv)
np.save('work/fitinfo.npy',dict(sxF=sxF,sxR=sxR,s0=s0,sx=sx,sy=sy,sm=sm,so=sf,sr=sr,zf=zF,zr=zR,xc=xc),allow_pickle=True)
print('measured: length %.4f | height %.4f (roof %.4f) | width overall (mirrors) %.4f'%(Q[:,2].max()-Q[:,2].min(),Q[:,1].max(),Q[~bump,1].max(),Q[:,0].max()-Q[:,0].min()))
b=body
for nm,m in (('front wings',Q[:,2]>1.0),('doors',(Q[:,2]>-0.6)&(Q[:,2]<0.6)),('rear wings',Q[:,2]<-1.0),('all',Q[:,2]>-9)):
    print('  body width at',nm,'%.4f'%(Q[b&m,0].max()-Q[b&m,0].min()))
print('axles z: front %.4f rear %.4f wheelbase %.4f | front overhang %.4f | rear overhang %.4f'%(zF,zR,zF-zR,Q[:,2].max()-zF,zR-Q[:,2].min()))
for k,v in wh.items(): print(k,'wheel after fit: centre y %.4f r(y) %.4f r(z) %.4f  tread centre x %.4f'%(v[1]*sy,v[2]*sy,v[2]*s0,(v[3]+v[4])/2*sxF))
