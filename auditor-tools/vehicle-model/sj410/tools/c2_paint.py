"""Suzuki SJ 410 Pick-up 1983 (K's model): flat colours on the texture. One paint key (the body), glass, matte black, brake lamps.
K 2026-11-30: the garbled letters on the bonnet's front stay; in each rear lamp the red parts are the brake lamp and the garbled middle is made one grey;
the small bump at the roof's front centre goes (painted here, levelled in b3b_flat); the windows are made flat (b4_win), the two upright bars behind the cab stay; the inside of the bed is all body colour."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
PAINT=(200,20,26); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255); LAMPGREY=(96,96,98)
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy').copy(); nrm=np.load('work/texnrm.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]; ax=np.abs(x)
# the bump at the roof's front centre (K): everything on the roof inside its box is paint
BUMP=(-0.08,0.08,0.14,0.445)   # x0, x1, z0, z1 (m), read off the close-up from above
bump=cov&(x>BUMP[0])&(x<BUMP[1])&(zz>BUMP[2])&(zz<BUMP[3])&(y>1.60)
print('roof bump: texels in the box %d, of them dark %d, other %d -> paint'%(int(bump.sum()),int((bump&(c0==2)).sum()),int((bump&(c0==0)).sum()))); c0[bump]=1
# the bump's nose hangs over the windscreen's top edge: there (z 0.40..0.48) each 5 mm step along the car takes the colour the roof and the screen have beside the box at that step
nose=cov&(x>BUMP[0])&(x<BUMP[1])&(zz>0.40)&(zz<0.48)&(y>1.50); side=cov&(ax>=BUMP[1])&(ax<BUMP[1]+0.06)&(zz>0.40)&(zz<0.48)&(y>1.50)
zb=np.floor((zz-0.40)/0.005).astype(int); changed=0
for b_ in range(16):
    sb=side&(zb==b_); nb_=nose&(zb==b_)
    if sb.sum()<20 or not nb_.any(): continue
    k=2 if (c0[sb]==2).mean()>0.5 else 1; changed+=int((c0[nb_]!=k).sum()); c0[nb_]=k
print('roof bump nose: texels given the colour beside them:',changed)
cls=np.zeros((T,T),np.uint8); cls[c0==2]=2; cls[c0==1]=1
def components(m,VOX):
    Pc=pos[m].astype(float); lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int)
    occ=np.zeros(tuple(ijk.max(0)+3),bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
    l=lab[tuple(ijk.T)]; return Pc,l,np.bincount(l,minlength=n+1),np.nonzero(m.ravel())[0]
# glass: dark components wholly above 1.10 m and inside the body's width (the windscreen, the door windows, the rear window; not the mirrors, not the bed's front)
m=(c0==2)&(y>0.95)&(ax<0.68); Pc,l,sz,idx=components(m,0.012)   # inside 0.68 m: the mirrors' black arms touch the door windows' rubbers and would join them
for r in np.argsort(-sz)[:20]:
    if r==0 or sz[r]<1500: continue
    q=Pc[l==r]; lo_,hi_=q.min(0),q.max(0)
    if lo_[1]<1.10 or np.abs(q[:,0]).max()>0.70: print('dark component, not a window:',sz[r],lo_.round(2),hi_.round(2)); continue
    sel=np.zeros(T*T,bool); sel[idx[l==r]]=True; cls[sel.reshape(T,T)]=3
    print('window',sz[r],lo_.round(2),hi_.round(2))
# tyres and wheels
keep=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k in wh:
    zc=fi['zf'] if k[0]=='F' else fi['zr']; cy=wh[k][1]*sy; r0=wh[k][2]
    rho=np.sqrt(((zz-zc)/s0)**2+((y-cy)/sy)**2)/r0          # in tyre radii, as supplied
    keep|=cov&(ax>0.45)&(rho<1.08)&((x>0)==(k[1]=='L'))
np.save('work/keep.npy',keep)
out=a.copy()
# rear lamps (K): inside each lamp's dark frame the red texels are the brake lamp; what lies between them (a garbled pattern) is made one grey.
# The lens is a box read off the close-up, 7 mm inside the frame (the frame does not close the lens off from the body's red, so it cannot be found by its pieces).
br=np.zeros((T,T),bool); grey=np.zeros((T,T),bool)
for s in (1,-1):
    lens=cov&(x*s>0.241)&(x*s<0.556)&(y>0.712)&(y<0.788)&(zz<-1.85)&(nz<-0.3)
    red=lens&(c0==1); br|=red; grey|=lens&~red   # a sliver of the lens's red between this box and the frame stays paint: a wider box caught the body's red outside the frame
    q=pos[red]; print('rear lamp %s: red %d texels, |x| %.3f..%.3f y %.3f..%.3f z %.3f..%.3f | between them %d'%('L' if s>0 else 'R',int(red.sum()),np.abs(q[:,0]).min(),np.abs(q[:,0]).max(),q[:,1].min(),q[:,1].max(),q[:,2].min(),q[:,2].max(),int((lens&~red).sum())))
br=ndi.binary_closing(br,np.ones((3,3)))&cov; grey&=~br
print('brake lamp texels %d | garbled middle made grey %d (of them dark %d)'%(int(br.sum()),int(grey.sum()),int((grey&(cls==2)).sum())))
cls[br]=0; out[br]=BRAKE; cls[grey]=0; out[grey]=LAMPGREY
lamps=cov&(ax>0.17)&(ax<0.62)&(y>0.65)&(y<0.85)&(zz<-1.85)
# specks: tiny clusters of other colours inside the paint are absorbed (under 40 texels, about 1 cm2; not amber, not near lamps, wheels or lettering)
oth=(cls==0)&cov&~br&~grey&(c0!=5)
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
prot=keep|lamps|(cov&(zz>1.5))|(cov&(zz<-1.9))
small=oth&(szk[labk]<40)&~prot
idx2=ndi.distance_transform_edt((cls==0)|~cov,return_distances=False,return_indices=True)
cls[small]=cls[idx2[0],idx2[1]][small]
print('absorbed small other texels',int(small.sum()))
dk=(cls==2)&cov; labd,nd=ndi.label(dk,np.ones((3,3))); szd=np.bincount(labd.ravel(),minlength=nd+1); szd[0]=0
ring=ndi.binary_dilation(dk,np.ones((5,5)))&~dk&cov; big=ndi.grey_dilation(labd,size=(5,5))
nb_all=np.bincount(big[ring],minlength=nd+1); nb_paint=np.bincount(big[ring&(cls==1)],minlength=nd+1)
okc=(szd>0)&(szd<40)&(nb_paint>0.8*np.maximum(nb_all,1)); speck=dk&okc[labd]&~prot
cls[speck]=1; print('dark specks inside the paint -> paint: %d clusters, %d texels'%(int(okc.sum()),int(speck.sum())))
# K 2026-11-30: everything inside the bed is body colour: the floor (0.80..0.84 m up), the side walls' inner faces, the bulkhead behind the cab with its holes, the tailgate's inner face, and what stands on them
bed=cov&(ax<0.69)&(zz>-1.97)&(zz<-0.50)&(y>0.79)&(y<1.15)
print('bed inside -> paint: %d texels, of them already paint %d, matte %d, other %d'%(int(bed.sum()),int((bed&(cls==1)).sum()),int((bed&(cls==2)).sum()),int((bed&(cls==0)).sum()))); cls[bed]=1
print('paint texels inside the wheels, left as they came:',int((keep&(cls==1)).sum())); cls[keep&(cls==1)]=0
out[cls==1]=PAINT; out[cls==2]=MATTE; out[cls==3]=GLASS
print('paint %.3f matte %.3f glass %.3f other %.3f'%tuple((cls[cov]==k).mean() for k in (1,2,3,0)))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8))
