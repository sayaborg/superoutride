"""Ford Cargo CF6000 1986 (US), 153 in wheelbase, 16 ft van body: size K's model. As for the F-700: the chassis with the cab takes one map,
the van body another; the two meet under the body's floor. Metres; origin on the road, mid-wheelbase, centre line; +z forward, +x left."""
import sys; sys.path.insert(0,'tools')
import numpy as np
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']; J=w['J']; n=len(X); x,y,z=X.T; lum=Cw.mean(1)
wh=np.load('work/wheels0.npy',allow_pickle=True).item()
# ---- real truck (Ford's 1986 Cargo catalogue, p. 18, unless said)
WB=153*0.0254                # 3.8862 (K 2026-11-30: the truck is made short enough for the 4 m vehicle reach bound; with a 16 ft body its rear end stands 0.04 m ahead of the frame's end)
BA=52.7*0.0254               # bumper to front axle: BBC 82.7 - (WB - CA) 30
AB=30*0.0254                 # front axle to the effective back of cab (WB 153 - CA 123)
GAP=0.100                    # cab (effective back) to body: as the F-700's (auditor)
BL,BW,BH=16*0.3048+0.143,2.438,2.169   # van body: 16 ft nominal (the longest whole-foot body inside the reach bound; no record of a 16 ft CF6000 was found) + 143 mm (Morgan GVSD: the 14 ft body is 4,410 mm outside), 96 in wide, 2,169 mm high (estimate from the 14 ft data)
BY0=1.201                    # the body's lower edge: as the F-700's (estimate; no frame height for the Cargo)
TD=1.019                     # 10R22.5 overall diameter (estimate, today's products)
FTR=80.4*0.0254              # front tread
REAR_IN=0.030                # the chassis' rear end stands this far behind the body's rear door face (inside the door hardware) (K: the rear bumper must not stand out)
# ---- model (model units)
zF=(wh['FL'][0]+wh['FR'][0])/2; zR=(wh['RL'][0]+wh['RR'][0])/2; r0=np.mean([v[2] for v in wh.values()])
zfront=z.max(); zbw=0.2845; zbr=-0.4640; zrg=-0.4000; zcut=0.2930
yb0,yb1=0.1100,0.3293
bs0=(Cw.min(1)>150)&(y>0.18)&(y<0.30)&(z<0.2)&(z>-0.4)
xp=np.percentile(x[bs0&(x>0.12)],50); xm=np.percentile(x[bs0&(x<-0.12)],50); xc=(xp+xm)/2; sx=BW/(xp-xm)
sy=(TD/2)/r0; s0=sy
print('model: wheelbase %.4f tyre r %.4f | scales: body x %.4f, chassis y and z %.4f'%(zF-zR,r0,sx,sy))
# ---- chassis z map
hz,t=0.070,0.010
zz=np.linspace(z.min()-0.01,z.max()+0.01,60001); dz=zz[1]-zz[0]
bump=np.zeros_like(zz)
for c in (zF,zR):
    d=np.abs(zz-c); bump=np.maximum(bump,np.where(d<=hz,1.0,np.where(d>=hz+t,0.0,0.5+0.5*np.cos(np.pi*(d-hz)/t))))
ZBF=WB/2-AB-GAP; ZBR=ZBF-BL; ZR_=-WB/2; ZEND=ZBR-REAR_IN
segs=[('front overhang',zF,zfront+1e-9,BA),('between the axles',zR,zF,WB),('rear axle to the rear group',zrg,zR,None),('rear group',zz[0],zrg,None)]
slope=np.zeros_like(zz); info={}
e_len=(ZR_-ZEND)-(zrg-z.min())*s0
for nm,a,b,L in segs:
    m=(zz>=a)&(zz<b)
    if nm=='rear group': slope[m]=s0; info[nm]=s0; continue
    if L is None: L=e_len
    s=(L-s0*bump[m].sum()*dz)/((1-bump[m]).sum()*dz); slope[m]=s0*bump[m]+s*(1-bump[m]); info[nm]=s
f=np.concatenate([[0],np.cumsum((slope[1:]+slope[:-1])/2)*dz]); fz=lambda q: np.interp(q,zz,f)
m0=(fz(zF)+fz(zR))/2
for k,v in info.items(): print('  chassis z scale, %-28s %.3f (%.2f of the tyres\' scale)'%(k,v,v/s0))
Zc=fz(z)-m0; Yc=y*sy
# ---- body map: the ends keep the chassis scale (corner posts, rails, door frame); the length and the height are taken out of / put into the middle
def pw(v,a,b,e,A,B):
    """a..b (model) -> A..B (m): e model units at each end at scale s0, the middle linear"""
    lo=a+e; hi=b-e; LO=A+e*s0; HI=B-e*s0
    return np.where(v<lo,A+(v-a)*s0,np.where(v>hi,B-(b-v)*s0,LO+(v-lo)*(HI-LO)/(hi-lo))),(HI-LO)/(hi-lo)
Zb,sbz=pw(z,zbr,zbw,0.030,ZBR,ZBF); Yb,sby=pw(y,yb0,yb1,0.020,BY0,BY0+BH)
print('  body: middle z scale %.3f (%.2f), middle y scale %.3f (%.2f), lower edge %.3f, roof %.3f, front wall %.4f, rear door face %.4f'%(sbz,sbz/s0,sby,sby/s0,BY0,BY0+BH,ZBF,ZBR))
# ---- which map
ramp=lambda a,lo,hi: np.clip((a-lo)/(hi-lo),0,1)
wy=ramp(y,0.100,yb0); wy=wy*wy*(3-2*wy)
wb=wy*(z<zcut)*(z>-0.4730)                 # behind the door hardware everything is chassis (lamp brackets, the bumper bar)
for k in ('RL','RR'):
    cz,cy,r=wh[k][:3]; rho=np.hypot(z-cz,y-cy); tyre=(lum<70)&(np.abs(x)>0.06)&(np.abs(x)<0.136)
    wb=np.where(tyre,wb*ramp(rho,r+0.001,r+0.004),wb)
# width: the body keeps one scale; the chassis runs linearly from the rear axle (body scale) to the front axle (front tread 80.4 in)
fc=[(wh[k][3][0][0]+wh[k][3][-1][1])/2 for k in ('FL','FR')]; trk0=fc[0]+fc[1]
sxF=FTR/trk0; tt=np.clip((Zc-(fz(zR)-m0))/(fz(zF)-fz(zR)),0,1); sxc=sx+(sxF-sx)*tt
print('  x scale at the front axle %.4f (%.4f of the body scale)'%(sxF,sxF/sx))
Q=np.stack([(x-xc)*(sxc+(sx-sxc)*wb),Yc+(Yb-Yc)*wb,Zc+(Zb-Zc)*wb],1)
np.save('work/X1.npy',Q); np.save('work/wbody.npy',wb)
np.save('work/fitinfo.npy',dict(xc=xc,sxF=sxF,sx=sx,sy=sy,s0=s0,zf=fz(zF)-m0,zr=fz(zR)-m0,sbz=sbz,sby=sby,ZBF=ZBF,ZBR=ZBR,BY0=BY0,BH=BH,BL=BL),allow_pickle=True)
red=(Cw[:,0]>120)&(Cw[:,1]<0.35*Cw[:,0])
print('measured: length %.4f | height %.4f | width with mirrors %.4f'%(Q[:,2].max()-Q[:,2].min(),Q[:,1].max(),Q[:,0].max()-Q[:,0].min()))
print('  axles z %+.4f %+.4f wheelbase %.4f | front end %+.4f (overhang %.4f) | rear end %+.4f | body rear incl. hardware %+.4f'%(fz(zF)-m0,fz(zR)-m0,fz(zF)-fz(zR),Q[:,2].max(),Q[:,2].max()-(fz(zF)-m0),Q[:,2].min(),Q[wb>0.999,2].min()))
bs=(wb>0.999)&bs0
print('  body side skin: width %.4f | body roof (max) %.4f'%(np.percentile(Q[bs&(x>0),0],50)-np.percentile(Q[bs&(x<0),0],50),Q[wb>0.999,1].max()))
cab=red&(z>0.3)
print('  cab: paint roof %.4f | width at the doors %.4f | widest paint %.4f | paint back %.4f (%.3f behind the axle) | all behind-cab parts end %.4f'%(np.percentile(Q[cab,1],99.9),2*np.percentile(np.abs(Q[cab&(y>0.2)&(y<0.26),0]),99.5),2*np.percentile(np.abs(Q[cab,0]),99.95),np.percentile(Q[cab&(y>0.2),2],0.05),fz(zF)-m0-np.percentile(Q[cab&(y>0.2),2],0.05),Q[(z>zcut)&(y>0.13),2].min()))
tb=wb[J]; torn=(tb.max(1)-tb.min(1)>0.5)&(y[J].min(1)>yb0)
e=np.linalg.norm(Q[J[:,0]]-Q[J[:,1]],axis=1); print('  triangles spanning cab and body: %d'%torn.sum()); np.save('work/torn.npy',torn)
