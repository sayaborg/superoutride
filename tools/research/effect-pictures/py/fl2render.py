import json,sys
d=open('/tmp/fx/fl2-pens.bin','rb').read()
l=open(sys.argv[1]).read().split(); pal=[int(x,16) for x in l[2:]]
def fr(code,bank,label=None):
    px=list(d[code*1024:code*1024+1024]); seg=pal[bank*256:bank*256+256]
    return {'label':label or hex(code),'w':32,'h':32,'pixels':[0 if v==255 else v+1 for v in px],'palette':[(0,0,0)]+[((c>>16)&255,(c>>8)&255,c&255) for c in seg]}
spec=json.loads(sys.argv[2])
out={'game':'FINAL LAP 2','transparent':[0],'effects':[{'name':e['name'],'frames':[fr(c,e['bank']) for c in e['codes']]} for e in spec]}
json.dump(out,open(sys.argv[3],'w'))
