import sys, time
from solve2 import *
class P3(P2):
    w=60.0
    def obj(s,z): return (z[:s.k.R]**2).sum()+s.P(z)/s.w**2
    def step(s,p,b,da=0.04):
        k=s.k; R=k.R
        lo=p[:R]-da; hi=p[:R]+da
        q=p.copy(); q[R]=min(q[R],s.sigmax)
        bounds=list(zip(lo,hi))+[(max(0.1,q[R]-0.02),min(s.sigmax,q[R]+0.02)),(p[R+1]-15,p[R+1]+15)]
        _,I,J,_=s.near(q,2.0*s.W)
        cons=[{'type':'eq','fun':lambda z:k.closure(z[:R+1])}]
        if len(I):
            cons.append({'type':'ineq','fun':lambda z:(np.hypot(*(lambda X,Y,_a,_b:(X[I]-X[J],Y[I]-Y[J]))(*s.pts(z)))-s.W*1.002)/s.W})
        r=minimize(s.obj,q,constraints=cons,method='SLSQP',bounds=bounds,options={'maxiter':40,'ftol':1e-11})
        return r.x
    def run(s,p,maxit=150):
        last=None; calm=0
        for it in range(maxit):
            p=s.step(p,0); v=s.obj(p)
            if last is not None and abs(last-v)<1e-8*max(1,v): calm+=1
            else: calm=0
            if calm>=3: break
            last=v
        return p,it
    def rep(s,p):
        d=super().rep(p); a=p[:s.k.R]; d['E']=float((a**2).sum()); d['med']=float(np.median(np.abs(2**a-1))*100); d['obj']=float(s.obj(p)); return d
def fmt3(d): return '%s obj %6.3f E %5.2f med %4.1f%% rms %5.1f max %5.1f sig %.3f x%.2f-%.2f cross %d/%d apart %5.1f'%('ok ' if d['valid'] else 'BAD',d['obj'],d['E'],d['med'],d['rms'],d['maxd'],d['sig'],d['fmin'],d['fmax'],d['cross'],d['mcross'],d['apart'])
def multi(c,w,seeds,log):
    s=P3(c); s.w=w; k=s.k
    if k.n>=1000: s.stride=2
    t=time.time(); sols=[]
    for nm_,p0 in seeds:
        try: p,it=s.run(np.array(p0))
        except Exception as e: log('   %s failed %s'%(nm_,e)); continue
        d=s.rep(p); d['start']=nm_; sols.append(d); log('   w %3.0f %-9s | %s | it %d %.0fs'%(w,nm_,fmt3(d),it,time.time()-t))
    good=sorted([d for d in sols if d['valid']],key=lambda d:d['obj'])
    return dict(sols=sols,best=good[0] if good else None)
if __name__=='__main__':
    tag=sys.argv[1]; out={}
    M={}
    for f in ['ms-continental.json','ms-pole.json','ms-final-lap-2-italy.json','ms-final-lap-2-japan.json','ms-final-lap-2-monaco.json','ms-seaside.json']: M.update(json.load(open(f)))
    log=lambda m:print(m,flush=True)
    for c in K:
        if tag not in c: continue
        k=Course(c); log(name(c))
        # seeds: the kept lap, and the valid laps of the r = 1.5 search (each basin once)
        seeds=[('kept',np.r_[k.keptA,k.keptS,0.0])]; seen=[]
        for d in sorted([x for x in M[c]['sols'] if x['valid']],key=lambda x:x['rms']):
            if all(abs(d['rms']-r_)>0.3 for r_ in seen): seen.append(d['rms']); seeds.append(('b%.0f'%d['rms'],d['p']))
        seeds=seeds[:4]; out[c]={}
        for w in (30.0,60.0,120.0):
            out[c][str(w)]=multi(c,w,seeds,log)
            json.dump(out,open(f's3-{tag}.json','w'))
