"""Pontiac Firebird Trans Am 1979 (United States, T/A 6.6, four-speed, WS6): size the model.
Metres; origin on the road, mid-wheelbase, centre line. Length 5,032, width 1,854, wheelbase 2,748, treads 1,557 and 1,524 mm, tyres 225/70R15: Pontiac's 1979 Buyer's Guide, Firebird page.
Height 49.3 in (1,252 mm) is from secondary sources."""
import sys; sys.path.insert(0,'tools')
import numpy as np
WB=2.748; LEN=5.032
WF,WR=1.854,1.854
RT=0.348                                         # GR78-14 taken as 685 mm across
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']
wh=np.load('work/wheels0.npy',allow_pickle=True).item()
r_,g_,b_=Cw[:,0],Cw[:,1],Cw[:,2]
lum=Cw.mean(1); grn=(g_>1.2*r_)&(lum>28)&(lum<120)
mirror=(X[:,1]>0.185)&(np.abs(X[:,0])>0.185)
body=grn&~mirror   # the painted body (not the mirrors)
xc=(X[body,0].max()+X[body,0].min())/2
print('centre-line offset of the body (model units)',xc)
OAH=1.2522                                         # overall height: the roof's panel (the highest yellow vertex), not the rack
bump=~grn
roof=X[~bump,1].max(); sy0=OAH/roof
# K's model stands too tall for its length, and unevenly: sized by the roof alone its wheel arches come out 0.63 m up, under the top of a true 225/70R15 (0.696 m).
# So the height is mapped in two parts: up to the top of the arches (0.148 in the model's units) by the tyres' own scale, above it by one scale that puts the roof at 1,252 mm; the change is spread over 0.012.
rm0=np.mean([wh[k][2] for k in ('FL','FR','RL','RR')]); sy=RT/rm0; KNEE,HB=0.154,0.006
yy=np.linspace(0,X[:,1].max()+1e-6,20001); dy=yy[1]-yy[0]; tt=np.clip((yy-(KNEE-HB))/(2*HB),0,1); tt=tt*tt*(3-2*tt)
lo=np.concatenate([[0],np.cumsum(((1-tt)[1:]+(1-tt)[:-1])/2)*dy]); hi=np.concatenate([[0],np.cumsum((tt[1:]+tt[:-1])/2)*dy])
syU=(OAH-sy*np.interp(roof,yy,lo))/np.interp(roof,yy,hi); fy=lambda v: sy*np.interp(v,yy,lo)+syU*np.interp(v,yy,hi)
print('height: by the roof alone %.4f; taken: %.4f up to the arches, %.4f above'%(sy0,sy,syU)); print('roof: highest point %.4f, of all %.4f (model units)'%(roof,X[:,1].max()))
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
Q=np.stack([(X[:,0]-xc)*sxv,fy(X[:,1]),zq],1); sx=(sxF+sxR)/2
print('scales: x %.4f | y %.4f | z wheel zones %.4f, between axles %.4f, front overhang %.4f, rear overhang %.4f'%(sxF,sy,s0,sm,sf,sr))
np.save('work/X1.npy',Q); np.save('work/body.npy',body); np.save('work/sxv.npy',sxv)
np.save('work/fitinfo.npy',dict(sxF=sxF,sxR=sxR,s0=s0,sx=sx,sy=sy,syU=syU,knee=KNEE,sm=sm,so=sf,sr=sr,zf=zF,zr=zR,xc=xc),allow_pickle=True)
print('measured: length %.4f | height %.4f (roof %.4f) | width overall (mirrors) %.4f'%(Q[:,2].max()-Q[:,2].min(),Q[:,1].max(),Q[~bump,1].max(),Q[:,0].max()-Q[:,0].min()))
b=body
for nm,m in (('front wings',Q[:,2]>1.0),('doors',(Q[:,2]>-0.6)&(Q[:,2]<0.8)),('rear wings',Q[:,2]<-1.0),('all',Q[:,2]>-9)):
    print('  body width at',nm,'%.4f'%(Q[b&m,0].max()-Q[b&m,0].min()))
print('axles z: front %.4f rear %.4f wheelbase %.4f | front overhang %.4f | rear overhang %.4f'%(zF,zR,zF-zR,Q[:,2].max()-zF,zR-Q[:,2].min()))
for k,v in wh.items(): print(k,'wheel after fit: centre y %.4f r(y) %.4f r(z) %.4f  tread centre x %.4f'%(v[1]*sy,v[2]*sy,v[2]*s0,(v[3]+v[4])/2*sxF))
