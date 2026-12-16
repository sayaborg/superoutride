import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
PAINT=(231,10,14); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy'); nrm=np.load('work/texnrm.npy') if False else None
w=np.load('work/weld.npz'); J=w['J']; X1=np.load('work/X1.npy')
fn=np.cross(X1[J[:,1]]-X1[J[:,0]],X1[J[:,2]]-X1[J[:,0]]); fn/=np.linalg.norm(fn,axis=1,keepdims=True)+1e-20
nrm=np.zeros((T,T,3),np.float32); nrm[cov]=fn[tb[cov]]; np.save('work/texnrm.npy',nrm)
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; ny=nrm[...,1]; nz=nrm[...,2]
blue=c0==1; dark=c0==2
cls=np.zeros((T,T),np.uint8); cls[blue]=1; cls[dark]=2
# the inside of the box: everything becomes paint (K)
bed=cov&(zz<-0.375)&(zz>-2.915)&(np.abs(x)<0.945)&(y>0.74)&(y<1.42)&(ny>-0.5)
print('box interior texels',int(bed.sum()),'of which were not paint',int((bed&~blue).sum()))
cls[bed]=1
# tailgate letters: colour only (K: the relief stays)
tg=cov&(zz<-2.90)&(np.abs(x)<0.80)&(y>0.76)&(y<0.95)&~blue
print('tailgate lettering texels to paint',int(tg.sum())); cls[tg]=1
# glass: the cab's dark components
m=(cls==2)&(y>1.10)&(zz>-0.34)&(np.abs(x)<1.04); Pc=pos[m].astype(float); VOX=0.012; lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int); shp=tuple(ijk.max(0)+3)
occ=np.zeros(shp,bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
l=lab[tuple(ijk.T)]; sz=np.bincount(l,minlength=n+1); green=[]
for r in np.argsort(-sz)[:12]:
    if r==0 or sz[r]<3000: continue
    q=Pc[l==r]; ok=sz[r]>20000
    print('dark component',r,sz[r],q.min(0).round(2),q.max(0).round(2),'GLASS' if ok else '')
    if ok: green.append(r)
gv=np.isin(lab,green)
allijk=np.floor((np.nan_to_num(pos.reshape(-1,3).astype(float),nan=-99)-lo)/VOX).astype(int)
ok=((allijk>=0)&(allijk<np.array(shp))).all(1); ing=np.zeros(T*T,bool); ing[ok]=gv[tuple(allijk[ok].T)]; ing=ing.reshape(T,T)&cov
cls[ing&(cls==2)&m]=3
# tyres (for the wheel step)
keep=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k,(cz,cy,r,xin,xout) in wh.items():
    zc=fi['zf'] if k[0]=='F' else fi['zr']
    rho=np.sqrt(((zz-zc))**2+((y-cy*sy)*s0/sy)**2)
    keep|=cov&(np.abs(x)>0.66)&(rho<r*s0+0.02)&((x>0)==(k[1]=='L'))
np.save('work/keep.npy',keep)
out=a.copy()
# brake lamps: the red of the rear lamps
br=cov&(c0==4)&(zz<-2.75)&(np.abs(x)>0.80)&(y>0.70)&(y<1.10)
br=ndi.binary_closing(br,np.ones((5,5)))&cov&(zz<-2.75)
br&=~((np.abs(nrm[...,0])>0.8)&(y>1.0))
out[br]=BRAKE; cls[br]=0
for s in (1,-1):
    q=pos[br&(x*s>0)]; print('brake lamp',s,int((br&(x*s>0)).sum()),'x %.3f..%.3f y %.3f..%.3f'%tuple(np.percentile(q[:,:2],[1,99],axis=0).T.ravel()))
# small clusters of other colours inside flat colours are absorbed
oth=(cls==0)&cov&~br
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
small=oth&(szk[labk]<150)
idx=ndi.distance_transform_edt((cls==0)|~cov,return_distances=False,return_indices=True)
cls[small]=cls[idx[0],idx[1]][small]
print('absorbed small other texels',int(small.sum()))
bm=cov&(y>0.38)&(((zz<-2.75)&(y<0.632))|((zz>2.33)&(y<0.64)))&(cls==1); print('paint-coloured texels on the bumpers, left as they came:',int(bm.sum())); cls[bm]=0
print('paint texels inside the wheels, left as they came:',int((keep&(cls==1)).sum())); cls[keep&(cls==1)]=0
out[cls==1]=PAINT; out[cls==2]=MATTE; out[cls==3]=GLASS
print('paint %.3f matte %.3f glass %.3f other %.3f'%tuple((cls[cov]==k).mean() for k in (1,2,3,0)))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8))
