"""Mercedes-Benz 240D 1977: first measurements of K's model in its own units (length 1)."""
import numpy as np
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']; lum=Cw.mean(1)
x,y,z=X.T
r_,g_,b_=Cw[:,0],Cw[:,1],Cw[:,2]; body=(r_>110)&(g_<0.35*r_)&(b_<0.35*r_)
g=y<0.003
for s,nm in ((1,'front'),(-1,'rear')):
    m=g&(z*s>0); print(nm,'contact z mean %.4f (%.4f..%.4f) |x| %.4f..%.4f n %d'%(z[m].mean(),z[m].min(),z[m].max(),np.abs(x[m]).min(),np.abs(x[m]).max(),m.sum()))
zf=z[g&(z>0)].mean(); zr=z[g&(z<0)].mean(); print('wheelbase(model) %.4f'%(zf-zr))
print('size',X.max(0)-X.min(0),'x range',x.min(),x.max())
print('body(red) x %.4f..%.4f width %.4f | y max %.4f | z %.4f..%.4f'%(x[body].min(),x[body].max(),x[body].max()-x[body].min(),y[body].max(),z[body].min(),z[body].max()))
for za in np.arange(-0.45,0.46,0.1):
    m=body&(np.abs(z-za)<0.01); 
    if m.sum(): print('z %.2f red half-widths L %.4f R %.4f top %.4f'%(za,x[m].max(),-x[m].min(),y[m].max()))
print('front overhang %.4f rear %.4f (all) | red only front %.4f rear %.4f'%(z.max()-zf,zr-z.min(),z[body].max()-zf,zr-z[body].min()))
