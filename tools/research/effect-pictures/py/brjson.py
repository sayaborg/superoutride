import sys,json,os; os.environ['SPR']='/tmp/fx/br-sprites.bin'; sys.path.insert(0,'/tmp/fx')
from chsheet import pen, NT
L=[x for x in open('/tmp/mw/play/br-pal.txt') if x.startswith('F5000')][0].split(); P=[int(h,16) for h in L[2:]]
BASE=int(sys.argv[2],16)
def pal(e): return [[(c>>16)&255,(c>>8)&255,c&255] for c in P[BASE+16*e:BASE+16*e+16]]
def fr(code,xn,yn,col):
    w,h=16*xn,16*yn; px=[]
    for y in range(h):
        for x in range(w):
            t=code+(y//16)*xn+(x//16); px.append(pen(t%NT,x%16,y%16))
    return {'label':'%x %dx%d c%x'%(code,xn,yn,col),'w':w,'h':h,'pixels':px,'palette':pal(col)}
spec=json.loads(sys.argv[3])
json.dump({'game':'BIG RUN','transparent':[15],'shadow':0,'effects':[{'name':n,'frames':[fr(*a) for a in l]} for n,l in spec]},open(sys.argv[1],'w'))
