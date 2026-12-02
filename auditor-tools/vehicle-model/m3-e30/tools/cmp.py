"""look only: before/after pictures of a working step: python3 tools/cmp.py <X before> <X after> <tex> <out> <label before> <label after>"""
import sys; sys.path.insert(0,'tools')
import numpy as np, view, rast
from PIL import Image, ImageDraw
w=np.load('work/weld.npz'); inv=w['inv']
js,binb,P,UV,I,img=view.mesh('in/src.glb'); tex=np.load(sys.argv[3])
vs=[('front',None),(rast.persp(38,14),None),('top',(-0.2,2.15,-0.05,0.95))]
rows=[]
for fn in sys.argv[1:3]:
    X=np.load(fn)[inv]; N=view.vnormals(X,I); row=[]
    for v,b in vs:
        if b is None and v=='front': b=(-0.95,0.95,-0.02,1.42)
        row.append(rast.shade_uv(X,I,N,UV,tex,v,W=760 if v!='top' else 900,ss=1,bounds=b))
    rows.append(row)
W=sum(im.width for im in rows[0])+20; H=sum(max(im.height for im in r) for r in rows)+60
cv=Image.new('RGB',(W,H),(40,40,40)); d=ImageDraw.Draw(cv); y=0
for r,lab in zip(rows,sys.argv[5:7]):
    d.text((8,y+6),lab,fill=(255,255,255)); x=0; y+=24
    for im in r: cv.paste(im,(x,y)); x+=im.width+10
    y+=max(im.height for im in r)+6
cv.save(sys.argv[4],quality=88); print(cv.size)
