"""Chevrolet Corvette 1984 (K's model): flat colours on the texture. One paint key (the body), glass, matte black, brake lamps.
Chosen here, not K's: the panes are the near-black of the dark above the waist; all four round rear lamps light as brake lamps, the whole red lens inside each chrome ring;
the rear number plate's garbled letters and the garbled lettering above it are painted over in the body colour (as on the 300ZX, K 2026-11-30: garbled letters go)."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
LAMPS=[(-0.4035,0.7298),(-0.6184,0.7294),(0.4055,0.7311),(0.6187,0.7295)]   # centres of the four round rear lamps (circles fitted to their outer dark rims, r 0.070-0.071)
LENS=0.050   # the red lens: inside the chrome ring (its inner edge about 0.053 from the centre)
PAINT=(200,20,26); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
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
# glass: the near-black above the waist, its large pieces
m=(c0==2)&(lum<17)&(y>0.70)&(ax<0.86)&(zz>-2.0); Pc,l,sz,idx=components(m,0.004)
glass=np.zeros(T*T,bool)
for rr in np.argsort(-sz)[:20]:
    if rr==0 or sz[rr]<20000: continue
    q=Pc[l==rr]; glass[idx[l==rr]]=True; print('pane',sz[rr],q.min(0).round(3),q.max(0).round(3))
glass=glass.reshape(T,T)
# lighter flecks inside a pane (reflections drawn on it) join it: dark texels wholly ringed by the pane
fill=ndi.binary_closing(glass,np.ones((7,7)))&cov&~glass&(c0==2)&(lum<40); print('flecks inside the panes -> glass',int(fill.sum())); glass|=fill
cls[glass]=3
# tyres and wheels: left as they came
keep=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k in wh:
    zc=fi['zf'] if k[0]=='F' else fi['zr']; cy=wh[k][1]*sy; r0=wh[k][2]
    rho=np.sqrt(((zz-zc)/s0)**2+((y-cy)/sy)**2)/r0
    keep|=cov&(ax>0.50)&(rho<1.08)&((x>0)==(k[1]=='L'))
np.save('work/keep.npy',keep)
out=a.copy()
# rear lamps: the four round lenses
rearf=cov&(nz<-0.3)&(zz<-1.9)
br=np.zeros((T,T),bool)
for cx,cy in LAMPS:
    d=np.hypot(x-cx,y-cy); lens=rearf&(d<LENS); br|=lens
    print('rear lamp at x %+.3f: lens %d texels'%(cx,int(lens.sum())))
lensall=br.copy()
# the rear number plate (its pocket) and the garbled lettering above it: body colour
plate=rearf&(ax<0.215)&(y>0.515)&(y<0.665)
word=rearf&(ax<0.18)&(y>0.70)&(y<0.75)
print('plate pocket %d texels, lettering box %d texels -> paint'%(int(plate.sum()),int(word.sum())))
cls[plate|word]=1
cls[lensall]=0; out[br]=BRAKE
# specks
oth=(cls==0)&cov&~lensall&(c0!=5)
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
prot=keep|lensall|(cov&(zz>1.95))|(cov&(zz<-2.05))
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
out[cls==1]=PAINT; out[cls==2]=MATTE; out[cls==3]=GLASS
print('paint %.3f matte %.3f glass %.3f other %.3f'%tuple((cls[cov]==k).mean() for k in (1,2,3,0)))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8))
