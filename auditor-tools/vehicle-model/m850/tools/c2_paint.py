"""Morris 850 1960 (K's model): flat colours on the texture. One paint key (the body), glass, matte black, brake lamps.
K 2026-11-30 (the auditor's proposals, taken whole): the garbled wipers come off the windscreen, the red bleed on the bright parts is cleaned,
the brake lamps are the red lower lenses of the rear lamps only (the amber above them stays); emblems, grille, mirrors, filler cap, tail pipe as supplied.
K 2026-11-30: of the two upright lines in each door window only the forward one stays; the rear one is made glass."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
PAINT=(200,20,26); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy'); nrm=np.load('work/texnrm.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]; ax=np.abs(x)
cls=np.zeros((T,T),np.uint8); cls[c0==2]=2; cls[c0==1]=1
def components(m,VOX):
    Pc=pos[m].astype(float); lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int)
    occ=np.zeros(tuple(ijk.max(0)+3),bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
    l=lab[tuple(ijk.T)]; return Pc,l,np.bincount(l,minlength=n+1),np.nonzero(m.ravel())[0]
# glass: dark components wholly above the waist (the windscreen, the door and quarter windows, the rear window)
m=(c0==2)&(y>0.70); Pc,l,sz,idx=components(m,0.012)
for r in np.argsort(-sz)[:40]:
    if r==0 or sz[r]<3000: continue
    q=Pc[l==r]; lo_,hi_=q.min(0),q.max(0)
    if lo_[1]<0.74: print('dark component, not a window:',sz[r],lo_.round(2),hi_.round(2)); continue
    sel=np.zeros(T*T,bool); sel[idx[l==r]]=True; sel=sel.reshape(T,T); cls[sel]=3
    wind=abs(q[:,0].mean())<0.1 and q[:,2].mean()>0
    if wind: np.save('work/windbox.npy',np.array([lo_,hi_]))
    print('window',sz[r],lo_.round(2),hi_.round(2),'windscreen' if wind else '')
# the wipers (K): each lies along the bright strip at the foot of the windscreen, with a post down across the rubber to the scuttle and a streak on it.
# The strip's lower edge is fitted (even quartic in x, the posts thrown out); bright texels below it take the nearest colour that is not bright (rubber or paint).
from scipy.spatial import cKDTree
zone=cov&(ax<0.56)&(y>0.78)&(y<0.96)&(zz>0.40)&(zz<0.95)&(ny>-0.3)
bright=zone&(cls==0)
xb=np.round(x[bright]/0.01).astype(int); yb_=y[bright]; bins=np.unique(xb); lowy=np.array([np.percentile(yb_[xb==b_],2) for b_ in bins]); xs=bins*0.01
A=np.stack([np.ones_like(xs),xs**2,xs**4],1); k=np.ones(len(xs),bool)
for _ in range(8):
    cfit,*_=np.linalg.lstsq(A[k],lowy[k],rcond=None); res=lowy-A@cfit; k=res>-0.004
edge=cfit[0]+cfit[1]*x**2+cfit[2]*x**4
post=cov&(cls==0)&(zz>0.60)&(zz<0.95)&(((y<0.893)&(y>0.84)&(x>0.32)&(x<0.38))|((y<0.886)&(y>0.84)&(x>-0.262)&(x<-0.215)))   # the two posts, read off the close-up, undersides too
wip=(bright&(y<edge-0.004))|post
src=zone&(cls!=0); tree=cKDTree(pos[src]); _,nn=tree.query(pos[wip]); si=np.argwhere(src)[nn]
cls[wip]=cls[si[:,0],si[:,1]]
print('wipers: strip lower edge y = %.4f %+.4f x^2 %+.4f x^4 (%d of %d bins kept) | posts and streaks: %d texels -> paint %d, glass/rubber %d'%(cfit[0],cfit[1],cfit[2],int(k.sum()),len(k),int(wip.sum()),int((cls[wip]==1).sum()),int((cls[wip]!=1).sum())))
np.save('work/wipfit.npy',cfit)
# K 2026-11-30: each door window has two upright bright lines (z +0.085 and -0.133, read from the texels); the rear one is made glass
line=cov&(ax>0.5)&(ax<0.64)&(y>0.862)&(y<1.172)&(zz>-0.150)&(zz<-0.118)&(cls!=3)
print('door windows: rear upright line -> glass, texels left %d right %d'%(int((line&(x>0)).sum()),int((line&(x<0)).sum()))); cls[line]=3
# tyres and wheels
keep=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k in wh:
    zc=fi['zf'] if k[0]=='F' else fi['zr']; cy=wh[k][1]*sy; r0=wh[k][2]
    rho=np.sqrt(((zz-zc)/s0)**2+((y-cy)/sy)**2)/r0          # in tyre radii, as supplied
    keep|=cov&(ax>0.50)&(rho<1.08)&((x>0)==(k[1]=='L'))
np.save('work/keep.npy',keep)
out=a.copy()
# brake lamps: inside each rear lamp's bright rim, the red lenses below the amber one. Red pieces that do not reach the box's edge are lens; the body's red does.
br=np.zeros((T,T),bool)
for s in (1,-1):
    box=cov&(x*s>0.47)&(x*s<0.67)&(y>0.45)&(y<0.74)&(zz<-1.25)
    mm=box&(c0==1); Pc,l,sz,idx=components(mm,0.004); lo=np.array([0.47,0.45,-9]); hi=np.array([0.67,0.74,-1.25])
    for r in np.nonzero(sz)[0]:
        if r==0: continue
        q=Pc[l==r].copy(); q[:,0]*=s
        edge=(q[:,0].min()<lo[0]+0.008)|(q[:,0].max()>hi[0]-0.008)|(q[:,1].min()<lo[1]+0.008)|(q[:,1].max()>hi[1]-0.008)|(q[:,2].max()>hi[2]-0.008)
        if edge or sz[r]<200: continue
        sel=np.zeros(T*T,bool); sel[idx[l==r]]=True; br|=sel.reshape(T,T)
        print('rear lamp %s: red lens piece %d texels, |x| %.3f..%.3f y %.3f..%.3f z %.3f..%.3f'%('L' if s>0 else 'R',sz[r],q[:,0].min(),q[:,0].max(),q[:,1].min(),q[:,1].max(),q[:,2].min(),q[:,2].max()))
br=ndi.binary_closing(br,np.ones((3,3)))&cov
print('brake lamp texels',int(br.sum())); cls[br]=0; out[br]=BRAKE
lamps=cov&(((ax>0.45)&(ax<0.69)&(y>0.43)&(y<0.76)&(zz<-1.25))|((ax>0.42)&(ax<0.62)&(y>0.33)&(y<0.50)&(zz>1.2)))   # the rear lamps and the front indicators
# the red bleed on the bright parts (K): small red pieces ringed by bright texels take the nearest bright colour; pink texels beside the paint lose their tint
rd=(cls==1)&cov; labk,nk=ndi.label(rd,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
ring=ndi.binary_dilation(rd,np.ones((5,5)))&~rd&cov; big=ndi.grey_dilation(labk,size=(5,5))
nb_all=np.bincount(big[ring],minlength=nk+1); nb_oth=np.bincount(big[ring&(cls==0)],minlength=nk+1)
okc=(szk>0)&(szk<600)&(nb_oth>0.7*np.maximum(nb_all,1)); bleed=rd&okc[labk]&~lamps&~keep
idx0=ndi.distance_transform_edt(~((cls==0)&cov&~br),return_distances=False,return_indices=True)
out[bleed]=out[idx0[0],idx0[1]][bleed]; cls[bleed]=0
print('red bleed on bright parts -> the nearest bright colour: %d pieces, %d texels'%(int(okc.sum()),int(bleed.sum())))
r_,g_,b_=[out[...,k].astype(float) for k in range(3)]
pink=(cls==0)&cov&~br&~lamps&~keep&(r_>g_+35)&(r_>b_+35)&(g_>0.36*r_)&~(c0==5)&(y>0.20)
gv=((g_+b_)/2).astype(np.int32); out[pink]=np.stack([gv,gv,gv],2)[pink]; print('pink texels on bright parts, tint taken off:',int(pink.sum()))
# small clusters of other colours inside the paint are absorbed (dots and the like; not near lamps, wheels or the emblems)
oth=(cls==0)&cov&~br
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
prot=keep|lamps|(cov&(zz>1.2)&(ax<0.45))|(cov&(zz<-1.3)&(ax<0.2))
small=oth&(szk[labk]<150)&~prot
idx2=ndi.distance_transform_edt((cls==0)|~cov,return_distances=False,return_indices=True)
cls[small]=cls[idx2[0],idx2[1]][small]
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
