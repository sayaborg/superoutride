"""BMW M3 1987: where is the body widest? Half-width of the painted body (no mirrors) along the car, per height band (after the trial fit X1)."""
import sys, numpy as np
X=np.load(sys.argv[1] if len(sys.argv)>1 else 'work/X1.npy'); body=np.load('work/body.npy'); fi=np.load('work/fitinfo.npy',allow_pickle=True).item()
mir=(X[:,1]>0.72)&(X[:,2]>0.25)&(X[:,2]<0.80)&(np.abs(X[:,0])>0.72)
b=body&~mir
print('axles z %.3f / %.3f; ends %.3f / %.3f'%(fi['zf'],fi['zr'],X[:,2].max(),X[:,2].min()))
bands=[(0.15,0.25),(0.25,0.35),(0.35,0.45),(0.45,0.55),(0.55,0.65),(0.65,0.75),(0.75,0.85),(0.85,0.95)]
print('z      '+' '.join('%4.2f-%4.2f'%bb for bb in bands)+'   max(all heights)  at y')
for z in np.arange(-2.25,2.10,0.05):
    m=b&(np.abs(X[:,2]-z)<0.025)
    row=[]
    for lo,hi in bands:
        mm=m&(X[:,1]>=lo)&(X[:,1]<hi)
        row.append('%9.0f'%(np.abs(X[mm,0]).max()*1000) if mm.any() else '        -')
    if m.any():
        k=np.argmax(np.abs(X[m,0])); print('%+.2f '%z+' '.join(row)+'   %6.0f  %.2f'%(np.abs(X[m,0]).max()*1000,X[m,1][k]))
