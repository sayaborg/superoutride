"""Toyota Supra Turbo 1987 (K's model): flat colours on the texture. One paint key (the body), glass, matte black, brake lamps.
Chosen here, not K's: the panes are the near-black of the dark above the waist (the frames round them, a lighter dark, are matte); K 2026-11-30: of each rear lamp only the outer part, outward of the vertical divider, lights. Chosen here: the high lamp on the wing lights too."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
DIV=0.455   # the dark vertical divider in each rear lamp stands 0.445 to 0.455 m from the middle (read off the texture in 5 mm steps)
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
m=(c0==2)&(lum<17)&(y>0.84)&(ax<0.80)&(zz>-1.95); Pc,l,sz,idx=components(m,0.004)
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
# rear lamps: on the rear face, the lens is what the dark frame encloses (looked for on a 2 mm grid of x and y)
rear=cov&(nz<-0.4)&(zz<-2.05)&(y>0.60)&(y<0.92)&(ax>0.25)&(ax<0.86)
G=0.002; gx=np.floor((x+0.9)/G).astype(int); gy=np.floor((y-0.55)/G).astype(int); H,W=int(0.45/G),int(1.8/G)
br=np.zeros((T,T),bool); lensall=np.zeros((T,T),bool)
for s,nm in ((1,'left'),(-1,'right')):
    q=rear&(x*s>0); dk=q&(lum<62)&~((r>110)&(g<0.35*r))
    ring=np.zeros((H,W),bool); ring[gy[dk],gx[dk]]=True; ring=ndi.binary_closing(ring,np.ones((5,5)))
    lab,n=ndi.label(ring); szr=np.bincount(lab.ravel()); szr[0]=0; ring=lab==szr.argmax()
    inside=ndi.binary_fill_holes(ring)&~ring; lab,n=ndi.label(inside); szr=np.bincount(lab.ravel()); szr[0]=0; print('   enclosed pieces (cells)',sorted(szr[szr>50].tolist())); inside=(szr>1000)[lab]
    ys,xs=np.nonzero(inside); print('rear lamp %s: lens x %.3f..%.3f y %.3f..%.3f'%(nm,xs.min()*G-0.9,xs.max()*G-0.9+G,ys.min()*G+0.55,ys.max()*G+0.55+G))
    lens=q&inside[gy.clip(0,H-1),gx.clip(0,W-1)]; lensall|=lens
    red=lens&(r>100)&(r>1.5*g)&(r>1.3*b)&(ax>DIV); br|=red   # K 2026-11-30: only the part outward of the lens's vertical divider lights
    print('   lens %d texels, red -> brake %d, the rest left as it came %d'%(int(lens.sum()),int(red.sum()),int((lens&~red).sum())))
# the high lamp on the wing: the lighter red on the wing's rear face at the middle
hi=cov&(zz<-2.05)&(nz<-0.3)&(ax<0.09)&(y>0.92)&(y<1.02)&(r>120)&(g>22)&(r>1.5*g)
lab,n=ndi.label(ndi.binary_closing(hi,np.ones((3,3)))); szr=np.bincount(lab.ravel()); szr[0]=0; hi=(lab==szr.argmax())&cov
p=pos[hi]; print('high lamp: %d texels x %.3f..%.3f y %.3f..%.3f z %.3f..%.3f'%(int(hi.sum()),p[:,0].min(),p[:,0].max(),p[:,1].min(),p[:,1].max(),p[:,2].min(),p[:,2].max()))
hi=cov&(nz<-0.3)&(zz<p[:,2].max()+0.004)&(zz>p[:,2].min()-0.004)&(x>p[:,0].min())&(x<p[:,0].max())&(y>p[:,1].min())&(y<p[:,1].max())&(lum>30)   # its whole face: half of it came in the body's own red
print('high lamp, whole face: %d texels'%int(hi.sum()))
br|=hi; lensall|=hi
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
