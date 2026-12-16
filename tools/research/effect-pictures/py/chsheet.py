import struct,sys
from PIL import Image, ImageDraw
import os
rom=open(os.environ.get('SPR','/tmp/fx/ch-sprites.bin'),'rb').read()
NT=len(rom)//128
def pen(t,x,y):
    half=0 if x<8 else 64; b=rom[t*128+half+4*y+((x&7)>>1)]
    return b&15 if x&1 else b>>4
def picture(code,xnum,ynum,pal=None):
    im=Image.new('RGBA',(16*xnum,16*ynum),(0,0,0,0)); px=im.load(); t=code
    for ty in range(ynum):
        for tx in range(xnum):
            for y in range(16):
                for x in range(16):
                    p=pen(t%NT,x,y)
                    if p!=15: px[tx*16+x,ty*16+y]=pal[p] if pal else (p*16,p*16,p*16,255)
            t+=1
    return im
if __name__=='__main__':
    d=open(sys.argv[1],'rb').read()[0x8000:0x9000]
    ims=[]
    for a in range(0,len(d),16):
        w=struct.unpack('>8H',d[a:a+16])
        if w[0]&0x1000: continue
        xn=(w[0]&15)+1; yn=((w[0]>>4)&15)+1
        ims.append(('%x %x c%x %dx%d'%(a//16,w[6],w[7]&0x7f,xn,yn),picture(w[6],xn,yn)))
    W=1800; x=y=0; rh=0; S=Image.new('RGB',(W,4000),(0,90,0)); dr=ImageDraw.Draw(S)
    for lab,im in ims:
        if x+max(im.width,70)>W: x=0; y+=rh+12; rh=0
        dr.text((x,y),lab,fill=(255,255,0)); S.paste(im,(x,y+10),im); x+=max(im.width,70)+4; rh=max(rh,im.height)
    S.crop((0,0,W,y+rh+14)).save(sys.argv[2])
