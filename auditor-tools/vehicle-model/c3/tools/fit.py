import sys; sys.path.insert(0,'tools')
import numpy as np
W,H,WB,OF,OR=1.758,1.214,2.489,1.031,1.115      # GM 1970: W103 69.2, H101 47.8, L101 98.0, L104 40.6, L105 43.9 in
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']
wh=np.load('work/wheels0.npy',allow_pickle=True).item()
body=(Cw[:,0]>150)&(Cw[:,0]-Cw[:,1]>90)&(Cw[:,0]-Cw[:,2]>90)&(X[:,1]>0.035)
xc=(X[body,0].max()+X[body,0].min())/2; half=(X[body,0].max()-X[body,0].min())/2
print('centre-line offset of the painted body (model units)',xc)
sx=(W/2)/half; sy=H/X[:,1].max()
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
f=np.concatenate([[0],np.cumsum((slope[1:]+slope[:-1])/2)*dz])
fz=lambda z: np.interp(z,zz,f)
m0=(fz(zf)+fz(zr))/2
zq=fz(X[:,2])-m0; zF=fz(zf)-m0; zR=fz(zr)-m0
WF,WR=1.753,1.748                                 # GM W106 front fender 69.0 in, W107 rear fender 68.8 in
hF=np.abs(X[body&(np.abs(zq-zF)<0.3),0]-xc).max(); hR=np.abs(X[body&(np.abs(zq-zR)<0.3),0]-xc).max()
sxF,sxR=(WF/2)/hF,(WR/2)/hR
sxv=sxR+(sxF-sxR)*np.clip((zq-zR)/(zF-zR),0,1)
print('x scale: at the front axle and ahead %.4f, at the rear axle and behind %.4f, linear between'%(sxF,sxR))
Q=np.stack([(X[:,0]-xc)*sxv,X[:,1]*sy,zq],1); sx=(sxF+sxR)/2
print('scales: x %.4f  y %.4f  z in wheel zones %.4f, between axles %.4f, front overhang %.4f, rear overhang %.4f'%(sx,sy,s0,sm,sf,sr))
np.save('work/X1.npy',Q); np.save('work/body.npy',body)
np.save('work/sxv.npy',sxv); np.save('work/fitinfo.npy',dict(sxF=sxF,sxR=sxR,s0=s0,sx=sx,sy=sy,sm=sm,so=sf,sr=sr,zf=fz(zf)-m0,zr=fz(zr)-m0,xc=xc),allow_pickle=True)
print('measured: length %.4f | height %.4f | width overall %.4f'%(Q[:,2].max()-Q[:,2].min(),Q[:,1].max(),Q[:,0].max()-Q[:,0].min()))
b=body
for nm,m in (('front fenders',Q[:,2]>0.9),('doors',(Q[:,2]>-0.3)&(Q[:,2]<0.5)),('rear fenders',Q[:,2]<-0.9)):
    print('painted width at',nm,'%.4f'%(Q[b&m,0].max()-Q[b&m,0].min()))
print('axles z: front %.4f rear %.4f wheelbase %.4f | front overhang %.4f | rear overhang %.4f'%(fz(zf)-m0,fz(zr)-m0,fz(zf)-fz(zr),Q[:,2].max()-(fz(zf)-m0),(fz(zr)-m0)-Q[:,2].min()))
for k,v in wh.items(): print(k,'wheel after fit: centre y %.4f r(y) %.4f r(z) %.4f  x %.4f..%.4f'%(v[1]*sy,v[2]*sy,v[2]*s0,v[3]*(sxF if k[0]=='F' else sxR),v[4]*(sxF if k[0]=='F' else sxR)))
# GM check heights (in): front bumper 20.3, rear bumper 19.3, headlamp 25.4, tail lamp 27.1, rocker 7.3/7.1, hood at rear 26.6?
