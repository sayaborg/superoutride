import sys,colorsys
from PIL import Image, ImageDraw
d=open('/tmp/fx/fl2-pens.bin','rb').read()
lut=[(0,0,0)]*256
for i in range(256):
    r,g,b=colorsys.hsv_to_rgb((i*0.618)%1,0.5,0.6+0.4*((i%16)/15)); lut[i]=(int(r*255),int(g*255),int(b*255))
codes=[]
for rg in sys.argv[2].split(','):
    a,b=rg.split('-'); codes+=list(range(int(a,16),int(b,16)+1))
cols=16; S=3
s=Image.new('RGB',(cols*(32*S+4),((len(codes)+cols-1)//cols)*(32*S+14)),(60,60,60)); dr=ImageDraw.Draw(s)
for k,c in enumerate(codes):
    im=Image.new('RGB',(32,32),(60,60,60)); px=im.load()
    for y in range(32):
        for x in range(32):
            v=d[c*1024+y*32+x]
            if v!=255: px[x,y]=lut[v]
    X=(k%cols)*(32*S+4); Y=(k//cols)*(32*S+14); s.paste(im.resize((32*S,32*S),Image.NEAREST),(X,Y+12)); dr.text((X,Y),hex(c),fill=(255,255,0))
s.save(sys.argv[1]); print(s.size)
