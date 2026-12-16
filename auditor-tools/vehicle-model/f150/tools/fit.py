import sys; sys.path.insert(0,'tools')
import numpy as np
W,H,WB,OF,OR=2.011,1.819,3.378,0.806,1.267      # body width, height, wheelbase, front overhang (bumper), rear overhang (box end)
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']
wh=np.load('work/wheels0.npy',allow_pickle=True).item()
blue=(Cw[:,2]>150)&(Cw[:,2]-Cw[:,0]>60)
body=blue&(np.abs(X[:,0])<0.19)
xc=(X[body,0].max()+X[body,0].min())/2; half=(X[body,0].max()-X[body,0].min())/2
print('centre-line offset of the painted body (model units)',xc)
sx=(W/2)/half; sy=H/X[:,1].max()
zf=(wh['FL'][0]+wh['FR'][0])/2; zr=(wh['RL'][0]+wh['RR'][0])/2
zfront=X[:,2].max(); zbox=X[body&(X[:,1]>0.15),2].min()
hz,t=0.085,0.030; s0=(OF+WB+OR)/(zfront-zbox)
zz=np.linspace(X[:,2].min(),X[:,2].max(),40001); dz=zz[1]-zz[0]
bump=np.zeros_like(zz)
for c in (zf,zr):
    d=np.abs(zz-c); bump=np.maximum(bump,np.where(d<=hz,1.0,np.where(d>=hz+t,0.0,0.5+0.5*np.cos(np.pi*(d-hz)/t))))
mid=(zz>zr)&(zz<zf); fr=zz>=zf; rr=(zz<=zr)&(zz>=zbox); rb=zz<zbox
sm=(WB-s0*bump[mid].sum()*dz)/((1-bump[mid]).sum()*dz)
sf=(OF-s0*bump[fr].sum()*dz)/((1-bump[fr]).sum()*dz)
sr=(OR-s0*bump[rr].sum()*dz)/((1-bump[rr]).sum()*dz)
slope=s0*bump+np.where(mid,sm,np.where(fr,sf,np.where(rb,s0,sr)))*(1-bump)
f=np.concatenate([[0],np.cumsum((slope[1:]+slope[:-1])/2)*dz])
fz=lambda z: np.interp(z,zz,f)
m0=(fz(zf)+fz(zr))/2
Q=np.stack([(X[:,0]-xc)*sx,X[:,1]*sy,fz(X[:,2])-m0],1)
print('scales: x %.4f  y %.4f  z in wheel zones %.4f, between axles %.4f, front overhang %.4f, rear overhang %.4f'%(sx,sy,s0,sm,sf,sr))
np.save('work/X1.npy',Q); np.save('work/body.npy',body)
np.save('work/fitinfo.npy',dict(s0=s0,sx=sx,sy=sy,sm=sm,so=sf,sr=sr,zf=fz(zf)-m0,zr=fz(zr)-m0,xc=xc),allow_pickle=True)
print('measured: length with rear bumper %.4f | front bumper to box end %.4f | height %.4f | width with mirrors %.4f'%(Q[:,2].max()-Q[:,2].min(),Q[:,2].max()-Q[body&(X[:,1]>0.15),2].min(),Q[:,1].max(),Q[:,0].max()-Q[:,0].min()))
b=body
for nm,m in (('front fenders',Q[:,2]>1.2),('cab',(Q[:,2]>-0.2)&(Q[:,2]<0.9)),('box',Q[:,2]<-0.5)):
    print('painted width at',nm,'%.4f'%(Q[b&m,0].max()-Q[b&m,0].min()))
nm=np.abs(X[:,0])<0.19
print('width without mirrors %.4f (bumpers included)'%(Q[nm,0].max()-Q[nm,0].min()))
print('axles z: front %.4f rear %.4f wheelbase %.4f | front overhang %.4f | rear: box end %.4f, bumper %.4f'%(fz(zf)-m0,fz(zr)-m0,fz(zf)-fz(zr),Q[:,2].max()-(fz(zf)-m0),(fz(zr)-m0)-Q[body&(X[:,1]>0.15),2].min(),(fz(zr)-m0)-Q[:,2].min()))
for k,v in wh.items(): print(k,'wheel after fit: centre y %.4f r(y) %.4f r(z) %.4f  x %.4f..%.4f'%(v[1]*sy,v[2]*sy,v[2]*s0,(v[3]-xc*(1 if k[1]=='L' else -1))*sx,(v[4]-xc*(1 if k[1]=='L' else -1))*sx))
