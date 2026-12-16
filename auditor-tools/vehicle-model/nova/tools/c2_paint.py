"""Nova 1975: flat colours on the texture. Paint key, glass, matte black, brake lamps; plate and emblems painted over (K)."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
PAINT=(200,20,26); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy'); nrm=np.load('work/texnrm.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]
cls=np.zeros((T,T),np.uint8); cls[c0==1]=1; cls[c0==2]=2
ZR=np.nanmin(zz); ZF=np.nanmax(zz)
# glass: the cabin's dark components
m=(cls==2)&(y>0.86)&(zz>-1.75)&(zz<0.85)&(np.abs(x)<0.92); Pc=pos[m].astype(float); VOX=0.012; lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int); shp=tuple(ijk.max(0)+3)
occ=np.zeros(shp,bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
l=lab[tuple(ijk.T)]; sz=np.bincount(l,minlength=n+1); green=[]
for r in np.argsort(-sz)[:14]:
    if r==0 or sz[r]<3000: continue
    q=Pc[l==r]; ok=sz[r]>12000
    print('dark component',r,sz[r],q.min(0).round(2),q.max(0).round(2),'GLASS' if ok else '')
    if ok: green.append(r)
gv=np.isin(lab,green)
allijk=np.floor((np.nan_to_num(pos.reshape(-1,3).astype(float),nan=-99)-lo)/VOX).astype(int)
ok=((allijk>=0)&(allijk<np.array(shp))).all(1); ing=np.zeros(T*T,bool); ing[ok]=gv[tuple(allijk[ok].T)]; ing=ing.reshape(T,T)&cov
cls[ing&(cls==2)&m]=3
# tyres (for the wheel step)
keep=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k,(cz,cy,r,xin,xout) in wh.items():
    zc=fi['zf'] if k[0]=='F' else fi['zr']
    rho=np.sqrt((zz-zc)**2+((y-cy*sy)*s0/sy)**2)
    keep|=cov&(np.abs(x)>0.55)&(rho<r*s0+0.02)&((x>0)==(k[1]=='L'))
np.save('work/keep.npy',keep)
out=a.copy()
# rear face
rear=cov&(zz<ZR+0.30)&(nz<-0.3)
def box(face,x0,x1,y0,y1): return face&(x>x0)&(x<x1)&(y>y0)&(y<y1)
# lamps: the red inside the two bright frames of each side -> brake lamps (all four lenses; auditor's choice)
br=np.zeros((T,T),bool)
for sgn in (1,-1):
    f=rear&(x*sgn>0.25)&(x*sgn<0.85)&(y>0.55)&(y<0.80)
    bright=f&(a.min(-1)>140)
    xs,ys=x[bright],y[bright]; G=0.003; x0,y0=xs.min()-0.02,ys.min()-0.02
    W_=int((xs.max()-x0+0.04)/G)+1; H_=int((ys.max()-y0+0.04)/G)+1
    g=np.zeros((H_,W_),bool); g[((ys-y0)/G).astype(int),((xs-x0)/G).astype(int)]=True
    g=ndi.binary_closing(g,np.ones((5,5))); lab2,n2=ndi.label(g); s2=np.bincount(lab2.ravel()); s2[0]=0; g=lab2==s2.argmax()
    inside=ndi.binary_fill_holes(g)&~g
    ix=((x-x0)/G); iy=((y-y0)/G); okk=f&(ix>=0)&(ix<W_)&(iy>=0)&(iy<H_)
    lens=np.zeros((T,T),bool); lens[okk]=inside[iy[okk].astype(int),ix[okk].astype(int)]
    lens&=(a.min(-1)<=140)
    print('rear lamp side %+d: frame x %.3f..%.3f y %.3f..%.3f | lens texels %d, area %.4f m2'%(sgn,xs.min(),xs.max(),ys.min(),ys.max(),int(lens.sum()),inside.sum()*G*G))
    br|=lens
cls[br]=0; out[br]=BRAKE
# painted over (K): plate, rear badges, right fender badge
over=box(rear,-0.215,0.195,0.575,0.73)|box(rear,-0.33,-0.20,0.645,0.715)|box(cov&(zz<ZR+0.45),-0.70,-0.47,0.745,0.81)
over|=cov&(x<-0.6)&(zz>0.80)&(zz<0.96)&(y>0.635)&(y<0.70)
over&=~br
print('painted over: texels %d, of them not red before %d'%(int(over.sum()),int((over&(c0!=1)).sum())))
cls[over]=1
# grille emblem and hubcap emblems -> flat grey
front=cov&(zz>ZF-0.30)&(nz>0.3)
gb=box(front,-0.09,0.075,0.635,0.70); col=gb&((c0==1)|(c0==5)|((a[...,0]>a[...,2]+40)))
gm=np.median(a[box(front,-0.3,0.3,0.60,0.72)&~col&(c0!=1)],axis=0)
print('grille emblem texels %d -> grey %s'%(int(col.sum()),gm)); cls[col]=0; out[col]=gm
hub=np.zeros((T,T),bool)
for k,(cz,cy,r,xin,xout) in wh.items():
    zc=fi['zf'] if k[0]=='F' else fi['zr']
    rho=np.sqrt((zz-zc)**2+((y-cy*sy)*s0/sy)**2); hub|=cov&(np.abs(x)>0.6)&(rho<0.040)&((x>0)==(k[1]=='L'))
hm=np.median(a[hub],axis=0); print('hub emblem discs texels %d -> %s'%(int(hub.sum()),hm)); cls[hub]=0; out[hub]=hm
# small clusters of other colours inside flat colours are absorbed
oth=(cls==0)&cov&~br&~hub&~col
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
small=oth&(szk[labk]<150)&~box(front,-0.62,0.62,0.52,0.78)
idx=ndi.distance_transform_edt((cls==0)|~cov,return_distances=False,return_indices=True)
cls[small]=cls[idx[0],idx[1]][small]
print('absorbed small other texels',int(small.sum()))
# dark specks of the supplied texture inside the paint: clusters under 300 texels that paint surrounds become paint
dk=(cls==2)&cov; labd,nd=ndi.label(dk,np.ones((3,3))); szd=np.bincount(labd.ravel(),minlength=nd+1); szd[0]=0
ring=ndi.binary_dilation(dk,np.ones((5,5)))&~dk&cov
tot=np.bincount(labd[ndi.grey_dilation(labd,size=(5,5))>0].ravel(),minlength=nd+1)*0
big=ndi.grey_dilation(labd,size=(5,5)); nb_all=np.bincount(big[ring],minlength=nd+1); nb_paint=np.bincount(big[ring&(cls==1)],minlength=nd+1)
okc=(szd>0)&(szd<300)&(nb_paint>0.8*np.maximum(nb_all,1)); speck=dk&okc[labd]&~box(front,-0.62,0.62,0.52,0.78)
cls[speck]=1; print('dark specks inside the paint -> paint: %d clusters, %d texels'%(int(okc.sum()),int(speck.sum())))
print('paint texels inside the wheels, left as they came:',int((keep&(cls==1)).sum())); cls[keep&(cls==1)]=0
out[cls==1]=PAINT; out[cls==2]=MATTE; out[cls==3]=GLASS
print('paint %.3f matte %.3f glass %.3f other %.3f'%tuple((cls[cov]==k).mean() for k in (1,2,3,0)))
near=cov&(cls==0)&~br&(np.abs(out.astype(int)-np.array(PAINT)).max(-1)<=8)
print('supplied texels within 8 of the key colour, darkened:',int(near.sum())); out[near]=(170,20,26)
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8))
