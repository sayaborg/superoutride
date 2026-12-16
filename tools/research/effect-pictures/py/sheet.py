import json,sys
from PIL import Image, ImageDraw
d=json.load(open(sys.argv[1])); W=int(sys.argv[3]) if len(sys.argv)>3 else 1600
fr=[f for e in d['effects'] for f in e['frames']]
x=y=4; rowh=0
sheet=Image.new('RGB',(W,6000),(110,110,110)); dr=ImageDraw.Draw(sheet)
for f in fr:
    im=Image.new('RGBA',(f['w'],f['h'])); px=im.load()
    for i,v in enumerate(f['pixels']):
        if v and v not in d.get('transparent',[0]): c=f['palette'][v] if v<len(f['palette']) else (255,0,255); px[i%f['w'],i//f['w']]=(c[0],c[1],c[2],255)
    if x+max(f['w'],40)>W: x=4; y+=rowh+14; rowh=0
    dr.text((x,y),f['label'],fill=(255,255,0)); sheet.paste(im,(x,y+10),im); x+=max(f['w'],40)+6; rowh=max(rowh,f['h']+10)
sheet=sheet.crop((0,0,W,y+rowh+14)); sheet.save(sys.argv[2]); print(sheet.size)
