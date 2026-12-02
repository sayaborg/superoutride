"""BMW M3 1987: first measurements of K's model (model units)."""
import numpy as np
w=np.load('work/weld.npz'); X=w['X']; Cw=w['Cw']; lum=Cw.mean(1)
g=X[:,1]<0.003
for sx in (1,-1):
    for sz in (1,-1):
        m=g&(X[:,0]*sx>0)&(X[:,2]*sz>0)
        print('patch x%+d z%+d: n %d  z %.4f..%.4f mid %.4f  x %.4f..%.4f'%(sx,sz,m.sum(),X[m,2].min(),X[m,2].max(),np.median(X[m,2]),X[m,0].min(),X[m,0].max()))
print('bbox',X.min(0),X.max(0))
# width profile along z, excluding low (tyres) and mirror zone
for z in np.linspace(-0.48,0.48,25):
    m=np.abs(X[:,2]-z)<0.01
    if m.sum()==0: continue
    hi=m&(X[:,1]>0.12)
    print('z %+.3f  width all %.4f  above y0.12 %.4f  ymax %.4f'%(z,2*np.abs(X[m,0]).max(),2*np.abs(X[hi,0]).max() if hi.any() else 0,X[m,1].max()))
