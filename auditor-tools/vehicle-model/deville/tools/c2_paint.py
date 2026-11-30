"""Cadillac Sedan deVille 1980 (K's model): flat colours on the texture. Two paint keys: the body, and the roof's covering (K 2026-12-01: the car's own two-tone, so two keys); glass, matte black, brake lamps.
Chosen here, not K's: the brake lamps are the red lenses of the two upright rear lamps."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
PAINT=(80,16,32); ROOF=(104,52,72); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)   # both paints the model's own colours: the recipe's first livery is the car as K made it
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy').copy(); nrm=np.load('work/texnrm.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]; ax=np.abs(x)
r,g,b=[a[...,k].astype(float) for k in range(3)]; lum=(r+g+b)/3
cls=np.zeros((T,T),np.uint8); cls[c0==2]=2
# the roof's covering: the roof panel and the rear pillars; the same hue elsewhere is the body's own highlight
top=cov&(((y>1.0)&(zz>-1.72)&(zz<0.35))|((y>0.93)&(zz>-1.75)&(zz<-0.9)))
col=(c0==1)|(c0==4)
cls[col&top]=6; cls[col&~top]=1
def components(m,VOX):
    Pc=pos[m].astype(float); lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int)
    occ=np.zeros(tuple(ijk.max(0)+3),bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
    l=lab[tuple(ijk.T)]; return Pc,l,np.bincount(l,minlength=n+1),np.nonzero(m.ravel())[0]
m=(c0==2)&(lum<28)&(y>0.92)&(ax<0.90); Pc,l,sz,idx=components(m,0.004)
glass=np.zeros(T*T,bool)
for rr in np.argsort(-sz)[:20]:
    if rr==0 or sz[rr]<12000: continue
    q=Pc[l==rr]; glass[idx[l==rr]]=True; print('pane',sz[rr],q.min(0).round(3),q.max(0).round(3))
glass=glass.reshape(T,T)
rq=(c0==2)&(ax>0.62)&(zz<-1.0)&(zz>-1.30)&(y>0.925)&(y<1.31)&~glass   # K 2026-12-01: the rear door's glass runs to its rear end (the small fixed pane behind the divider)
print('rear doors: the pane behind the divider -> glass: %d texels'%int(rq.sum())); glass|=rq
fill=ndi.binary_closing(glass,np.ones((7,7)))&cov&~glass&(c0==2)&(lum<45); print('flecks inside the panes -> glass',int(fill.sum())); glass|=fill
cls[glass]=3
keep=np.zeros((T,T),bool); hub=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k in wh:
    zc=fi['zf'] if k[0]=='F' else fi['zr']; cy=wh[k][1]*sy; r0=wh[k][2]
    rho=np.sqrt(((zz-zc)/s0)**2+((y-cy)/sy)**2)/r0
    keep|=cov&(ax>0.55)&(rho<1.08)&((x>0)==(k[1]=='L')); hub|=cov&(ax>0.55)&(rho<0.60)&((x>0)==(k[1]=='L'))
np.save('work/keep.npy',keep)
out=a.copy()
ZR=np.nanmin(zz)
lamps=cov&(zz<ZR+0.12)&(nz<-0.3)&(ax>0.76)&(ax<0.90)&(y>0.43)&(y<0.79)
br=lamps&(r>120)&(g<0.5*r)&(b<0.5*r); br=ndi.binary_closing(br,np.ones((3,3)))&lamps
for s in (1,-1):
    p=pos[br&(x*s>0)]; print('brake lamp %s: %d texels |x| %.3f..%.3f y %.3f..%.3f'%('L' if s>0 else 'R',len(p),np.abs(p[:,0]).min(),np.abs(p[:,0]).max(),p[:,1].min(),p[:,1].max()))
cls[lamps&(cls==1)]=0; cls[br]=0; out[br]=BRAKE
prot=hub|lamps|(cov&(zz>2.3))|(cov&(zz<ZR+0.15))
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
# the wings hang over the tyres' tops (K 2026-12-01: the rear wing came out dark where the tyre's circle crossed it): paint stays paint there; only inside the wheel covers is it left as it came
print('paint texels inside the wheel covers, left as they came: %d | paint over the tyres\' circles, kept paint: %d'%(int((hub&np.isin(cls,(1,6))).sum()),int((keep&~hub&np.isin(cls,(1,6))).sum()))); cls[hub&np.isin(cls,(1,6))]=0
out[cls==1]=PAINT; out[cls==2]=MATTE; out[cls==3]=GLASS; out[cls==6]=ROOF
print('paint %.3f roof %.3f matte %.3f glass %.3f other %.3f'%tuple((cls[cov]==k).mean() for k in (1,6,2,3,0)))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8))
