import sys,glob
from PIL import Image, ImageDraw
fs=sorted(glob.glob(sys.argv[1]+'/*.png'))[int(sys.argv[3]):int(sys.argv[4])]
cols=int(sys.argv[5]); top=float(sys.argv[6]) if len(sys.argv)>6 else 0.45
ims=[]
for f in fs:
    im=Image.open(f).convert('RGB'); w,h=im.size; ims.append(im.crop((0,int(h*top),w,h)))
w,h=ims[0].size
M=Image.new('RGB',(cols*(w+2),((len(ims)+cols-1)//cols)*(h+12))); d=ImageDraw.Draw(M)
for k,(f,im) in enumerate(zip(fs,ims)):
    x=(k%cols)*(w+2); y=(k//cols)*(h+12); M.paste(im,(x,y+12)); d.text((x,y),f.split('/')[-1],fill=(255,255,0))
M.save(sys.argv[2]); print(M.size)
