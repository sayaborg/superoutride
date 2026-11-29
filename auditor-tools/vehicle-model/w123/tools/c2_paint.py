"""Mercedes-Benz 240D 1977 (K's model): flat colours on the texture. One paint key (the body), glass, matte black, brake lamps.
K 2026-11-30: the moulding that runs straight along each side is body colour (the model had it bright on the left and, but for a short piece by the front lamp, already red on the right).
Chosen here, not K's: in each rear lamp the red of the rear-facing lens inward of 0.69 m is the brake lamp; the outer end and the lens's wrap onto the side stay as they came."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
PAINT=(200,20,26); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy').copy(); nrm=np.load('work/texnrm.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]; ax=np.abs(x)
r,g,b=[a[...,k].astype(float) for k in range(3)]; lum=(r+g+b)/3; sat=a.max(2)-a.min(2)
cls=np.zeros((T,T),np.uint8); cls[c0==2]=2; cls[c0==1]=1
def components(m,VOX):
    Pc=pos[m].astype(float); lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int)
    occ=np.zeros(tuple(ijk.max(0)+3),bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
    l=lab[tuple(ijk.T)]; return Pc,l,np.bincount(l,minlength=n+1),np.nonzero(m.ravel())[0]
# the side moulding (K): its line is read from the bright texels of the left side, a parabola of height against length; every texel of either side within the band that is not paint becomes paint
side=cov&(ax>0.75)&(zz>-2.50)&(zz<1.86)   # by place alone: the moulding's top face looks up, not sideways
brt=side&(c0==0)&(lum>120)&(sat<60)&(x>0)&(y>0.69)&(y<0.79)
zb=np.round(zz[brt]/0.05).astype(int); zs=[]; ys=[]
for k in np.unique(zb):
    q=y[brt][zb==k]
    if len(q)>40: zs.append(k*0.05); ys.append(np.median(q))
pc=np.polyfit(zs,ys,2); res=np.array(ys)-np.polyval(pc,zs)
print('moulding line: y = %.5f z2 + %.5f z + %.4f over z %.2f..%.2f, worst miss of a 5 cm step %.1f mm'%(pc[0],pc[1],pc[2],min(zs),max(zs),1000*np.abs(res).max()))
d=y-np.polyval(pc,zz); band=side&(np.abs(d)<0.030)
core=band&(c0==0); mould=ndi.binary_dilation(core,np.ones((7,7)))&band&(cls!=1)   # with the dark edge under it, not the door gaps away from it
for s,nm in ((1,'left'),(-1,'right')):
    q=mould&(x*s>0); print('moulding %s: %d texels -> paint (bright %d, dark %d), z %.3f..%.3f, height off the line %.1f..%.1f mm'%(nm,int(q.sum()),int((q&(c0==0)).sum()),int((q&(c0==2)).sum()),zz[q].min(),zz[q].max(),1000*d[q].min(),1000*d[q].max()))
cls[mould]=1
# glass: dark components above the waist and inside the body's width (not the mirrors)
m=(c0==2)&(y>0.90)&(ax<0.80); Pc,l,sz,idx=components(m,0.012)
for rr in np.argsort(-sz)[:20]:
    if rr==0 or sz[rr]<1500: continue
    q=Pc[l==rr]; lo_,hi_=q.min(0),q.max(0)
    if lo_[1]<0.93: print('dark component, not a window:',sz[rr],lo_.round(2),hi_.round(2)); continue
    sel=np.zeros(T*T,bool); sel[idx[l==rr]]=True; cls[sel.reshape(T,T)]=3
    print('window',sz[rr],lo_.round(2),hi_.round(2))
# tyres and wheels
keep=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k in wh:
    zc=fi['zf'] if k[0]=='F' else fi['zr']; cy=wh[k][1]*sy; r0=wh[k][2]
    rho=np.sqrt(((zz-zc)/s0)**2+((y-cy)/sy)**2)/r0          # in tyre radii, as supplied
    keep|=cov&(ax>0.55)&(rho<1.08)&((x>0)==(k[1]=='L'))
np.save('work/keep.npy',keep)
out=a.copy()
# rear lamps: the lens is read off the close-ups: 0.622..0.727 m up, outward of 0.312 m, and on the side behind a slanted front edge (2.3425 m behind the middle at its foot, 2.405 m at its top)
lens=cov&(y>0.622)&(y<0.727)&(ax>0.312)&(ax<0.87)&(-zz>2.3465+(y-0.624)/0.106*0.0625)&(y>0.30)
redl=lens&(nz<-0.5)&(ax<0.69)&(r>90)&(g<0.35*r)&(b<0.35*r)   # inward of 0.69 m (outward of it the lens is the amber turn lamp on the left and a redder one on the right, as the model came)
br=np.zeros((T,T),bool)
for s in (1,-1):
    q=redl&(x*s>0); p=pos[q]; br|=q
    print('rear lamp %s: lens %d texels, brake (rear-facing red) %d, |x| %.3f..%.3f y %.3f..%.3f z %.3f..%.3f'%('L' if s>0 else 'R',int((lens&(x*s>0)).sum()),int(q.sum()),np.abs(p[:,0]).min(),np.abs(p[:,0]).max(),p[:,1].min(),p[:,1].max(),p[:,2].min(),p[:,2].max()))
br=ndi.binary_closing(br,np.ones((3,3)))&lens
print('brake lamp texels %d | the rest of the lenses, left as they came: %d (of them red by the first sorting %d)'%(int(br.sum()),int((lens&~br).sum()),int((lens&~br&(c0==1)).sum())))
cls[lens]=0; out[br]=BRAKE
# the dark strip under each lens came mottled (dark grey and near-black): it is made matte whole
strip=cov&(nz<-0.3)&(zz<-2.40)&(y>0.583)&(y<=0.622)&(ax>0.300)&(ax<0.83)&(cls!=1)
print('strip under the rear lamps -> matte: %d texels (were other %d)'%(int(strip.sum()),int((strip&(cls==0)).sum()))); cls[strip]=2
# specks: tiny clusters of other colours inside the paint are absorbed (under 40 texels; not amber, not near lamps, wheels or the ends)
oth=(cls==0)&cov&~lens&(c0!=5)
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
prot=keep|lens|(cov&(zz>1.85))|(cov&(zz<-2.40))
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
