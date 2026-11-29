import numpy as np
w=np.load('work/weld.npz'); J=w['J']; X=np.load('work/X3.npy'); wbv=np.load('work/wbody.npy')
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); wb=z['wb'].astype(np.float64); cov=tb>=0; T=4096
t=tb[cov]; ww=wb[cov]
pos=np.full((T,T,3),np.nan,np.float32); pos[cov]=(X[J[t,0]]*ww[:,0:1]+X[J[t,1]]*ww[:,1:2]+X[J[t,2]]*ww[:,2:3]).astype(np.float32)
fn=np.cross(X[J[:,1]]-X[J[:,0]],X[J[:,2]]-X[J[:,0]]); fn/=np.linalg.norm(fn,axis=1,keepdims=True)+1e-20
nrm=np.zeros((T,T,3),np.float32); nrm[cov]=fn[t]
bw=np.zeros((T,T),np.float32); bw[cov]=(wbv[J[t,0]]*ww[:,0]+wbv[J[t,1]]*ww[:,1]+wbv[J[t,2]]*ww[:,2])
np.save('work/texpos.npy',pos); np.save('work/texnrm.npy',nrm); np.save('work/texbw.npy',bw)
a=np.load('work/tex0.npy').astype(int); r,g,b=a[...,0],a[...,1],a[...,2]; x,y,zz=pos[...,0],pos[...,1],pos[...,2]
pan=cov&(bw>0.99)&(nrm[...,0]<-0.7)&(x<-1.15)&(y>1.30)&(y<3.30)&(zz>-4.0)&(zz<0.25)
print('master panel texels',pan.sum())
# colour clusters on the master panel
from scipy.cluster.vq import kmeans2
c,l=kmeans2(a[pan][::7].astype(float),8,seed=1,minit='++'); n=np.bincount(l,minlength=8)
for i in np.argsort(-n): print('  cluster',c[i].round(),'share %.3f'%(n[i]/n.sum()))
rear=cov&(zz<-3.3)&(nrm[...,2]<-0.3)&(r>150)&(g<90)&(b<90)
from scipy import ndimage as ndi
P=pos[rear]; print('rear red texels',rear.sum())
h,xe,ye=np.histogram2d(P[:,0],P[:,1],bins=[26,14],range=[[-1.3,1.3],[0.3,3.5]])
for j in range(13,-1,-1): print('y %.2f '%ye[j],''.join('%5d'%v for v in h[:,j]))
amb=cov&(r>190)&(g>90)&(g<200)&(b<90)&~pan&~(cov&(bw>0.99)&(nrm[...,0]>0.7)&(x>1.15)&(y>1.3)&(y<3.3))
P=pos[amb]; print('amber texels off the panels',amb.sum(),'mean colour',a[amb].mean(0).round())
