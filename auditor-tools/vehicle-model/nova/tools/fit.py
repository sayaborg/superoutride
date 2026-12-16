"""Nova 1975 4-door: size the model to GM's 1975 Vehicle Information Kit. Metres; origin on the road, mid-wheelbase, centre line."""
import sys; sys.path.insert(0,'tools')
import numpy as np
W,H,WB,OF,OR=1.8339,1.3614,2.8194,0.8611,1.3157   # GM 1975: W103 72.2, H101 53.6 (4-door), L101 111.0, L104 33.9, L105 51.8 in
WF,WR=1.8339,1.7907                               # W106 front fender 72.2 in, W107 rear fender 70.5 in
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']
wh=np.load('work/wheels0.npy',allow_pickle=True).item()
body=(Cw[:,0]>150)&(Cw[:,0]-Cw[:,1]>90)&(Cw[:,0]-Cw[:,2]>90)&(X[:,1]>0.035)
xc=(X[body,0].max()+X[body,0].min())/2
print('centre-line offset of the painted body (model units)',xc)
sy=H/X[:,1].max()
zf=(wh['FL'][0]+wh['FR'][0])/2; zr=(wh['RL'][0]+wh['RR'][0])/2
zfront=X[:,2].max(); zrear=X[:,2].min()
hz,t=0.085,0.030; s0=(OF+WB+OR)/(zfront-zrear)
zz=np.linspace(zrear,zfront,40001); dz=zz[1]-zz[0]
bump=np.zeros_like(zz)
for c in (zf,zr):
    d=np.abs(zz-c); bump=np.maximum(bump,np.where(d<=hz,1.0,np.where(d>=hz+t,0.0,0.5+0.5*np.cos(np.pi*(d-hz)/t))))
mid=(zz>zr)&(zz<zf); fr=zz>=zf; rr=zz<=zr
sm=(WB-s0*bump[mid].sum()*dz)/((1-bump[mid]).sum()*dz)
sf=(OF-s0*bump[fr].sum()*dz)/((1-bump[fr]).sum()*dz)
sr=(OR-s0*bump[rr].sum()*dz)/((1-bump[rr]).sum()*dz)
slope=s0*bump+np.where(mid,sm,np.where(fr,sf,sr))*(1-bump)
f=np.concatenate([[0],np.cumsum((slope[1:]+slope[:-1])/2)*dz]); fz=lambda z: np.interp(z,zz,f)
m0=(fz(zf)+fz(zr))/2; zq=fz(X[:,2])-m0; zF=fz(zf)-m0; zR=fz(zr)-m0
hF=np.abs(X[body&(np.abs(zq-zF)<0.3),0]-xc).max(); hR=np.abs(X[body&(np.abs(zq-zR)<0.3),0]-xc).max()
sxF,sxR=(WF/2)/hF,(WR/2)/hR
sxv=sxR+(sxF-sxR)*np.clip((zq-zR)/(zF-zR),0,1)
Q=np.stack([(X[:,0]-xc)*sxv,X[:,1]*sy,zq],1); sx=(sxF+sxR)/2
print('scales: x front axle %.4f rear axle %.4f | y %.4f | z wheel zones %.4f, between axles %.4f, front overhang %.4f, rear overhang %.4f'%(sxF,sxR,sy,s0,sm,sf,sr))
np.save('work/X1.npy',Q); np.save('work/body.npy',body); np.save('work/sxv.npy',sxv)
np.save('work/fitinfo.npy',dict(sxF=sxF,sxR=sxR,s0=s0,sx=sx,sy=sy,sm=sm,so=sf,sr=sr,zf=zF,zr=zR,xc=xc),allow_pickle=True)
print('measured: length %.4f | height %.4f | width overall (mirrors) %.4f'%(Q[:,2].max()-Q[:,2].min(),Q[:,1].max(),Q[:,0].max()-Q[:,0].min()))
b=body
for nm,m in (('front fenders',Q[:,2]>1.0),('doors',(Q[:,2]>-0.5)&(Q[:,2]<0.6)),('rear fenders',Q[:,2]<-1.0),('all',Q[:,2]>-9)):
    print('  painted width at',nm,'%.4f'%(Q[b&m,0].max()-Q[b&m,0].min()))
print('axles z: front %.4f rear %.4f wheelbase %.4f | front overhang %.4f | rear overhang %.4f'%(zF,zR,zF-zR,Q[:,2].max()-zF,zR-Q[:,2].min()))
for k,v in wh.items(): print(k,'wheel after fit: centre y %.4f r(y) %.4f r(z) %.4f  tread centre x %.4f'%(v[1]*sy,v[2]*sy,v[2]*s0,(v[3]+v[4])/2*(sxF if k[0]=='F' else sxR)))
# GM check heights
lum=Cw.mean(1); bright=(Cw.min(1)>150)
ck=lambda m: (np.percentile(Q[m,1],1),np.percentile(Q[m,1],99))
fb=bright&(Q[:,2]>zF+0.70)&(Q[:,1]<0.6); rb=bright&(Q[:,2]<zR-1.15)&(Q[:,1]<0.6)
print('front bumper (bright, z>axle+0.70) y 1%%..99%%: %.3f..%.3f (GM H102 bumper to ground 0.307)'%ck(fb))
print('rear bumper y: %.3f..%.3f (GM H104 0.282)'%ck(rb))
rk=body&(np.abs(Q[:,2])<0.8); print('rocker: lowest painted y between the axles %.3f (GM 0.206 front / 0.183 rear)'%np.percentile(Q[rk,1],0.2))
cw=body&(np.abs(Q[:,0])<0.3)&(Q[:,2]>0.3)&(Q[:,2]<1.2); 
for zc in (0.5,0.6,0.7,0.8): 
    m=cw&(np.abs(Q[:,2]-zc)<0.02); print('  hood height on the centre line at z %.1f: %.3f'%(zc,Q[m,1].max()))
