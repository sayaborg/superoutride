"""Ford Cargo CF6000: tyre circles on K's model (model units), from the lower arc of each outer tyre; dual rear tyres.
Writes work/wheels0.npy: {FL,FR,RL,RR: (centre z, centre y, radius, [contact bands in |x|])}."""
import sys, numpy as np
w=np.load('work/weld.npz'); X=w['X']; lum=w['Cw'].mean(1)
def fit(z,y):
    A_=np.stack([2*z,2*y,np.ones(len(z))],1); b=z*z+y*y
    for _ in range(8):
        s,*_=np.linalg.lstsq(A_,b,rcond=None); cz,cy=s[0],s[1]; r=np.sqrt(s[2]+cz*cz+cy*cy)
        res=np.hypot(z-cz,y-cy)-r; k=np.abs(res)<max(3*np.std(res),0.0005); A_,b,z,y=A_[k],b[k],z[k],y[k]
    return cz,cy,r,np.std(res)
out={}
for ax,z0 in (('F',0.3494),('R',-0.1917)):
    for side,sx in (('L',1),('R',-1)):
        xa=X[:,0]*sx
        near=(np.abs(X[:,2]-z0)<0.085)&(X[:,1]<0.15)&(xa>0.06)&(lum<70)
        g=near&(X[:,1]<0.006)
        h,e=np.histogram(xa[g],bins=70,range=(0.06,0.14)); occ=h>h.max()*0.05
        runs=[]; i=0
        while i<len(occ):
            if occ[i]:
                j=i
                while j+1<len(occ) and occ[j+1]: j+=1
                runs.append((e[i],e[j+1])); i=j+1
            else: i+=1
        runs=[r for r in runs if r[1]-r[0]>0.008]
        xin,xout=runs[-1]
        y0=0.055; rr=np.hypot(X[:,1]-y0,X[:,2]-z0)
        s=near&(xa>xin+0.25*(xout-xin))&(xa<xout-0.25*(xout-xin))&(rr>0.046)&(rr<0.062)&(X[:,1]<y0)
        z,y=X[s,2],X[s,1]; ang=np.round(np.degrees(np.arctan2(y-y0,z-z0))/2).astype(int); keep=np.zeros(len(z),bool)
        for a in np.unique(ang):
            mm=ang==a; keep[np.nonzero(mm)[0][rr[s][mm]>=np.percentile(rr[s][mm],90)]]=True
        cz,cy,r,sd=fit(z[keep],y[keep])
        print(ax+side,'bands',[(round(a,4),round(b,4)) for a,b in runs],'| outer tyre centre z %.4f y %.4f r %.4f sd %.5f n %d | flat cut %.4f'%(cz,cy,r,sd,keep.sum(),r-cy))
        out[ax+side]=(cz,cy,r,runs)
np.save('work/wheels0.npy',out,allow_pickle=True)
zf=(out['FL'][0]+out['FR'][0])/2; zr=(out['RL'][0]+out['RR'][0])/2; r=np.mean([v[2] for v in out.values()])
print('wheelbase %.4f mean r %.4f'%(zf-zr,r))
