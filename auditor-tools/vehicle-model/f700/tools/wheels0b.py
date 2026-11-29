"""Tyre circles on the source model (model units). Adapted from the C3/F-150 wheels0.py: no weld, dual rear tyres."""
import sys, numpy as np, trimesh
d=np.load('work/mesh0.npz'); X,UV=d['V'],d['UV']
tex=np.asarray(trimesh.load('in/red_truck_3d_model.glb',process=False).dump()[0].visual.material.baseColorTexture.convert('RGB')).astype(int)
T=tex.shape[0]; C=tex[np.clip((1-UV[:,1]%1)*T,0,T-1).astype(int),np.clip((UV[:,0]%1)*T,0,T-1).astype(int)]; lum=C.mean(1)
def fit(z,y):
    A_=np.stack([2*z,2*y,np.ones(len(z))],1); b=z*z+y*y
    for _ in range(8):
        s,*_=np.linalg.lstsq(A_,b,rcond=None); cz,cy=s[0],s[1]; r=np.sqrt(s[2]+cz*cz+cy*cy)
        res=np.hypot(z-cz,y-cy)-r; k=np.abs(res)<max(3*np.std(res),0.0005); A_,b,z,y=A_[k],b[k],z[k],y[k]
    return cz,cy,r,np.std(res)
out={}
for ax,z0 in (('F',float(sys.argv[1])),('R',float(sys.argv[2]))):
    for side,sx in (('L',1),('R',-1)):
        xa=X[:,0]*sx
        near=(np.abs(X[:,2]-z0)<0.085)&(X[:,1]<0.15)&(xa>0.07)&(lum<70)
        g=near&(X[:,1]<0.008)
        h,e=np.histogram(xa[g],bins=65,range=(0.06,0.19)); occ=h>h.max()*0.05
        runs=[]; i=0
        while i<len(occ):
            if occ[i]:
                j=i
                while j+1<len(occ) and occ[j+1]: j+=1
                runs.append((e[i],e[j+1])); i=j+1
            else: i+=1
        print(ax+side,'contact bands |x|:',[(round(a,4),round(b,4)) for a,b in runs])
        xin,xout=runs[0][0] if ax=="F" else runs[-1][0],runs[-1][1]                      # outer tyre
        y0=0.068; rr=np.hypot(X[:,1]-y0,X[:,2]-z0)
        s=near&(xa>xin+0.25*(xout-xin))&(xa<xout-0.25*(xout-xin))&(rr>0.060)&(rr<0.074)&(X[:,1]<y0)
        z,y=X[s,2],X[s,1]; ang=np.round(np.degrees(np.arctan2(y-y0,z-z0))/2).astype(int); keep=np.zeros(len(z),bool)
        for a in np.unique(ang):
            mm=ang==a; keep[np.nonzero(mm)[0][rr[s][mm]>=np.percentile(rr[s][mm],90)]]=True
        cz,cy,r,sd=fit(z[keep],y[keep])
        print('   outer tyre x %.4f..%.4f width %.4f | centre z %.4f y %.4f r %.4f sd %.5f n %d | flat cut %.4f'%(xin,xout,xout-xin,cz,cy,r,sd,keep.sum(),r-cy))
        out[ax+side]=(cz,cy,r,runs)
np.save('work/wheels0.npy',out,allow_pickle=True)
zf=(out['FL'][0]+out['FR'][0])/2; zr=(out['RL'][0]+out['RR'][0])/2; r=np.mean([v[2] for v in out.values()])
print('wheelbase %.4f  mean r %.4f  dia/wheelbase %.4f (real 9.00-20: 1.018..1.038 / 4.343 = 0.234..0.239)'%(zf-zr,r,2*r/(zf-zr)))
