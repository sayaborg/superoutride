"""BMW 325i Convertible 1987: flat colours on the texture. One paint key (the body and the driver's clothes, K), glass, matte black, brake lamps.
The roundels and the badges stay as supplied (K)."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
PAINT=(200,28,26); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy'); nrm=np.load('work/texnrm.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]; ax=np.abs(x)
ZR=np.nanmin(zz); ZF=np.nanmax(zz)
def box(face,x0,x1,y0,y1): return face&(ax>x0)&(ax<x1)&(y>y0)&(y<y1)
front=cov&(zz>ZF-0.40)&(nz>0.2); rear=cov&(zz<ZR+0.35)&(nz<-0.2)
cabin=cov&(ax<0.67)&(zz>-1.38)&(zz<0.62)&((y<1.02)|((zz<0.05)&(y<1.25)))&~((ny>0.5)&(y>0.86)&(ax>0.60))      # the tub: seats, wheel, dash, driver
cls=np.zeros((T,T),np.uint8); cls[c0==2]=2
white=c0==1
notpaint=cabin|box(front,-1,0.67,0.545,0.712)|box(front,0.21,0.385,0.312,0.395)|box(rear,-1,0.30,0.555,0.745)|box(rear,0.30,0.84,0.605,0.75)
cls[white&~notpaint]=1
# the driver's clothes take the paint key (K)
cloth=cabin&(c0==4)&(x>0.02)&(zz>-0.6)&(zz<0.5)&(y>0.5); cls[cloth]=1; print('driver clothes texels -> paint key:',int(cloth.sum()))
# glass: the windscreen and the quarter lights, both faces
m=(cls==2)&(y>0.90)&(zz>0.15)&(zz<1.0)&(ax<0.80)&((y>0.82+(0.75-zz)*0.75)|(ax>0.68)); Pc=pos[m].astype(float); VOX=0.012; lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int); shp=tuple(ijk.max(0)+3)
occ=np.zeros(shp,bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
l=lab[tuple(ijk.T)]; sz=np.bincount(l,minlength=n+1); green=[]
for r in np.argsort(-sz)[:12]:
    if r==0 or sz[r]<2000: continue
    q=Pc[l==r]; ok=sz[r]>4000
    print('dark component',r,sz[r],q.min(0).round(2),q.max(0).round(2),'GLASS' if ok else '')
    if ok: green.append(r)
gv=np.isin(lab,green)
allijk=np.floor((np.nan_to_num(pos.reshape(-1,3).astype(float),nan=-99)-lo)/VOX).astype(int)
ok=((allijk>=0)&(allijk<np.array(shp))).all(1); ing=np.zeros(T*T,bool); ing[ok]=gv[tuple(allijk[ok].T)]; ing=ing.reshape(T,T)&cov
cls[ing&(cls==2)&m]=3
# tyres and wheels (for the wheel step)
keep=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k,(cz,cy,r,xin,xout) in wh.items():
    zc=fi['zf'] if k[0]=='F' else fi['zr']
    rho=np.sqrt((zz-zc)**2+((y-0.3046)*s0/sy)**2)
    keep|=cov&(ax>0.52)&(rho<0.3175+0.02)&((x>0)==(k[1]=='L'))
np.save('work/keep.npy',keep)
out=a.copy()
# brake lamps: the red of the two rear lamps and the lamp on the boot lid
br=box(rear,0.30,0.86,0.60,0.755)&(c0==4)
hm=cov&(ax<0.16)&(zz<-1.55)&(zz>-1.95)&(y>0.90)&(a[...,0]>a[...,1]*1.3)&(a[...,0]>a[...,2]*1.3)&(a[...,0]>35)
print('brake lamp texels: rear lamps %d, boot-lid lamp %d'%(int(br.sum()),int(hm.sum()))); br|=hm
br=ndi.binary_closing(br,np.ones((3,3)))&cov&~(c0==5)
cls[br]=0; out[br]=BRAKE
# small clusters of other colours inside flat colours are absorbed (not the grille, lamps, badges, wheels or the cabin)
oth=(cls==0)&cov&~br
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
prot=notpaint|keep|box(rear,-1,0.9,0.5,1.0)|(cov&(zz>ZF-0.5)&(y<0.85))
small=oth&(szk[labk]<150)&~prot
idx=ndi.distance_transform_edt((cls==0)|~cov,return_distances=False,return_indices=True)
cls[small]=cls[idx[0],idx[1]][small]
print('absorbed small other texels',int(small.sum()))
dk=(cls==2)&cov; labd,nd=ndi.label(dk,np.ones((3,3))); szd=np.bincount(labd.ravel(),minlength=nd+1); szd[0]=0
ring=ndi.binary_dilation(dk,np.ones((5,5)))&~dk&cov; big=ndi.grey_dilation(labd,size=(5,5))
nb_all=np.bincount(big[ring],minlength=nd+1); nb_paint=np.bincount(big[ring&(cls==1)],minlength=nd+1)
okc=(szd>0)&(szd<300)&(nb_paint>0.8*np.maximum(nb_all,1)); speck=dk&okc[labd]&~prot
cls[speck]=1; print('dark specks inside the paint -> paint: %d clusters, %d texels'%(int(okc.sum()),int(speck.sum())))
print('paint texels inside the wheels, left as they came:',int((keep&(cls==1)).sum())); cls[keep&(cls==1)]=0
out[cls==1]=PAINT; out[cls==2]=MATTE; out[cls==3]=GLASS
print('paint %.3f matte %.3f glass %.3f other %.3f'%tuple((cls[cov]==k).mean() for k in (1,2,3,0)))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8))
vis=out.copy().astype(np.uint8); vis[cls==1]=(60,200,60); vis[cls==3]=(0,120,255); np.save('work/vis1.npy',vis)
