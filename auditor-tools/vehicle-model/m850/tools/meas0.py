import sys; sys.path.insert(0,'tools')
import view, numpy as np
js,binb,P,UV,I,img=view.mesh('in/mini-src.glb'); C=view.tex(UV,img(0)); lum=C.mean(1)
x,y,z=P.T
g=y<0.003
print('ground verts',g.sum(),'z clusters:')
for s,nm in ((1,'front'),(-1,'rear')):
    m=g&(z*s>0); print(nm,'contact z mean %.4f (%.4f..%.4f) |x| %.4f..%.4f'%(z[m].mean(),z[m].min(),z[m].max(),np.abs(x[m]).min(),np.abs(x[m]).max()))
zf=z[g&(z>0)].mean(); zr=z[g&(z<0)].mean(); print('wheelbase(model) %.4f'%(zf-zr))
# tyre: dark, mid-tread
for nm,zc in (('front',zf),('rear',zr)):
    for sx in (1,-1):
        xa=x*sx; t=(lum<70)&(np.abs(z-zc)<0.12)&(y<0.2)&(xa>0.12)
        tg=t&(y<0.01); xin,xout=np.percentile(xa[tg],1),np.percentile(xa[tg],99)
        m=t&(xa>xin+0.3*(xout-xin))&(xa<xout-0.3*(xout-xin))
        # lower arc points: outer envelope by angle around a guess centre
        zz,yy=z[m],y[m]; y0=0.075
        ang=np.round(np.degrees(np.arctan2(yy-y0,zz-zc))/2).astype(int); rr=np.hypot(zz-zc,yy-y0); keep=np.zeros(len(zz),bool)
        for a in np.unique(ang):
            mm=ang==a; keep[np.nonzero(mm)[0][rr[mm]>=np.percentile(rr[mm],92)]]=True
        keep&=(yy<0.06)&(yy>0.003)
        A=np.stack([2*zz[keep],2*yy[keep],np.ones(keep.sum())],1); b=zz[keep]**2+yy[keep]**2
        for _ in range(10):
            sol,*_=np.linalg.lstsq(A,b,rcond=None); cz,cy=sol[0],sol[1]; r=np.sqrt(sol[2]+cz*cz+cy*cy)
            res=np.hypot(A[:,0]/2-cz,A[:,1]/2-cy)-r; k=np.abs(res)<max(2.5*res.std(),0.0002); A,b=A[k],b[k]
        print(nm,'L' if sx>0 else 'R','cz %.4f cy %.4f r %.4f sd %.5f tread x %.4f..%.4f width %.4f n %d'%(cz,cy,r,res.std(),xin,xout,xout-xin,len(A)))
# body width without mirrors: by height bands
for lo,hi in ((0.10,0.16),(0.16,0.22),(0.22,0.26),(0.26,0.30),(0.30,0.36),(0.36,0.43)):
    m=(y>lo)&(y<hi); print('y %.2f-%.2f  x %.4f..%.4f  width %.4f  z %.4f..%.4f'%(lo,hi,x[m].min(),x[m].max(),x[m].max()-x[m].min(),z[m].min(),z[m].max()))
# width profile along z at body waist band (0.14-0.24), excluding mirrors region
for za in np.arange(-0.45,0.46,0.1):
    m=(np.abs(z-za)<0.01)&(y>0.12)&(y<0.25); print('z %.2f half-widths L %.4f R %.4f'%(za,x[m].max(),-x[m].min()))
print('height',y.max(),'len',z.max()-z.min(),'front overhang %.4f rear %.4f'%(z.max()-zf,zr-z.min()))
