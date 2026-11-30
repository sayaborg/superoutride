"""Ford LTD Country Squire 1979 (United States, 5.0 L V8, automatic): size the model to Ford's 1979 LTD catalogue (164 8/78, page 16, the WAGON row).
Metres; origin on the road, mid-wheelbase, centre line. Length 214.7 in (5.453 m), width 79.3 in (2.014 m), height 56.8 in (1.443 m), wheelbase 114.4 in (2.906 m), treads 62.2 and 62.0 in (1.580 and 1.575 m).
Tyres GR78-14, taken as 685 mm across and 215 mm wide (secondary and an estimate).
The height is taken to the roof's panel: the luggage rack (an option in the catalogue) stands above it."""
import sys; sys.path.insert(0,'tools')
import numpy as np
WB=2.906; LEN=5.453
WF,WR=2.014,2.014
RT=0.3425                                         # GR78-14 taken as 685 mm across
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']
wh=np.load('work/wheels0.npy',allow_pickle=True).item()
r_,g_,b_=Cw[:,0],Cw[:,1],Cw[:,2]
yel=(r_>170)&(g_>150)&(b_>70)&(b_<0.80*r_)&(r_-b_>45); wood=(r_>60)&(r_<170)&(g_<0.72*r_)&(b_<0.5*r_)&(g_>0.3*r_)
body=(yel|wood)&(np.abs(X[:,0])<0.19)   # the painted body and its wood panels (not the mirrors, not the bumpers)
xc=(X[body,0].max()+X[body,0].min())/2
print('centre-line offset of the body (model units)',xc)
OAH=1.443                                         # overall height: the roof's panel (the highest yellow vertex), not the rack
bump=~yel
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
sxF=sxR=(WF/2)/np.abs(X[body,0]-xc).max()   # one width scale for the whole car: the body's widest point is 2.014 m
sxv=np.full(len(X),sxF)
Q=np.stack([(X[:,0]-xc)*sxv,X[:,1]*sy,zq],1); sx=(sxF+sxR)/2
print('scales: x %.4f | y %.4f | z wheel zones %.4f, between axles %.4f, front overhang %.4f, rear overhang %.4f'%(sxF,sy,s0,sm,sf,sr))
np.save('work/X1.npy',Q); np.save('work/body.npy',body); np.save('work/sxv.npy',sxv)
np.save('work/fitinfo.npy',dict(sxF=sxF,sxR=sxR,s0=s0,sx=sx,sy=sy,sm=sm,so=sf,sr=sr,zf=zF,zr=zR,xc=xc),allow_pickle=True)
print('measured: length %.4f | height %.4f (roof %.4f) | width overall (mirrors) %.4f'%(Q[:,2].max()-Q[:,2].min(),Q[:,1].max(),Q[~bump,1].max(),Q[:,0].max()-Q[:,0].min()))
b=body
for nm,m in (('front wings',Q[:,2]>1.2),('doors',(Q[:,2]>-0.6)&(Q[:,2]<0.8)),('rear wings',Q[:,2]<-1.0),('all',Q[:,2]>-9)):
    print('  body width at',nm,'%.4f'%(Q[b&m,0].max()-Q[b&m,0].min()))
print('axles z: front %.4f rear %.4f wheelbase %.4f | front overhang %.4f | rear overhang %.4f'%(zF,zR,zF-zR,Q[:,2].max()-zF,zR-Q[:,2].min()))
for k,v in wh.items(): print(k,'wheel after fit: centre y %.4f r(y) %.4f r(z) %.4f  tread centre x %.4f'%(v[1]*sy,v[2]*sy,v[2]*s0,(v[3]+v[4])/2*sxF))
