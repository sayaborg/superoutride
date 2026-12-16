import json, sys
from PIL import Image, ImageDraw, ImageFont
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src))
trans = set(d.get('transparent', [0])); shadow = d.get('shadow')
BG = [(128,128,128), tuple(d.get('road', (96,96,104)))]
font = ImageFont.load_default()
def sprite(f):
    w,h = f['w'], f['h']; im = Image.new('RGBA', (w,h), (0,0,0,0)); px = im.load()
    pal = f['palette']
    for y in range(h):
        for x in range(w):
            v = f['pixels'][y*w+x]
            if v in trans: continue
            if shadow is not None and v == shadow: px[x,y] = (0,0,0,110); continue
            c = pal[v] if v < len(pal) else (255,0,255)
            px[x,y] = (c[0],c[1],c[2],255)
    return im
rows = []
for e in d['effects']:
    seen=set(); fr=[]
    for f in e['frames']:
        k=(f['w'],f['h'],tuple(f['pixels']),tuple(map(tuple,f['palette'])))
        if k in seen: continue
        seen.add(k); fr.append(f)
    e['frames']=fr
    ims = [sprite(f) for f in e['frames']]
    rows.append((e['name'], e['frames'], ims))
PAD=6
# layout: per effect: title line, then for each bg: row of 1x frames, row of 4x frames
W = 0; H = 0; blocks=[]
for name, frames, ims in rows:
    w1 = sum(i.width+PAD for i in ims)+PAD; w4 = sum(i.width*4+PAD for i in ims)+PAD
    h1 = max(i.height for i in ims); h4 = h1*4
    bw = max(w1, w4, 8*len(name)+20)
    bh = 16 + 2*(h1 + h4 + 3*PAD + 12)
    blocks.append((name, frames, ims, bw, bh, h1, h4)); W = max(W,bw); H += bh + PAD
sheet = Image.new('RGB', (W, H+20), (24,24,24)); dr = ImageDraw.Draw(sheet)
dr.text((4,4), d['game'] + ' - effect pictures (1x and 4x; grey and road backgrounds)', fill=(255,255,255), font=font)
y = 20
for name, frames, ims, bw, bh, h1, h4 in blocks:
    dr.text((4,y), name, fill=(255,230,120), font=font); y += 16
    for bg in BG:
        dr.rectangle([0,y,W,y+h1+h4+3*PAD+12], fill=bg)
        x = PAD
        for f,i in zip(frames, ims):
            dr.text((x,y), str(f.get('label','')), fill=(255,255,255), font=font)
            sheet.paste(i, (x, y+12), i); x += i.width+PAD
        x = PAD
        for i in ims:
            j = i.resize((i.width*4, i.height*4), Image.NEAREST)
            sheet.paste(j, (x, y+12+h1+PAD), j); x += j.width+PAD
        y += h1+h4+3*PAD+12
    y += PAD
sheet.save(out); print(out, sheet.size)
