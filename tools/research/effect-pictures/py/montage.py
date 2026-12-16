import sys,glob
from PIL import Image, ImageDraw
fs=sorted(glob.glob(sys.argv[1]+'/*.png'))[int(sys.argv[3]) if len(sys.argv)>3 else 0:][:int(sys.argv[4]) if len(sys.argv)>4 else 999]
cols=int(sys.argv[5]) if len(sys.argv)>5 else 6
ims=[Image.open(f).convert('RGB') for f in fs]; w,h=ims[0].size
M=Image.new('RGB',(cols*(w+2),((len(ims)+cols-1)//cols)*(h+12)),(0,0,0)); d=ImageDraw.Draw(M)
for k,(f,im) in enumerate(zip(fs,ims)):
  x=(k%cols)*(w+2); y=(k//cols)*(h+12); M.paste(im,(x,y+12)); d.text((x,y),f.split('/')[-1],fill=(255,255,0))
M.save(sys.argv[2]); print(M.size)
