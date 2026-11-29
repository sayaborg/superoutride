"""K's logo (in/logo.png) as a map of the four keys: 0 none (the dark ground, cut away), 1 red, 2 blue, 3 yellow, 4 white. Writes work/logo.npy, cropped to the logo."""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
a=np.asarray(Image.open('in/logo.png').convert('RGB')).astype(float)
a=np.stack([ndi.median_filter(a[...,k],5) for k in range(3)],2)
bg=(a.max(2)<70)&(a[...,2]>=a[...,0])
ref=np.array([(231,10,14),(30,80,190),(245,180,20),(236,236,232)],float)
k=((a[...,None,:]-ref[None,None])**2).sum(-1).argmin(-1)+1; k[bg]=0
for _ in range(3):
    cnt=np.stack([ndi.uniform_filter((k==i).astype(float),7) for i in range(5)],2); k=cnt.argmax(2)
lab,n=ndi.label(k>0); sz=np.bincount(lab.ravel()); sz[0]=0; k[(sz[lab]<400)]=0                    # stray specks of the ground
ys,xs=np.nonzero(k>0); k=k[ys.min():ys.max()+1,xs.min():xs.max()+1]
np.save('work/logo.npy',k.astype(np.uint8)); print('logo map',k.shape,'ratio %.4f'%(k.shape[1]/k.shape[0]),'shares',[round(float((k==i).mean()),3) for i in range(5)])
