"""F-700 paint (K 2026-11-30): four key colours (red, blue, yellow, white). The two side panels are white with K's logo in the blue key, readable on both sides.
The blue key is the logo's blue. The rear face's sill, blue before, is white (auditor)."""
import numpy as np
from scipy import ndimage as ndi
RED=(231,10,14); BLUE=(1,140,229); YEL=(245,180,20); WHT=(236,236,232); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
KEYS=[RED,BLUE,YEL,WHT]
T=4096; cov=np.load('work/uvraster.npz')['tb']>=0
a=np.load('work/tex0.npy').astype(np.int32); pos=np.load('work/texpos.npy'); nrm=np.load('work/texnrm.npy'); bw=np.load('work/texbw.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item()
r,g,b=a[...,0],a[...,1],a[...,2]; lum=(r+g+b)/3; x,y,z=pos[...,0],pos[...,1],pos[...,2]; nx,nz=nrm[...,0],nrm[...,2]
box=cov&(bw>0.5)
def colour(r,g,b):
    """1 red 2 blue 3 yellow 4 white 0 none"""
    c=np.zeros(r.shape,np.uint8); mx=np.maximum(np.maximum(r,g),b); mn=np.minimum(np.minimum(r,g),b)
    c[(mn>150)&(mx-mn<45)]=4
    c[(b>r+12)&(b>g+8)&(mx-mn>=30)]=2
    c[(r>150)&(r-b>90)&(g>=110)]=3
    c[(r>130)&(r-b>70)&(g<110)&(r-g>60)]=1
    return c
cls=np.zeros((T,T),np.uint8)       # 1..4 keys, 5 matte, 6 glass, 7 brake, 0 as supplied
# ---- side panels
def panel(s): return cov&(bw>0.99)&(nx*s>0.7)&(x*s>1.15)&(y>1.215)&(y<3.345)&(z>-4.085)&(z<0.30)
pr=panel(-1); pl=panel(1)
pan=pr|pl; cls[pan]=4
LOGO_W=2.80; ZBF,ZBR,BY0=fi['ZBF'],fi['ZBR'],fi['BY0']; BH=2.169
L=np.load('work/logo.npy'); lh,lw=L.shape; LOGO_H=LOGO_W*lh/lw; zc=(ZBF+ZBR)/2; yc=BY0+BH/2
for s,m in ((1,pl),(-1,pr)):
    u=(-s)*(z-zc); v=y-yc                       # seen from outside: on the right side (x<0) the front is to the viewer's right
    ins=m&(np.abs(u)<LOGO_W/2)&(np.abs(v)<LOGO_H/2)
    iu=np.clip(((u[ins]/LOGO_W+0.5)*lw).astype(int),0,lw-1); iv=np.clip(((0.5-v[ins]/LOGO_H)*lh).astype(int),0,lh-1); k=L[iv,iu]
    q=cls[ins]; q[k>0]=2; cls[ins]=q
    print('logo, side %s: %.3f x %.3f m, centre z %.3f y %.3f | panel texels %d, inside the logo box %d, letters %d'%('L' if s>0 else 'R',LOGO_W,LOGO_H,zc,yc,int(m.sum()),int(ins.sum()),int((k>0).sum())))

# ---- the rest of the van body: whites are the white key; the blue sill of the rear face the blue key
c=colour(r,g,b); rest=box&~pan
cls[rest&(c==4)]=4; sill=rest&(c==2)&(z<-3.9); cls[sill]=4; print('rear sill texels, blue before, to the white key:',int(sill.sum()))
fw=rest&(z>0.22)&(nz>0.2)&(y>1.21)&(np.abs(x)<1.20); print('front wall texels to the white key:',int((fw&(cls!=4)).sum())); cls[fw]=4
# ---- cab and chassis paint: red
ch=cov&~box
cls[ch&(c==1)&(z>0.35)]=1
# ---- amber markers and lamps anywhere off the panels: the yellow key (K)
amb=cov&~pan&(r>190)&(g>90)&(g<200)&(b<90); cls[amb]=3
# ---- dark parts
dark=cov&(lum<62)&(cls==0); cls[dark]=5
m=dark&(y>1.55)&(z>0.42)&(z<1.80)&(np.abs(x)<1.06)&~box; Pc=pos[m].astype(float); VOX=0.014; lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int); shp=tuple(ijk.max(0)+3)
occ=np.zeros(shp,bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3))); l=lab[tuple(ijk.T)]; sz=np.bincount(l,minlength=n+1); green=[]
for q in np.argsort(-sz)[:10]:
    if q==0 or sz[q]<2000: continue
    p=Pc[l==q]; ok=sz[q]>8000; print('dark component',q,sz[q],p.min(0).round(2),p.max(0).round(2),'GLASS' if ok else '')
    if ok: green.append(q)
gl=np.zeros((T,T),bool); gl[m]=np.isin(l,green); cls[gl]=6
# ---- K 2026-11-30: the grille is matte black all over (its bars, badge and bright specks too)
gr=cov&~box&(z>2.45)&(np.abs(x)<0.80)&(y>0.92)&(y<1.54)&(cls!=1); print('grille texels to matte black: %d (of them not matte before: %d)'%(int(gr.sum()),int((gr&(cls!=5)).sum()))); cls[gr]=5
# ---- wheels: nothing inside a wheel is a key colour
keep=np.zeros((T,T),bool)
for zc in (fi['zf'],fi['zr']): keep|=cov&(np.hypot(z-zc,y-0.5095)<0.53)&(np.abs(x)>0.60)
print('key-coloured texels inside the wheels, left as supplied:',int((keep&(cls>=1)&(cls<=4)).sum())); cls[keep&(cls>=1)&(cls<=4)]=0
# ---- wheel discs: everything inside the rims is grey (K); the shading of the supplied texture is kept
disc=np.zeros((T,T),bool)
for zc in (fi['zf'],fi['zr']): disc|=cov&(np.hypot(z-zc,y-0.5095)<0.285)&(np.abs(x)>0.55)
cls[disc]=0; print('wheel disc texels to grey:',int(disc.sum()))
# ---- brake lamps: the red of the two lower combination lamps
br=cov&(z<-3.3)&(nz<-0.3)&(y>0.25)&(y<0.85)&(np.abs(x)>0.5)&(np.abs(x)<1.1)&(r>150)&(g<90)&(b<90)
br=ndi.binary_closing(br,np.ones((5,5)))&cov&(z<-3.3)&(y>0.25)&(y<0.85); cls[br]=7
for s in (1,-1):
    q=pos[br&(x*s>0)]; print('brake lamp',s,len(q),'x %.3f..%.3f y %.3f..%.3f z %.3f'%(*np.percentile(q[:,0],[1,99]),*np.percentile(q[:,1],[1,99]),np.median(q[:,2])))
# ---- small islands of a key inside something else, and specks inside a key, are absorbed
for k in (1,2,3,4,5):
    lab,n=ndi.label(cls==k,np.ones((3,3))); sz=np.bincount(lab.ravel(),minlength=n+1); sz[0]=10**9
    small=(sz[lab]<(40 if k!=3 else 12))&(cls==k); cls[small&~pan]=0
oth=(cls==0)&cov; lab,n=ndi.label(oth,np.ones((3,3))); sz=np.bincount(lab.ravel(),minlength=n+1); sz[0]=10**9
small=oth&(sz[lab]<60)&~disc; idx=ndi.distance_transform_edt((cls==0)|~cov,return_distances=False,return_indices=True); near_c=cls[idx[0],idx[1]]
fill=small&np.isin(near_c,(1,2,3,4,5)); cls[fill]=near_c[fill]; print('specks absorbed',int(fill.sum()))
out=a.copy()
for k,v in ((1,RED),(2,BLUE),(3,YEL),(4,WHT),(5,MATTE),(6,GLASS),(7,BRAKE)): out[cls==k]=v
gv=np.clip(95+0.6*lum[disc],0,215).astype(np.int32); out[disc]=np.stack([gv,gv,gv],1)
near=np.zeros((T,T),bool)
for v in KEYS: near|=(np.abs(out-np.array(v)).max(-1)<=8)
near&=cov&(cls==0); print('supplied texels within 8 of a key, moved away from it:',int(near.sum())); out[near]=np.clip(out[near]-20,0,255)
near=(np.abs(out-np.array(GLASS)).max(-1)<=4)&cov&(cls==0); out[near]=MATTE
print('shares of the covered texture: red %.3f blue %.3f yellow %.3f white %.3f matte %.3f glass %.3f brake %.4f as supplied %.3f'%tuple((cls[cov]==k).mean() for k in (1,2,3,4,5,6,7,0)))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8))
