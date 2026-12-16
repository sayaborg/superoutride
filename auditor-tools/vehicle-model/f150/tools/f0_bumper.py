import numpy as np
X=np.load('work/X1.npy'); body=np.load('work/body.npy'); w=np.load('work/weld.npz'); X0=w['X']
boxend=X[body&(X0[:,1]>0.15),2].min()
m=(X[:,2]<-2.84)&(X[:,1]>0.41)&((X[:,1]<0.60)|((X[:,1]<0.632)&(X[:,2]<boxend-0.009)))
d=(boxend-0.0247)-X[m,2].min()
print('rear bumper: %d vertices, moved forward as one piece by %.4f m'%(m.sum(),d))
X[m,2]+=d; np.save('work/X1.npy',X); np.save('work/bumper.npy',m)
print('after: rear end %.4f, box end %.4f, bumper beyond the box %.4f | length %.4f | bumper x %.4f..%.4f z %.4f..%.4f'%(X[:,2].min(),boxend,boxend-X[:,2].min(),X[:,2].max()-X[:,2].min(),X[m,0].min(),X[m,0].max(),X[m,2].min(),X[m,2].max()))
