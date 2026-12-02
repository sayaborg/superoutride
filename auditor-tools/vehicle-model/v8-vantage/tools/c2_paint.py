"""Aston Martin V8 Vantage 1987 (K's model): flat colours on the texture. One paint key (the body), glass, matte black, brake lamps.
K's (2026-12-03): the boot's "VANTAGE" script goes (the body's colour); the lettering on the front wings' strakes goes,
the strakes' silver stays.
Chosen here, not K's: a pane is a piece of the near-black above the waist (over 10 cm tall) with every texel inside its
outline on its surface (K, 2026-12-03: the windows painted whole, not mottled with black); the brake lamps
are the red lens of each tail lamp outboard of its amber, the divider between its two reds included (as the M3's: the
tail lamps' red); the lower red lamps under the bumper (the rear fog lamps) are left as they came, the black valance round them
black (its blue-grey texels are not the body's green); the wings' badges on
the bonnet and the boot are kept as supplied; the strakes' lettering takes the strake's own silver, row by row (the
median of the strake beside it at the same height); the wheels as supplied but their blacks matte."""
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
# the wheels: their texels, by their faces
fw=np.zeros(len(J),bool); fw[wheel[J].all(1)]=True
whl=cov&fw[np.where(cov,tb,0)]
# glass: each pane is a piece of the near-black above the waist (over 10 cm tall); every dark texel inside the piece's convex
# outline (2 mm in from it) and on its surface (within 6 mm of the surface through the piece's own texels, in its own
# plane) is the pane's, whatever dark shapes of the cabin K's texture draws through it; the chrome mouldings round it
# and anything else not dark stay as K drew them
from scipy.spatial import ConvexHull
from scipy.interpolate import LinearNDInterpolator
m=(c0==2)&(lum<17)&(y>0.85)&(ax<0.86)&~whl; Pc,l,sz,idx=components(m,0.004)
posf=pos.reshape(-1,3); cand=np.nonzero((cov&~whl&(c0==2)).ravel())[0]; Pall=posf[cand].astype(float)   # only the dark: the chrome mouldings round a pane stay (K, 2026-12-03)
glass=np.zeros(T*T,bool)
for rr in np.argsort(-sz)[:20]:
    if rr==0 or sz[rr]<8000: continue
    q=Pc[l==rr]
    if q[:,1].max()-q[:,1].min()<0.10: print('not a pane (too low)',sz[rr],q.min(0).round(3),q.max(0).round(3)); continue
    c=q.mean(0); E=np.linalg.svd(q-c,full_matrices=False)[2]; uv=(q-c)@E[:2].T; d=(q-c)@E[2]
    surf=LinearNDInterpolator(uv[::5],d[::5]); eq=ConvexHull(uv).equations
    near=np.all((Pall>q.min(0)-0.02)&(Pall<q.max(0)+0.02),1); P=Pall[near]; uvc=(P-c)@E[:2].T
    inside=(uvc@eq[:,:2].T+eq[:,2]<=-0.002).all(1); off=np.abs((P-c)@E[2]-surf(uvc)); onsurf=off<0.006
    sel=cand[near][inside&onsurf]; glass[sel]=True
    print('pane: %d near-black texels %s..%s | inside its outline %d texels, of them on its surface %d (%d more than the near-black)'%(sz[rr],q.min(0).round(3),q.max(0).round(3),int(inside.sum()),len(sel),len(sel)-int(np.isin(sel,idx[l==rr]).sum())))
glass=glass.reshape(T,T)
cls[glass]=3
# the rear valance under the bumper is black in K's model: its blue-grey texels (taken for the green) are not paint
valance=cov&(zz<-2.1)&(nz<-0.5)&(y<0.53)&(ax<0.56)&(c0==1)
print('rear valance: %d blue-grey texels -> matte'%int(valance.sum())); cls[valance]=2
# the boot's VANTAGE script: the body's colour
script=cov&(nz<-0.3)&(zz<-1.9)&(x<-0.355)&(x>-0.548)&(y>0.800)&(y<0.840)
print('boot script -> paint: %d texels'%int(script.sum())); cls[script]=1
# the strakes' lettering: the strake's own silver, row by row
strake=np.zeros((T,T),bool); silver=a.copy()
for nm,s in (('left',1),('right',-1)):
    bar=cov&(x*s>0.893)&(y>0.672)&(y<0.710)&(zz>0.50)&(zz<1.00)
    plate=bar&(zz>0.615)&(zz<0.845); beside=bar&~plate&(zz>0.52)&(zz<0.98)
    for y0 in np.arange(0.672,0.708,0.001):
        row=plate&(y>=y0)&(y<y0+0.001); ref=beside&(y>=y0-0.0005)&(y<y0+0.0015)
        if row.any() and ref.sum()>=5: silver[row]=np.median(a[ref],0)
    strake|=plate; print('strake %s: %d texels of the plate take the strake\'s silver'%(nm,int(plate.sum())))
cls[strake]=0
# badges: the wings on the bonnet and the boot, kept as supplied (where they are not the body's green)
wings_f=cov&(zz>1.95)&(np.abs(x)<0.09)&(y>0.745)&(y<0.795)
wings_r=cov&(zz<-2.0)&(nz<-0.3)&(np.abs(x)<0.09)&(y>0.835)&(y<0.890)
badge=(wings_f|wings_r)&(c0!=1)
print('badges kept: bonnet wings %d, boot wings %d texels'%(int((wings_f&(c0!=1)).sum()),int((wings_r&(c0!=1)).sum())))
cls[badge]=0
# brake lamps: each tail lamp's red lens outboard of its amber, the divider included
rearf=cov&(nz<-0.3)&(zz<-1.9)
boxL=rearf&(x>0.588)&(x<0.762)&(y>0.678)&(y<0.792)
boxR=rearf&(x<-0.586)&(x>-0.761)&(y>0.678)&(y<0.792)
white=(lum>150)&(np.maximum(np.maximum(r,g),b)-np.minimum(np.minimum(r,g),b)<60)
br=(boxL|boxR)&~white&(c0!=5)
print('brake lamps: left %d, right %d texels (white left out %d)'%(int((br&boxL).sum()),int((br&boxR).sum()),int(((boxL|boxR)&white).sum())))
cls[br]=0
# specks
prot=whl|br|badge|strake|(c0==5)|(cov&(zz>2.0))|(cov&(zz<-2.2))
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
out=a.copy(); out[strake]=silver[strake]; out[cls==1]=PAINT; out[cls==2]=MATTE; out[cls==3]=GLASS; out[br]=BRAKE
print('paint %.3f matte %.3f glass %.3f other %.3f brake %.4f'%(*((cls[cov]==k).mean() for k in (1,2,3,0)),br[cov].mean()))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8)); np.save('work/brake.npy',br)
