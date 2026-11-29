"""Ford Cargo CF6000 (K 2026-11-30): the van body's sides are made flat panels (the side doors, their hardware and the ribs go);
the steps under the side doors are taken off; the white box on the cab roof is levelled into the roof.
Writes work/X3b.npy and work/dropfaces.npy (triangles left out of the file: the steps, and those that joined cab and body)."""
import numpy as np
w=np.load('work/weld.npz'); X0=w['X']; J=w['J']; Cw=w['Cw']; x0,y0,z0=X0.T
X=np.load('work/X3.npy').copy(); Xin=X.copy(); wb=np.load('work/wbody.npy'); fi=np.load('work/fitinfo.npy',allow_pickle=True).item()
ZBF,ZBR,BY0,BH=fi['ZBF'],fi['ZBR'],fi['BY0'],fi['BH']
# ---- K 2026-11-30: the body is made a straight box. Its two side skins stood a little askew to the direction of travel (up to 5 cm from a plane);
# each skin is fitted as a quadratic in (z, y) and every body vertex is moved across the body so that the two skins become the planes x = +-1.219
N0=np.load('work/N0.npy'); T2=lambda a,b: np.stack([np.ones_like(a),a,b,a*a,a*b,b*b],1); fitc={}
for s in (1,-1):
    xa=X[:,0]*s; sk=(wb>0.999)&(xa>1.10)&(N0[:,0]*s>0.8)&(X[:,1]>BY0+0.25)&(X[:,1]<BY0+BH-0.20)&(X[:,2]>ZBR+0.25)&(X[:,2]<ZBF-0.25)
    A=T2(X[sk,2],X[sk,1]); c,*_=np.linalg.lstsq(A,X[sk,0],rcond=None)
    for _ in range(4):
        res=X[sk,0]-A@c; k=np.abs(res)<max(2*res.std(),0.004); c,*_=np.linalg.lstsq(A[k],X[sk,0][k],rcond=None)
    fitc[s]=c; g=T2(np.array([ZBR,ZBR,ZBF,ZBF,(ZBR+ZBF)/2]),np.array([BY0,BY0+BH,BY0,BY0+BH,BY0+BH/2]))@c
    print('side %s skin before: x at rear-bottom, rear-top, front-bottom, front-top, middle = %s (fit sd %.1f mm, %d vertices)'%('L' if s>0 else 'R',g.round(4),res[k].std()*1000,int(k.sum())))
xl=T2(X[:,2],X[:,1])@fitc[1]; xr=T2(X[:,2],X[:,1])@fitc[-1]; HW=2.438/2
xs=-HW+(X[:,0]-xr)*(2*HW)/(xl-xr); d=np.abs(xs-X[:,0])[wb>0.5]*1000
X[:,0]+=wb*(xs-X[:,0]); print('body straightened: %d vertices moved across, mm pct50/90/99/max %s'%(int((wb>0).sum()),np.percentile(d,[50,90,99,100]).round(1)))
# ---- side panels
sm=lambda t: t*t*(3-2*t)
for s in (1,-1):
    xa=X[:,0]*s; skin=(wb>0.999)&(xa>1.15)&(X[:,1]>BY0+0.5)&(X[:,1]<BY0+BH-0.5)&(X[:,2]>ZBR+0.6)&(X[:,2]<ZBF-0.6)
    plane=np.median(xa[skin]); xa=X[:,0]*s
    ins=(wb>0.999)&(xa>plane-0.12)&(X[:,1]>BY0+0.19)&(X[:,1]<BY0+BH-0.13)&(X[:,2]>ZBR+0.20)&(X[:,2]<ZBF-0.20)
    e=np.minimum.reduce([X[ins,1]-(BY0+0.19),(BY0+BH-0.13)-X[ins,1],X[ins,2]-(ZBR+0.20),(ZBF-0.20)-X[ins,2]]); f=sm(np.clip(e/0.02,0,1))
    d=np.abs(xa[ins]-plane)*1000; X[ins,0]=s*(xa[ins]+f*(plane-xa[ins]))
    print('side %s: plane x %.4f | %d vertices set, moved mm pct50/90/99/max %s'%('L' if s>0 else 'R',plane,int(ins.sum()),np.percentile(d,[50,90,99,100]).round(1)))
# ---- the white box on the cab roof: taken down to the roof (a quadratic through the roof round it)
T=lambda a,b: np.stack([np.ones_like(a),a,b,a*a,a*b,b*b],1)
foot=(x0>-0.097)&(x0<-0.008)&(z0>0.350)&(z0<0.422)
band=(x0>-0.115)&(x0<0.045)&(z0>0.335)&(z0<0.435)&~foot&(y0>0.268)&(y0<0.2775)&(Cw[:,0]>120)&(Cw[:,1]<0.35*Cw[:,0])
c,*_=np.linalg.lstsq(T(X[band,0],X[band,2]),X[band,1],rcond=None); res=X[band,1]-T(X[band,0],X[band,2])@c
up=foot&(y0>0.2700); yn=T(X[up,0],X[up,2])@c; hi=X[up,1]>yn
idx=np.nonzero(up)[0][hi]; d=(X[idx,1]-yn[hi])*1000; X[idx,1]=yn[hi]
print('cab roof box: roof fit from %d vertices (sd %.1f mm) | %d vertices taken down, by mm pct50/90/max %s'%(int(band.sum()),res.std()*1000,len(idx),np.percentile(d,[50,90,100]).round(0)))
np.save('work/roofbox.npy',up)
# ---- the steps under the side doors: their triangles are left out
st=(np.abs(x0)>0.118)&(y0>0.030)&(y0<0.1098)&(z0>0.015)&(z0<0.165)
drop=st[J].all(1); torn=np.load('work/torn.npy')
print('steps: %d vertices in the region, %d triangles left out | cab-body triangles left out %d'%(int(st.sum()),int(drop.sum()),int(torn.sum())))
np.save('work/dropfaces.npy',drop|torn); np.save('work/X3b.npy',X)
print('vertices moved in this step:',int((np.abs(X-Xin).max(1)>1e-9).sum()))
