"""BMW M3 1987 (K's model): flat colours on the texture. One paint key (the body), glass, matte black, brake lamps.
K's (2026-12-03): the tail lamps' red parts are the brake lamps; every badge stays (the bonnet's and the boot's roundels,
the M3 on the grille and on the boot), garbled or not.
Chosen here, not K's: a pane is a piece of the near-black above the waist (over 10 cm tall) with every texel inside its
outline on its surface (K, 2026-12-03, for the Aston Martin: the windows painted whole); the brake lamps are the red lens of each
tail lamp between its amber (outboard) and its white reversing lamp (inboard), the dividers included; the badges are kept
as supplied (the grille's M3 whole, the others where they are not the body's red); the wheels as supplied but their
blacks matte."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
PAINT=(200,20,26); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
z_=np.load('work/uvraster.npz'); tb=z_['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy').copy(); nrm=np.load('work/texnrm.npy')
J=np.load('work/weld.npz')['J']; wheel=np.load('work/wheelmask.npy')
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]; ax=np.abs(x)
r,g,b=[a[...,k].astype(float) for k in range(3)]; lum=(r+g+b)/3
cls=np.zeros((T,T),np.uint8); cls[c0==2]=2; cls[c0==1]=1
def components(m,VOX):
    Pc=pos[m].astype(float); lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int)
    occ=np.zeros(tuple(ijk.max(0)+3),bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
    l=lab[tuple(ijk.T)]; return Pc,l,np.bincount(l,minlength=n+1),np.nonzero(m.ravel())[0]
# the wheels (separate pieces): their texels, by their faces
fw=np.zeros(len(J),bool); fw[wheel[J].all(1)]=True
whl=cov&fw[np.where(cov,tb,0)]
# glass: each pane is a piece of the near-black above the waist (over 10 cm tall); every dark texel inside the piece's convex
# outline (2 mm in from it) and on its surface (within 6 mm of the surface through the piece's own texels, in its own
# plane) is the pane's, whatever dark shapes K's texture draws through it; anything not dark stays as K drew it (the
# Aston Martin's rule, K 2026-12-03)
from scipy.spatial import ConvexHull
from scipy.interpolate import LinearNDInterpolator
m=(c0==2)&(lum<17)&(y>0.85)&(ax<0.86)&~whl; Pc,l,sz,idx=components(m,0.004)
posf=pos.reshape(-1,3); cand=np.nonzero((cov&~whl&(c0==2)).ravel())[0]; Pall=posf[cand].astype(float)   # only the dark: the chrome mouldings round a pane stay (K, 2026-12-03)
glass=np.zeros(T*T,bool)
for rr in np.argsort(-sz)[:20]:
    if rr==0 or sz[rr]<8000: continue
    q=Pc[l==rr]
    if q[:,1].max()-q[:,1].min()<0.10: print('not a pane (too low: the dark gap under the boot wing)',sz[rr],q.min(0).round(3),q.max(0).round(3)); continue
    c=q.mean(0); E=np.linalg.svd(q-c,full_matrices=False)[2]; uv=(q-c)@E[:2].T; d=(q-c)@E[2]
    surf=LinearNDInterpolator(uv[::5],d[::5]); eq=ConvexHull(uv).equations
    near=np.all((Pall>q.min(0)-0.02)&(Pall<q.max(0)+0.02),1); P=Pall[near]; uvc=(P-c)@E[:2].T
    inside=(uvc@eq[:,:2].T+eq[:,2]<=-0.002).all(1); off=np.abs((P-c)@E[2]-surf(uvc)); onsurf=off<0.006
    sel=cand[near][inside&onsurf]; glass[sel]=True
    print('pane: %d near-black texels %s..%s | inside its outline %d texels, of them on its surface %d (%d more than the near-black)'%(sz[rr],q.min(0).round(3),q.max(0).round(3),int(inside.sum()),len(sel),len(sel)-int(np.isin(sel,idx[l==rr]).sum())))
glass=glass.reshape(T,T)
cls[glass]=3
# badges: kept as supplied
grille_m3=cov&(nz>0.3)&(zz>1.9)&(x>0.145)&(x<0.235)&(y>0.598)&(y<0.637)
roundel_f=cov&(zz>1.85)&(np.hypot(x+0.015,y-0.730)<0.06)&(ny>0.0)&(y>0.70)&(y<0.76)
roundel_r=cov&(zz<-1.9)&(nz<-0.3)&(np.hypot(x-0.015,(y-0.845))<0.05)
m3_r=cov&(zz<-1.9)&(nz<-0.3)&(x<-0.595)&(x>-0.725)&(y>0.760)&(y<0.810)
badge=grille_m3|((roundel_f|roundel_r|m3_r)&(c0!=1))
print('badges kept: grille M3 %d, bonnet roundel %d, boot roundel %d, boot M3 %d texels'%tuple(int(v.sum()) for v in (grille_m3,roundel_f&(c0!=1),roundel_r&(c0!=1),m3_r&(c0!=1))))
cls[badge]=0
# brake lamps: each tail lamp's red lens between its amber and its white reversing lamp
rearf=cov&(nz<-0.3)&(zz<-2.0)
boxL=rearf&(x>0.388)&(x<0.662)&(y>0.608)&(y<0.742)
boxR=rearf&(x<-0.393)&(x>-0.672)&(y>0.608)&(y<0.742)
white=(lum>150)&(np.maximum(np.maximum(r,g),b)-np.minimum(np.minimum(r,g),b)<60)
br=(boxL|boxR)&~white&(c0!=5)
print('brake lamps: left %d, right %d texels (white left out %d)'%(int((br&boxL).sum()),int((br&boxR).sum()),int(((boxL|boxR)&white).sum())))
cls[br]=0
# specks
prot=whl|br|badge|(c0==5)|(cov&(zz>2.0))|(cov&(zz<-2.2))
oth=(cls==0)&cov&~prot
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
small=oth&(szk[labk]<40)
idx2=ndi.distance_transform_edt((cls==0)|~cov,return_distances=False,return_indices=True)
cls[small]=cls[idx2[0],idx2[1]][small]
print('absorbed small other texels',int(small.sum()))
dk=(cls==2)&cov; labd,nd=ndi.label(dk,np.ones((3,3))); szd=np.bincount(labd.ravel(),minlength=nd+1); szd[0]=0
ring=ndi.binary_dilation(dk,np.ones((5,5)))&~dk&cov; big=ndi.grey_dilation(labd,size=(5,5))
nb_all=np.bincount(big[ring],minlength=nd+1); nb_paint=np.bincount(big[ring&(cls==1)],minlength=nd+1)
okc=(szd>0)&(szd<40)&(nb_paint>0.8*np.maximum(nb_all,1)); speck=dk&okc[labd]&~prot
cls[speck]=1; print('dark specks inside the paint -> paint: %d clusters, %d texels'%(int(okc.sum()),int(speck.sum())))
print('paint texels on the wheels, left as they came:',int((whl&(cls==1)).sum())); cls[whl&(cls==1)]=0
out=a.copy(); out[cls==1]=PAINT; out[cls==2]=MATTE; out[cls==3]=GLASS; out[br]=BRAKE
print('paint %.3f matte %.3f glass %.3f other %.3f brake %.4f'%(*((cls[cov]==k).mean() for k in (1,2,3,0)),br[cov].mean()))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8)); np.save('work/brake.npy',br)
