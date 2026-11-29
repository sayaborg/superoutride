"""Ford Cargo CF6000 paint: the F-700's four keys (red, blue, yellow, white). Red: the cab, the rear bumper bar (K). White: the whole van body (K: roof stains cleaned).
Yellow: the amber lamps on the cab and the markers at the body's rear end (K); the body's other markers are painted over. K's logo on both body sides, readable on both.
Glass, matte black, brake lamps. Also writes the texel positions (work/texpos.npy, texnrm.npy, texbw.npy)."""
import numpy as np
from scipy import ndimage as ndi
RED=(231,10,14); BLUE=(24,40,130); YEL=(245,180,20); WHT=(236,236,232); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
KEYS=[RED,BLUE,YEL,WHT]; LOGO_W=3.50
w=np.load('work/weld.npz'); J=w['J']; X=np.load('work/X3b.npy'); wbv=np.load('work/wbody.npy'); X0=w['X']
zr=np.load('work/uvraster.npz'); tb=zr['tb'].astype(np.int64); wbar=zr['wb'].astype(np.float64); cov=tb>=0; T=4096
t=tb[cov]; ww=wbar[cov]
def interp(V):
    o=np.full((T,T)+V.shape[1:],np.nan,np.float32); o[cov]=(V[J[t,0]]*ww[:,0:1]+V[J[t,1]]*ww[:,1:2]+V[J[t,2]]*ww[:,2:3]).astype(np.float32); return o
pos=interp(X); p0=interp(X0); bw=interp(wbv[:,None])[...,0]
fn=np.cross(X[J[:,1]]-X[J[:,0]],X[J[:,2]]-X[J[:,0]]); fn/=np.linalg.norm(fn,axis=1,keepdims=True)+1e-20
nrm=np.zeros((T,T,3),np.float32); nrm[cov]=fn[t]
np.save('work/texpos.npy',pos); np.save('work/texnrm.npy',nrm); np.save('work/texbw.npy',bw)
a=np.load('work/tex0.npy').astype(np.int32); fi=np.load('work/fitinfo.npy',allow_pickle=True).item()
ZBF,ZBR,BY0,BH=fi['ZBF'],fi['ZBR'],fi['BY0'],fi['BH']; ZF=fi['zf']
r,g,b=a[...,0],a[...,1],a[...,2]; lum=(r+g+b)/3; x,y,z=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]
x0,y0,z0=p0[...,0],p0[...,1],p0[...,2]
box=cov&(bw>0.5)
isred=(r>120)&(g<0.35*r)&(b<0.45*r); amber=(r>170)&(g>0.25*r)&(g<0.78*r)&(b<0.45*r)&~isred; light=(a.min(2)>120)&((a.max(2)-a.min(2))<45)
cls=np.zeros((T,T),np.uint8)       # 1..4 keys, 5 matte, 6 glass, 7 brake, 0 as supplied
# ---- the van body: white all over; on the rear face the dark seams stay as supplied
rearface=box&(z<ZBR+0.10)&(nz<-0.3)
cls[box&~rearface]=4; cls[rearface&((lum>90)|(y<BY0+0.30))]=4
mk=box&(amber|isred)&(z<ZBR+0.60)&(y>BY0+BH-0.25); mk=ndi.binary_closing(mk,np.ones((3,3)))&box; cls[mk]=3
print('body: white texels %d | markers kept at the rear end (yellow key) %d | other amber or red marker texels painted over %d'%(int((cls==4).sum()),int(mk.sum()),int((box&(amber|isred)&~mk).sum())))
seam=cov&(bw>0.02)&(bw<0.98)&(y<BY0+0.06); cls[seam]=5; print('the strip where the body meets the chassis, under the body\'s lower edge, matte black:',int(seam.sum()))
# ---- the logo on the two side panels
L=np.load('work/logo.npy'); lh,lw=L.shape; LOGO_H=LOGO_W*lh/lw; zc=(ZBF+ZBR)/2; yc=BY0+BH/2
for s in (1,-1):
    pan=box&(nx*s>0.7)&(x*s>1.19)
    u=(-s)*(z-zc); v=y-yc                       # seen from outside: on the right side (x<0) the front is to the viewer's right
    ins=pan&(np.abs(u)<LOGO_W/2)&(np.abs(v)<LOGO_H/2)
    iu=np.clip(((u[ins]/LOGO_W+0.5)*lw).astype(int),0,lw-1); iv=np.clip(((0.5-v[ins]/LOGO_H)*lh).astype(int),0,lh-1); k=L[iv,iu]
    q=cls[ins]; q[k>0]=k[k>0]; cls[ins]=q
    print('logo, side %s: %.2f x %.2f m, centre z %.3f y %.3f | texels %d, of them logo %d (red %d blue %d yellow %d white %d)'%('L' if s>0 else 'R',LOGO_W,LOGO_H,zc,yc,int(ins.sum()),int((k>0).sum()),*[int((k==i).sum()) for i in (1,2,3,4)]))
# ---- cab and chassis
ch=cov&~box
cls[ch&isred&(z>ZF-0.74)]=1
roof=ch&(ny>0.5)&(y>2.50)&(z>ZF-0.44)&(z<ZF+0.81)&~amber; print('cab roof: everything but the amber lamps to red (the box, the vent):',int((roof&(cls!=1)).sum())); cls[roof]=1
bar=ch&(z<ZBR+0.40)&(y>0.45)&(y<0.80)&(lum>62)&(y0<0.078)&(z0<-0.474); print('rear bumper bar to red (K):',int(bar.sum())); cls[bar]=1
amb=ch&amber&(z>ZF-0.74); cls[amb]=3
# K 2026-11-30: the five marker lamps on the cab roof's front edge are painted amber (the yellow key); the supplied texture has them dark red
ctr=(z0>0.443)&(z0<0.462)&(np.abs(x0)<0.036); outr=(z0>0.432)&(z0<0.458)&(np.abs(x0)>0.084)&(np.abs(x0)<0.105); mk5=ch&(ctr|outr)&(y0>0.266)&((r<165)|amber)&(lum>25); mk5=ndi.binary_closing(mk5,np.ones((5,5)))&ch&(ctr|outr)&(y0>0.266); cls[mk5]=3; print('cab roof marker lamps to the yellow key (K):',int(mk5.sum()),[int((mk5&(x0>a)&(x0<b)).sum()) for a,b in ((-0.105,-0.087),(-0.036,-0.012),(-0.012,0.012),(0.012,0.036),(0.087,0.105))]); print('amber lamps on the cab (yellow key):',int(amb.sum()))
plate=ch&(z<ZBR+0.50)&(y>1.00)&(y<BY0+0.03)&(lum>62)&(cls==0); cls[plate]=5; print('light parts of the chassis under the body\'s rear edge (a plate, bright edges) to matte black (K):',int(plate.sum()))
# ---- dark parts, glass
dark=cov&(lum<62)&(cls==0); cls[dark]=5
m=dark&(y>1.45)&(z>ZF+0.007)&(np.abs(x)<1.12)&~box;      # the windscreen and the door windows; the mirrors, the cab's dark back and the stack are not glass
Pc=pos[m].astype(float); VOX=0.014; lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int)
occ=np.zeros(tuple(ijk.max(0)+3),bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3))); l=lab[tuple(ijk.T)]; sz=np.bincount(l,minlength=n+1); green=[]
for q in np.argsort(-sz)[:10]:
    if q==0 or sz[q]<3000: continue
    p=Pc[l==q]; ok=sz[q]>8000 and p[:,1].max()>2.0; print('dark component',sz[q],p.min(0).round(2),p.max(0).round(2),'GLASS' if ok else '')
    if ok: green.append(q)
gl=np.zeros((T,T),bool); gl[m]=np.isin(l,green); cls[gl]=6
# ---- wheels: nothing inside a wheel is a key colour
keep=np.zeros((T,T),bool)
for zc_ in (fi['zf'],fi['zr']): keep|=cov&(np.hypot(z-zc_,y-0.5095)<0.53)&(np.abs(x)>0.60)
print('key-coloured texels inside the wheels, left as supplied:',int((keep&(cls>=1)&(cls<=4)).sum())); cls[keep&(cls>=1)&(cls<=4)]=0
# ---- brake lamps: the two lamps under the body's rear end
br=cov&~box&(nz<-0.5)&(z<ZBR+0.35)&(y0>0.078)&(y0<0.103)&(np.abs(x0)>0.046)&(np.abs(x0)<0.074)&(lum>60)
br=ndi.binary_closing(br,np.ones((5,5)))&cov&~box; cls[br]=7
for s in (1,-1):
    q=pos[br&(x*s>0)]
    if len(q): print('brake lamp',s,len(q),'x %.3f..%.3f y %.3f..%.3f z %.3f'%(*np.percentile(q[:,0],[1,99]),*np.percentile(q[:,1],[1,99]),np.median(q[:,2])))
# ---- specks
for k in (1,3,5):
    lab,n=ndi.label(cls==k,np.ones((3,3))); sz=np.bincount(lab.ravel(),minlength=n+1); sz[0]=10**9
    cls[(sz[lab]<(40 if k!=3 else 12))&(cls==k)&~box]=0
oth=(cls==0)&cov; lab,n=ndi.label(oth,np.ones((3,3))); sz=np.bincount(lab.ravel(),minlength=n+1); sz[0]=10**9
small=oth&(sz[lab]<60)&~keep; idx=ndi.distance_transform_edt((cls==0)|~cov,return_distances=False,return_indices=True); near_c=cls[idx[0],idx[1]]
fill=small&np.isin(near_c,(1,4,5)); cls[fill]=near_c[fill]; print('specks absorbed',int(fill.sum()))
out=a.copy()
for k,v in ((1,RED),(2,BLUE),(3,YEL),(4,WHT),(5,MATTE),(6,GLASS),(7,BRAKE)): out[cls==k]=v
near=np.zeros((T,T),bool)
for v in KEYS: near|=(np.abs(out-np.array(v)).max(-1)<=8)
near&=cov&(cls==0); print('supplied texels within 8 of a key, moved away from it:',int(near.sum())); out[near]=np.clip(out[near]-20,0,255)
near=(np.abs(out-np.array(GLASS)).max(-1)<=4)&cov&(cls==0); out[near]=MATTE
print('shares: red %.3f blue %.3f yellow %.3f white %.3f matte %.3f glass %.3f brake %.4f as supplied %.3f'%tuple((cls[cov]==k).mean() for k in (1,2,3,4,5,6,7,0)))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8))
