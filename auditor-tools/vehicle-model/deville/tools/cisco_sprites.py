import numpy as np,sys
from PIL import Image
main=np.load('main.npy'); spr=np.load('spr.npy'); w=lambda a:(int(main[a])<<8)|int(main[a+1]); l=lambda a:(w(a)<<16)|w(a+2)
def tile(t):
    b=spr[t*128:t*128+128]; out=np.zeros((16,16),np.uint8)
    for half in (0,1):
        q=b[half*64:half*64+64].reshape(16,4); out[:,half*8+0:half*8+8:2]=q>>4; out[:,half*8+1:half*8+8:2]=q&15
    return out
def sprite(at):
    size=w(at+4); t0=w(at+6); ac=(size&15)+1; dn=((size>>4)&15)+1
    im=np.zeros((dn*16,ac*16),np.uint8)
    for ty in range(dn):
        for tx in range(ac): im[ty*16:ty*16+16,tx*16:tx*16+16]=tile(t0+ty*ac+tx)
    return im
def sheet(ims,per,pal,scale,out):
    rows=[]
    for r0 in range(0,len(ims),per):
        row=ims[r0:r0+per]; H=max(i.shape[0] for i in row); cv=np.full((H,sum(i.shape[1]+4 for i in row)),15,np.uint8); x=0
        for i in row: cv[:i.shape[0],x:x+i.shape[1]]=i; x+=i.shape[1]+4
        rows.append(cv)
    Wm=max(r.shape[1] for r in rows); cv=np.full((sum(r.shape[0]+4 for r in rows),Wm),15,np.uint8); y=0
    for r in rows: cv[y:y+r.shape[0],:r.shape[1]]=r; y+=r.shape[0]+4
    Image.fromarray(pal[cv]).resize((cv.shape[1]*scale,cv.shape[0]*scale),Image.NEAREST).save(out); print(out,cv.shape)
