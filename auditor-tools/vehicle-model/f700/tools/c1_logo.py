"""K's logo for the F-700 (in/logo-sayaborg.png, 2026-11-30) as a map: 1 the letters (blue key), 0 everything else (the white inlines and border fall on the white body).
Cropped to the letters. Writes work/logo.npy."""
import numpy as np
from PIL import Image
a=np.asarray(Image.open('in/logo-sayaborg.png').convert('RGBA')).astype(float)
blue=(a[...,2]-a[...,0]>114)&(a[...,3]>128)          # half way between the white (0) and the letters' blue (228)
ys,xs=np.nonzero(blue); k=blue[ys.min():ys.max()+1,xs.min():xs.max()+1]
np.save('work/logo.npy',k.astype(np.uint8)); print('logo map',k.shape,'ratio %.4f'%(k.shape[1]/k.shape[0]),'letters share %.3f'%k.mean(),'| letters colour, median',np.median(a[blue][:,:3],0))
