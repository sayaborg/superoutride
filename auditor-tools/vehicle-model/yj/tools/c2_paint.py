"""Jeep Wrangler 1987 (K's model, with a driver and a bikini top): flat colours on the texture. One paint key (the body), glass, matte black, brake lamps.
Chosen here, not K's: the driver stays as supplied (his red jacket and cap are not the paint); the windscreen is the only glass; the brake lamps are the red of the two rear lamps."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
PAINT=(200,20,26); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy').copy(); nrm=np.load('work/texnrm.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]; ax=np.abs(x)
cls=np.zeros((T,T),np.uint8); cls[c0==2]=2; cls[c0==1]=1
def components(m,VOX):
    Pc=pos[m].astype(float); lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int)
    occ=np.zeros(tuple(ijk.max(0)+3),bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
    l=lab[tuple(ijk.T)]; return Pc,l,np.bincount(l,minlength=n+1),np.nonzero(m.ravel())[0]
# the red pieces that do not touch the body: the driver's jacket and cap (inside the cab's left half) stay as supplied; the two rear lamps' red is the brake lamp
out=a.copy(); br=np.zeros((T,T),bool); drv=np.zeros((T,T),bool)
m=(c0==1); Pc,l,sz,idx=components(m,0.010); main=np.argmax(sz[1:])+1
for r in np.argsort(-sz):
    if r==0 or r==main or sz[r]<30: continue
    q=Pc[l==r]; lo_,hi_=q.min(0),q.max(0); sel=np.zeros(T*T,bool); sel[idx[l==r]]=True; sel=sel.reshape(T,T)
    if lo_[0]>-0.02 and hi_[0]<0.72 and lo_[1]>0.90 and hi_[1]<1.62 and lo_[2]>-0.80 and hi_[2]<0.12:
        drv|=sel
        if sz[r]>800: print('driver, as supplied: red piece of %d texels'%sz[r],lo_.round(2),hi_.round(2))
    elif hi_[2]<-1.84 and lo_[1]>0.74 and hi_[1]<0.95 and np.abs(q[:,0]).min()>0.48 and np.abs(q[:,0]).max()<0.66:
        br|=sel; print('rear lamp %s: red %d texels -> brake lamp, |x| %.3f..%.3f y %.3f..%.3f'%('L' if q[:,0].mean()>0 else 'R',sz[r],np.abs(q[:,0]).min(),np.abs(q[:,0]).max(),lo_[1],hi_[1]))
    elif sz[r]>800: print('red piece apart from the body, left paint: %d texels'%sz[r],lo_.round(2),hi_.round(2))
print('driver texels kept as supplied: %d'%int(drv.sum())); cls[drv]=0
br=ndi.binary_closing(br,np.ones((3,3)))&cov; cls[br]=0; out[br]=BRAKE; print('brake lamp texels',int(br.sum()))
# glass: the windscreen only. Its plane is fitted to the dark texels that face forward; the dark within 22 mm of the plane inside the frame is glass, both faces (with the rubber round it)
mf=(c0==2)&(ax<0.70)&(zz>0.0)&(zz<0.8)&(y>1.22)&(y<1.64)&(nz>0.5)
A=np.stack([y[mf],np.ones(int(mf.sum()))],1); c,*_=np.linalg.lstsq(A,zz[mf],rcond=None); res=zz[mf]-A@c
for _ in range(4):
    k=np.abs(res)<0.01; c,*_=np.linalg.lstsq(A[k],zz[mf][k],rcond=None); res=zz[mf]-A@c
d=zz-(c[0]*y+c[1])
glass=cov&(c0==2)&(np.abs(d)<0.022)&(ax<0.72)&(y>1.205)&(y<1.655)
print('windscreen plane: z = %.4f y + %.4f (%.0f%% of the forward-facing dark within 1 cm) | glass texels %d, facing forward %d, facing back %d'%(c[0],c[1],100*k.mean(),int(glass.sum()),int((glass&(nz>0)).sum()),int((glass&(nz<=0)).sum())))
cls[glass]=3
# tyres and wheels
keep=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k_ in wh:
    zc=fi['zf'] if k_[0]=='F' else fi['zr']; cy=wh[k_][1]*sy; r0=wh[k_][2]
    rho=np.sqrt(((zz-zc)/s0)**2+((y-cy)/sy)**2)/r0          # in tyre radii, as supplied
    keep|=cov&(ax>0.50)&(rho<1.06)&((x>0)==(k_[1]=='L'))
np.save('work/keep.npy',keep)
# specks: tiny clusters of other colours inside the paint are absorbed (under 40 texels; not amber, not near lamps, wheels, the driver or the ends)
lamps=cov&(zz<-1.80)&(ax>0.45)&(ax<0.70)&(y>0.72)&(y<0.97)
cab=cov&(ax<0.72)&(y>0.85)&(zz>-0.85)&(zz<0.30)
oth=(cls==0)&cov&~br&~drv&(c0!=5)
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
prot=keep|lamps|cab|(cov&(zz>1.45))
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
