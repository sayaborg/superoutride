import sys,json; sys.path.insert(0,'/tmp/fx')
from chsheet import pen
P=open('/tmp/mw/play/ch3/d/002640.bin','rb').read()
def rgb555(word):
    r=((word>>11)&0x1e)|((word>>3)&1); g=((word>>7)&0x1e)|((word>>2)&1); b=((word>>3)&0x1e)|((word>>1)&1)
    return [r*255//31,g*255//31,b*255//31]
def pal(e): return [rgb555((P[2*(16*e+p)]<<8)|P[2*(16*e+p)+1]) for p in range(16)]
def fr(code,xn,yn,col):
    w,h=16*xn,16*yn; px=[]
    for y in range(h):
        for x in range(w):
            t=code+(y//16)*xn+(x//16); p=pen(t%32768,x%16,y%16); px.append(p)
    return {'label':'%x %dx%d c%x'%(code,xn,yn,col),'w':w,'h':h,'pixels':px,'palette':pal(col)}
spec=[
 ('tire smoke 0x4662-0x4679 (6 frames, 2x2 tiles, colour 0x1D)',[(c,2,2,0x1d) for c in range(0x4662,0x467a,4)]),
 ('start smoke 0x578A, 0x5794 (5x2 tiles, colour 0x17)',[(0x578a,5,2,0x17),(0x5794,5,2,0x17)]),
 ('crash smoke 0x45FD-0x4661 (colour 0x1C)',[(0x45fd,2,2,0x1c),(0x460a,3,3,0x1c),(0x4617,2,2,0x1c),(0x461b,2,2,0x1c),(0x4628,3,4,0x1c),(0x4644,4,4,0x1c),(0x4654,3,3,0x1c),(0x465e,1,1,0x1c),(0x465f,1,1,0x1c),(0x4660,1,1,0x1c),(0x4661,1,1,0x1c)]),
 ('big dark cloud 0x46CD (5x5, colour 0x2D)',[(0x46cd,5,5,0x2d)]),
 ('sparks 0x5744, 0x5754 (2x4, colour 0x15), 0x5764 (4x1, colour 0x16)',[(0x5744,2,4,0x15),(0x5754,2,4,0x15),(0x5764,4,1,0x16)]),
 ('0x56DC, 0x56F0, 0x56F8 (2x2, colour 0x14)',[(0x56dc,2,2,0x14),(0x56f0,2,2,0x14),(0x56f8,2,2,0x14)]),
]
json.dump({'game':'CISCO HEAT','transparent':[15],'shadow':0,'effects':[{'name':n,'frames':[fr(*a) for a in l]} for n,l in spec]},open(sys.argv[1],'w'))
