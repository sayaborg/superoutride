"""Nissan 300ZX Turbo 1984 (K's model, grey): flat colours on the texture. Two keys (the body; the red lens that joins the rear lamps), glass, matte black, brake lamps.
K 2026-12-01: the letters on the sills are taken off; the part joining the two rear lamps stays, red, its letters taken off; the badge at the rear's upper left stays though it cannot be read.
Chosen here, not K's: the brake lamps are the red upper lenses of the two clusters (as on the 2+2 before it); the dark red bar under the spoiler is left as supplied."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
PAINT=(200,20,26); LENS=(240,20,10); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy').copy(); nrm=np.load('work/texnrm.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]; ax=np.abs(x)
r,g,b=[a[...,k].astype(float) for k in range(3)]; lum=(r+g+b)/3
cls=np.zeros((T,T),np.uint8); cls[c0==2]=2; cls[c0==1]=1
def components(m,VOX):
    Pc=pos[m].astype(float); lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int)
    occ=np.zeros(tuple(ijk.max(0)+3),bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
    l=lab[tuple(ijk.T)]; return Pc,l,np.bincount(l,minlength=n+1),np.nonzero(m.ravel())[0]
# glass: the darkest of the dark above the belt, its large pieces
m=(c0==2)&(lum<28)&(y>0.84)&(ax<0.80)&(zz>-1.95); Pc,l,sz,idx=components(m,0.004)
glass=np.zeros(T*T,bool)
for rr in np.argsort(-sz)[:20]:
    if rr==0 or sz[rr]<12000: continue
    q=Pc[l==rr]; glass[idx[l==rr]]=True; print('pane',sz[rr],q.min(0).round(3),q.max(0).round(3))
glass=glass.reshape(T,T)
fill=ndi.binary_closing(glass,np.ones((7,7)))&cov&~glass&(c0==2)&(lum<45); print('flecks inside the panes -> glass',int(fill.sum())); glass|=fill
cls[glass]=3
# tyres and wheels: left as they came
keep=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k in wh:
    zc=fi['zf'] if k[0]=='F' else fi['zr']; cy=wh[k][1]*sy; r0=wh[k][2]
    rho=np.sqrt(((zz-zc)/s0)**2+((y-cy)/sy)**2)/r0
    keep|=cov&(ax>0.50)&(rho<1.08)&((x>0)==(k[1]=='L'))
np.save('work/keep.npy',keep)
out=a.copy()
ZR=np.nanmin(zz); rear=cov&(zz<ZR+0.30)&(nz<-0.3)
# the rear lamp clusters (read off the texture): 0.32 to 0.70 m out, 0.61 to 0.83 m up; the red upper lens is above 0.718 m
lamps=rear&(ax>0.315)&(ax<0.71)&(y>0.61)&(y<0.835)
red=(r>90)&(g<0.45*r)&(b<0.5*r)
br=lamps&(y>0.718)&red; br=ndi.binary_closing(br,np.ones((3,3)))&lamps&(y>0.718)
for s in (1,-1):
    p=pos[br&(x*s>0)]; print('brake lamp %s: %d texels |x| %.3f..%.3f y %.3f..%.3f'%('L' if s>0 else 'R',len(p),np.abs(p[:,0]).min(),np.abs(p[:,0]).max(),p[:,1].min(),p[:,1].max()))
# K: the part joining the lamps is a red lens that does not light, its letters gone: the whole strip takes the lens key
strip=rear&(ax<=0.315)&(y>0.775)&(y<0.828)   # the whole band, read off the texture
p=pos[strip]; print('strip joining the lamps -> lens key: %d texels x %.3f..%.3f y %.3f..%.3f'%(int(strip.sum()),p[:,0].min(),p[:,0].max(),p[:,1].min(),p[:,1].max()))
cls[lamps]=0; cls[strip]=6; out[br]=BRAKE
# K: the letters on the sills go: every texel of the sill's face that is not dark becomes paint
sill=cov&(ax>0.70)&(np.abs(nx)>0.3)&(y>0.20)&(y<0.31)&(zz>-0.75)&(zz<0.75)&(c0!=2)
print('sill letters -> paint: %d texels that were not paint'%int((sill&(cls!=1)).sum())); cls[sill]=1
# the headlamps' glass in the two openings of the nose and the exhaust's tail pipes are greys too: they stay as supplied
head=cov&(zz>1.6)&(nz>0.2)&(ax>0.35)&(ax<0.68)&(y>0.595)&(y<0.69)&(cls==1)
pipes=cov&(zz<ZR+0.45)&((y<0.30)|((y<0.37)&(x>0.40)&(x<0.72)))&(cls==1)   # the pipes come out under the bumper on the left
print('headlamp glass kept as supplied: %d texels | tail pipes and the underside at the rear kept: %d'%(int(head.sum()),int(pipes.sum()))); cls[head|pipes]=0
# specks
prot=keep|lamps|strip|head|pipes|(cov&(zz>1.75))|(cov&(zz<ZR+0.30))
oth=(cls==0)&cov
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
small=oth&(szk[labk]<40)&~prot
idx2=ndi.distance_transform_edt((cls==0)|~cov,return_distances=False,return_indices=True)
cls[small]=cls[idx2[0],idx2[1]][small]
print('absorbed small other texels',int(small.sum()))
dk=(cls==2)&cov; labd,nd=ndi.label(dk,np.ones((3,3))); szd=np.bincount(labd.ravel(),minlength=nd+1); szd[0]=0
ring=ndi.binary_dilation(dk,np.ones((5,5)))&~dk&cov; big=ndi.grey_dilation(labd,size=(5,5))
nb_all=np.bincount(big[ring],minlength=nd+1); nb_paint=np.bincount(big[ring&(cls==1)],minlength=nd+1)
okc=(szd>0)&(szd<40)&(nb_paint>0.8*np.maximum(nb_all,1)); speck=dk&okc[labd]&~prot
cls[speck]=1; print('dark specks inside the paint -> paint: %d clusters, %d texels'%(int(okc.sum()),int(speck.sum())))
print('paint texels inside the wheels, left as they came:',int((keep&(cls==1)).sum())); cls[keep&(cls==1)]=0
out[cls==1]=PAINT; out[cls==2]=MATTE; out[cls==3]=GLASS; out[cls==6]=LENS
print('paint %.3f matte %.3f glass %.3f lens %.4f other %.3f'%tuple((cls[cov]==k).mean() for k in (1,2,3,6,0)))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8))
