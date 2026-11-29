"""F-700: size the model. The chassis with the cab takes one map, the van body another; the two meet under the body's floor.
All targets in metres; origin on the road, mid-wheelbase, centre line; +z forward, +x left."""
import sys; sys.path.insert(0,'tools')
import numpy as np
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']; J=w['J']; n=len(X); x,y,z=X.T; lum=Cw.mean(1)
wh=np.load('work/wheels0.npy',allow_pickle=True).item()
# ---- real truck
WB=4.343                     # 171 in (Purple Wave EA2806)
BA=0.838; AB=1.753           # bumper to front axle 33 in, front axle to back of cab 69 in (CCJ Oct 1980: BBC 102, WB - CA = 69)
GAP=0.100                    # cab to body (auditor)
BL,BW,BH=4.410,2.438,2.169   # Morgan GVSD79 14 ft x 96 in: K, A, C
BY0=1.099+0.102              # frame top (1987 F-700, unconfirmed) + 4 in long sill
CABW=2.007                   # F-series cab 79 in (borrowed)
TD=1.019                     # 9.00-20 overall diameter 40.1 in (estimate)
# ---- model (model units)
zF=(wh['FL'][0]+wh['FR'][0])/2; zR=(wh['RL'][0]+wh['RR'][0])/2; r0=np.mean([v[2] for v in wh.values()])
zfront=z.max(); zcab=0.1310; zbf=0.1290; zbw=0.1310; zbr=-0.4780; zrg=-0.3800
yb0,yb1=0.1369,0.3904
_b=(Cw.min(1)>165)&(np.abs(x)>0.172)&(y>0.2)&(y<0.3)&(z<0.1)&(z>-0.45); bxh=(np.percentile(x[_b&(x>0)],50)-np.percentile(x[_b&(x<0)],50))/2
sx=(BW/2)/bxh; sy=(TD/2)/r0; s0=sy
print('model: wheelbase %.4f tyre r %.4f | scales: x %.4f (cab width would be %.3f) y chassis %.4f'%(zF-zR,r0,sx,0.2928*sx,sy))
# ---- chassis z map
hz,t=0.070,0.010
zz=np.linspace(z.min()-0.01,z.max()+0.01,60001); dz=zz[1]-zz[0]
bump=np.zeros_like(zz)
for c in (zF,zR):
    d=np.abs(zz-c); bump=np.maximum(bump,np.where(d<=hz,1.0,np.where(d>=hz+t,0.0,0.5+0.5*np.cos(np.pi*(d-hz)/t))))
ZR_=-(WB/2); ZBF=WB/2-AB-GAP; ZBR=ZBF-BL
segs=[('front overhang',zF,zfront+1e-9,BA),('front axle to cab back',zcab,zF,AB),('cab to body',zbf,zcab,GAP),
      ('body front to rear axle',zR,zbf,WB-AB-GAP),('rear axle to the rear group',zrg,zR,None),('rear group',zz[0],zrg,None)]
slope=np.zeros_like(zz); info={}
rg_len=(zrg-zbr)*s0; e_len=(ZR_-ZBR)-rg_len
for nm,a,b,L in segs:
    m=(zz>=a)&(zz<b)
    if nm=='rear group': slope[m]=s0; info[nm]=s0; continue
    if nm=='rear axle to the rear group': L=e_len
    if nm=='cab to body': slope[m]=L/(b-a); info[nm]=L/(b-a); continue
    s=(L-s0*bump[m].sum()*dz)/((1-bump[m]).sum()*dz); slope[m]=s0*bump[m]+s*(1-bump[m]); info[nm]=s
f=np.concatenate([[0],np.cumsum((slope[1:]+slope[:-1])/2)*dz]); fz=lambda q: np.interp(q,zz,f)
m0=(fz(zF)+fz(zR))/2
for k,v in info.items(): print('  chassis z scale, %-28s %.3f'%(k,v))
Zc=fz(z)-m0; Yc=y*sy
# ---- body map
sbz=BL/(zbw-zbr); sby=BH/(yb1-yb0)
Zb=ZBF+(z-zbw)*sbz; Yb=BY0+(y-yb0)*sby
print('  body: z scale %.3f, y scale %.3f, floor line %.3f, roof %.3f'%(sbz,sby,BY0,BY0+BH))
# ---- which map
fn=np.cross(X[J[:,1]]-X[J[:,0]],X[J[:,2]]-X[J[:,0]]); N=np.zeros_like(X)
for i in range(3): np.add.at(N,J[:,i],fn)
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-20
ramp=lambda a,lo,hi: np.clip((a-lo)/(hi-lo),0,1)
wy=ramp(y,0.127,yb0); wy=wy*wy*(3-2*wy)
ahead=z>0.136; zone=(z>=0.126)&(z<=0.136)
wz=np.where(ahead,0.0,np.where(zone,(N[:,2]>0).astype(float),1.0))
wz=np.where((y>0.32)&(z<0.134),1.0,wz)
wb=wy*wz
# the rear tyres stay with the chassis
for k in ('RL','RR'):
    cz,cy,r=wh[k][:3]; rho=np.hypot(z-cz,y-cy); tyre=(lum<70)&(np.abs(x)>0.085)&(np.abs(x)<0.176)
    wb=np.where(tyre,wb*ramp(rho,r+0.001,r+0.004),wb)
# width: the body keeps one scale; the chassis runs linearly from the rear axle (body scale) to the front axle (front track 2.000 m, TTI 1986 F700)
bs0=(Cw.min(1)>165)&(np.abs(x)>0.172)&(y>0.2)&(y<0.3)&(z<0.1)&(z>-0.45)
xc=(np.percentile(x[bs0&(x>0)],50)+np.percentile(x[bs0&(x<0)],50))/2
fc=[(wh[k][3][0][0]+wh[k][3][-1][1])/2 for k in ('FL','FR')]; trk0=(fc[0]+fc[1])
sxF=2.000/trk0; tt=np.clip((Zc-(fz(zR)-m0))/(fz(zF)-fz(zR)),0,1); sxc=sx+(sxF-sx)*tt
print('  centre line of the body sides at x %.5f (model units) | front track at the body scale %.4f -> x scale at the front axle %.4f (%.4f of the body scale)'%(xc,trk0*sx,sxF,sxF/sx))
Q=np.stack([(x-xc)*(sxc+(sx-sxc)*wb),Yc+(Yb-Yc)*wb,Zc+(Zb-Zc)*wb],1)
np.save('work/X1.npy',Q); np.save('work/wbody.npy',wb)
np.save('work/fitinfo.npy',dict(xc=xc,sxF=sxF,sx=sx,sy=sy,s0=s0,zf=fz(zF)-m0,zr=fz(zR)-m0,sbz=sbz,sby=sby,ZBF=ZBF,ZBR=ZBR,BY0=BY0),allow_pickle=True)
# ---- report, measured on the result
white=Cw.min(1)>165; red=(Cw[:,0]>150)&(Cw[:,1]<70)&(Cw[:,2]<70)
print('measured: length %.4f | height %.4f | width with mirrors %.4f'%(Q[:,2].max()-Q[:,2].min(),Q[:,1].max(),Q[:,0].max()-Q[:,0].min()))
print('  axles z %+.4f %+.4f wheelbase %.4f | front end %+.4f (overhang %.4f) | rear end %+.4f'%(fz(zF)-m0,fz(zR)-m0,fz(zF)-fz(zR),Q[:,2].max(),Q[:,2].max()-(fz(zF)-m0),Q[:,2].min()))
bs=(wb>0.999)&white&(np.abs(x)>0.172)&(y>0.2)&(y<0.3)
print('  body side skin: width %.4f | z %.4f..%.4f'%(2*np.percentile(np.abs(Q[bs,0]),99),Q[bs,2].min(),Q[bs,2].max()))
rf=(wb>0.999)&(np.abs(x)<0.15)&(y>0.16)&(y<0.37)&(z<-0.47); print('  body rear face z median %.4f | body front wall z %.4f | body length %.4f'%(np.median(Q[rf,2]),ZBF,ZBF-np.median(Q[rf,2])))
cb=red&(np.abs(x)<0.14)&(y>0.2)&(y<0.3)&(np.abs(z-0.131)<0.002); print('  cab back z %.4f | gap to the body %.4f | bumper to cab back %.4f'%(np.median(Q[cb,2]),np.median(Q[cb,2])-ZBF,Q[:,2].max()-np.median(Q[cb,2])))
cr=red&(z>0.14)&(z<0.28); print('  cab: roof %.4f (paint, 99.9%%) | width at the doors %.4f | fenders %.4f'%(np.percentile(Q[cr,1],99.9),2*np.percentile(np.abs(Q[cr&(y>0.2)&(y<0.3),0]),99.5),2*np.percentile(np.abs(Q[red&(z>0.25),0]),99.9)))
print('  body roof %.4f | side skin lowest %.4f'%(Q[wb>0.999,1].max(),np.percentile(Q[bs|((wb>0.99)&white&(np.abs(x)>0.172)),1],0.5)))
# triangles torn between cab and body
tb=wb[J]; torn=(tb.max(1)-tb.min(1)>0.5)&(z[J].min(1)>0.12)&(y[J].min(1)>yb0)
e=np.linalg.norm(Q[J[:,0]]-Q[J[:,1]],axis=1)
print('  triangles spanning cab and body: %d (longest edge %.3f m)'%(torn.sum(), e[torn].max() if torn.any() else 0)); np.save('work/torn.npy',torn)
