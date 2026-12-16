import sys,glob
from PIL import Image, ImageDraw
fs=sorted(glob.glob(sys.argv[1]+'/*.png'))[int(sys.argv[3]):int(sys.argv[4]):int(sys.argv[5])]
ims=[Image.open(f).convert('RGB') for f in fs]
w=ims[0].width//2; h=ims[0].height//2; cols=6
s=Image.new('RGB',(w*cols,h*((len(ims)+cols-1)//cols)))
d=ImageDraw.Draw(s)
for i,(f,im) in enumerate(zip(fs,ims)):
    x=(i%cols)*w; y=(i//cols)*h; s.paste(im.resize((w,h)),(x,y)); d.text((x+2,y+2),f.split('/')[-1][:4],fill=(255,0,255))
s.save(sys.argv[2]); print(s.size)
