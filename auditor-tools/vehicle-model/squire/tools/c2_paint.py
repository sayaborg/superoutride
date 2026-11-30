"""Ford LTD Country Squire 1979 (K's model, Pastel Chamois with wood panels): flat colours on the texture.
Two paint keys: the body (the model's own chamois) and the wood of the panels; glass, matte black, brake lamps.
Chosen here, not K's: the wood is a paint key of its own (one brown; the grain goes), so it keeps its colour under every livery;
the light trim round the wood panels is body colour; the brake lamps are the red lenses of the two rear lamps.
K 2026-11-30: the wood is one colour under every livery and everything else of the body is the body's key; the luggage rack is silver;
round the rear window and every side window, from the glass outward: a bright moulding, matte black, a bright moulding."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
PAINT=(236,208,122); WOOD=(92,48,26); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255); SILVER=(196,198,202)
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy').copy(); nrm=np.load('work/texnrm.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]; ax=np.abs(x)
r,g,b=[a[...,k].astype(float) for k in range(3)]
cls=np.zeros((T,T),np.uint8); cls[c0==2]=2; cls[c0==1]=1; cls[c0==6]=4
def components(m,VOX):
    Pc=pos[m].astype(float); lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int)
    occ=np.zeros(tuple(ijk.max(0)+3),bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
    l=lab[tuple(ijk.T)]; return Pc,l,np.bincount(l,minlength=n+1),np.nonzero(m.ravel())[0]
# tyres and wheels (as supplied but for the tyres' black)
keep=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k_ in wh:
    zc=fi['zf'] if k_[0]=='F' else fi['zr']; cy=wh[k_][1]*sy; r0=wh[k_][2]
    rho=np.sqrt(((zz-zc)/s0)**2+((y-cy)/sy)**2)/r0          # in tyre radii, as supplied
    keep|=cov&(ax>0.60)&(rho<1.06)&((x>0)==(k_[1]=='L'))
np.save('work/keep.npy',keep)
# glass: the panes themselves. The dark above the waist is split at 4 mm, which the bright line round each pane is wide enough to cut: the eight pieces over 40,000 texels are the panes
m=(c0==2)&(y>0.85)&(ax<0.98)&(y<1.36); Pc,l,sz,idx=components(m,0.004)
pid=np.zeros(T*T,np.int16); names={}
for i,rr in enumerate([q for q in np.argsort(-sz) if q and sz[q]>40000]):
    q=Pc[l==rr]; c=q.mean(0)
    names[i+1]=('windscreen' if c[2]>0.2 and abs(c[0])<0.3 else 'rear window' if c[2]<-2.4 else ('left' if c[0]>0 else 'right')+(' front door' if c[2]>-0.4 else ' rear door' if c[2]>-1.22 else ' quarter'))
    pid[idx[l==rr]]=i+1; print('pane %-18s %7d texels'%(names[i+1],sz[rr]),q.min(0).round(2),q.max(0).round(2))
pid=pid.reshape(T,T); cls[pid>0]=3; np.save('work/panes.npy',pid)
# the surrounds (K): from the glass outward a bright moulding, matte black, a bright moulding, on what is not yellow and not wood round a pane.
# The first 17 mm from the glass are the inner moulding. Round a side pane the black runs to 34 mm and the outer moulding to 52 mm
# (the model has these bands, broken and uneven: bright to 16 mm, dark from 16 to 35 mm, bright from 35 to about 50 mm).
# Round the rear window the black is wider above and below, so there the outer moulding is the last 16 mm before the yellow begins (looked for to 90 mm from the glass).
# Not the windscreen: its frame is bright only.
ws=[k for k,v in names.items() if v=='windscreen'][0]; rw=[k for k,v in names.items() if v=='rear window'][0]
sel=(pid>0)&(pid!=ws); pp=pos[sel][::2].astype(float); pi=pid[sel][::2]; tree=cKDTree(pp)
tan0=cov&(c0==0)&(r>105)&(g>0.70*r)&(g<0.97*r)&(b<0.80*r)&(r-b>30)&~keep&(y>0.30)   # shaded yellow, sorted with the other colours at first: body all the same
cand=cov&(pid==0)&(c0!=1)&(c0!=6)&~tan0&(y>0.80)&(y<1.45)&(ax<1.0)&(zz<0.75)
ci=np.nonzero(cand.ravel())[0]; P=pos.reshape(-1,3)[ci].astype(float)
d1,j1=tree.query(P,distance_upper_bound=0.09); ok=np.isfinite(d1); own=np.where(ok,pi[np.minimum(j1,len(pi)-1)],0)
ok&=(d1<0.056)|((own==rw)&(np.abs(P[:,0])<0.69))
d2=np.full(len(P),9.0)                                    # the nearest other pane
for k in names:
    if k==ws: continue
    q=ok&(own!=k)
    if q.any(): dk_,_=cKDTree(pp[pi==k]).query(P[q],distance_upper_bound=0.2); d2[q]=np.minimum(d2[q],dk_)
yel=cov&((c0==1)|tan0)&(y>0.75)&(y<1.47)&(zz<0.8); ty=cKDTree(pos[yel][::2].astype(float)); dy,_=ty.query(P,distance_upper_bound=0.05)
edge=np.minimum(dy,np.where(d2<0.2,(d2-d1)/2,9.0))
rear=ok&(own==rw); side=ok&(own!=rw)&(d1<0.052)
zc=np.zeros(len(P),np.uint8); zc[(rear|side)&(d1<0.017)]=1
zc[side&(d1>=0.034)]=3                                     # a side pane's outer moulding lies 34 to 52 mm out, as the model has it (a thin dark line outside it stays)
zc[rear&(d1>=0.017)&(edge<0.016)]=3                        # the rear window's black is wider above and below: its outer moulding is the last 16 mm before the yellow
zc[(rear|side)&(zc==0)]=2
zz_=np.zeros(T*T,np.uint8); zz_[ci]=zc; zz_=zz_.reshape(T,T); z1,z2,z3=(zz_==1),(zz_==2),(zz_==3)
for nm,zn,to in (('inner moulding',z1,'silver'),('black band',z2,'matte'),('outer moulding',z3,'silver')):
    print('window surrounds, %s: %d texels -> %s (they were dark %d, bright or other %d)'%(nm,int(zn.sum()),to,int((zn&(c0==2)).sum()),int((zn&(c0!=2)).sum())))
cls[z1|z3]=5; cls[z2]=2; fixed=z1|z2|z3|(pid>0)
# the luggage rack (K): silver, whole. It is what stands on the roof behind the front doors and is not the roof's yellow
rack=cov&(y>1.352)&(zz<-0.95)&(zz>-2.56)&(ax<0.66)&(c0!=1)&~fixed   # its yellowish highlights too: the roof's own yellow is the first sorting's
print('luggage rack -> silver: %d texels (they were wood %d, dark %d, bright or other %d)'%(int(rack.sum()),int((rack&(c0==6)).sum()),int((rack&(c0==2)).sum()),int((rack&~np.isin(c0,(2,6))).sum())))
cls[rack]=5; fixed|=rack
# the light trim round the wood panels and the shaded yellow the first sorting missed: tan texels (not grey, not amber) on the body become paint
tan=cov&(cls==0)&(c0!=5)&(r>105)&(g>0.70*r)&(g<0.97*r)&(b<0.80*r)&(r-b>30)&~keep&(y>0.30)&~fixed
print('tan texels (the trim round the wood, shaded yellow) -> paint: %d'%int(tan.sum())); cls[tan]=1
out=a.copy()
# rear lamps: the red and orange-red lenses on the rear face are the brake lamp (the small red markers on the sides stay as supplied)
redd=cov&(r>120)&(g<0.45*r)&(b<0.4*r)
br=redd&(ax>0.74)&(ax<0.90)&(y>0.55)&(y<0.85)&(zz<-2.70)
for s in (1,-1):
    q=pos[br&(x*s>0)]; print('rear lamp %s: %d texels -> brake lamp, |x| %.3f..%.3f y %.3f..%.3f z %.3f..%.3f'%('L' if s>0 else 'R',len(q),np.abs(q[:,0]).min(),np.abs(q[:,0]).max(),q[:,1].min(),q[:,1].max(),q[:,2].min(),q[:,2].max()))
br=ndi.binary_closing(br,np.ones((3,3)))&cov; cls[br]=0; out[br]=BRAKE; print('brake lamp texels',int(br.sum()))
# specks: tiny clusters of other colours inside the paint or the wood are absorbed (under 40 texels; not amber, not near lamps, wheels or the ends)
lamps=cov&(zz<-2.55)&(ax>0.70)&(y>0.50)&(y<0.90)
oth=(cls==0)&cov&~br&(c0!=5)&~fixed
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
prot=keep|lamps|fixed|(cov&(zz>2.25))
small=oth&(szk[labk]<40)&~prot
idx2=ndi.distance_transform_edt((cls==0)|~cov,return_distances=False,return_indices=True)
cls[small]=cls[idx2[0],idx2[1]][small]
print('absorbed small other texels',int(small.sum()))
dk=(cls==2)&cov; labd,nd=ndi.label(dk,np.ones((3,3))); szd=np.bincount(labd.ravel(),minlength=nd+1); szd[0]=0
ring=ndi.binary_dilation(dk,np.ones((5,5)))&~dk&cov; big=ndi.grey_dilation(labd,size=(5,5))
nb_all=np.bincount(big[ring],minlength=nd+1); nb_paint=np.bincount(big[ring&(cls==1)],minlength=nd+1); nb_wood=np.bincount(big[ring&(cls==4)],minlength=nd+1)
# the grain's darkest lines were sorted with the black: dark pieces of any size (up to 30,000 texels) with wood on six tenths of their edge are wood
okw=(szd>0)&(szd<30000)&(nb_wood>0.6*np.maximum(nb_all,1)); grain=dk&okw[labd]&~keep
cls[grain]=4; print('dark grain lines inside the wood -> wood: %d pieces, %d texels'%(int(okw.sum()),int(grain.sum())))
tgw=cov&(cls==2)&(ax<0.665)&(y>0.585)&(y<0.808)&(zz<-2.6)&(nz<-0.5)   # what dark is left on the tailgate's wood panel (it touched the panel's edge)
cls[tgw]=4; print('dark left on the tailgate\'s panel -> wood: %d texels'%int(tgw.sum()))
for kk,nb_k,nm in ((1,nb_paint,'paint'),(4,nb_wood,'wood')):
    okc=(szd>0)&(szd<40)&(nb_k>0.8*np.maximum(nb_all,1)); speck=dk&okc[labd]&~prot
    cls[speck]=kk; print('dark specks inside the %s -> %s: %d clusters, %d texels'%(nm,nm,int(okc.sum()),int(speck.sum())))
print('paint and wood texels inside the wheels, left as they came:',int((keep&np.isin(cls,(1,4))).sum())); cls[keep&np.isin(cls,(1,4))]=0
out[cls==1]=PAINT; out[cls==4]=WOOD; out[cls==2]=MATTE; out[cls==3]=GLASS; out[cls==5]=SILVER
print('paint %.3f wood %.3f matte %.3f glass %.3f silver %.3f other %.3f'%tuple((cls[cov]==k).mean() for k in (1,4,2,3,5,0)))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8))
