import sys, time
from solve3 import *
class P4(P3):
    def setup_h(s):
        dx=np.diff(s.MXp); dy=np.diff(s.MYp); h=np.unwrap(np.arctan2(dy,dx)); s.mh_arc=(s.marc[:-1]+s.marc[1:])/2; s.mh=h
        s.mturn=2*np.pi*s.k.turns
    def mhead(s,u):
        k=s.k; lap=np.floor(u/k.L); uu=u-lap*k.L
        # periodic extension of the model's heading
        arc=np.r_[s.mh_arc[-1]-k.L,s.mh_arc,s.mh_arc[0]+k.L]; hh=np.r_[s.mh[-1]-s.mturn,s.mh,s.mh[0]+s.mturn]
        return np.interp(uu,arc,hh)+lap*s.mturn
    def H(s,p):
        k=s.k; a=p[:k.R]; sig=p[k.R]; x,y,h,l=k.lay(a,sig); kv=sig*k.unit*k.vals
        u=s.frac*l[s.idx]; sa=np.r_[0,np.cumsum(l)][s.idx]+u; hl=h[s.idx]+kv[s.idx]*u
        w=s.wsub*l[s.idx]; w=w/w.sum(); d=hl-s.mhead(p[k.R+1]+sa); d=d-(w*d).sum()
        return (w*d*d).sum()
    def hfit(s,u0):
        k=s.k; R=k.R; sig0=abs(s.mturn)/abs((k.unit*k.vals*k.mean*k.own).sum()) if k.turns!=0 else 1.0
        p0=np.r_[np.zeros(R),min(sig0,s.sigmax),u0]
        cons=[{'type':'eq','fun':lambda z:k.closure(z[:R+1])[:2]}]
        r=minimize(s.H,p0,constraints=cons,method='SLSQP',bounds=[(-1,1)]*R+[(0.1,s.sigmax),(u0-k.L/8,u0+k.L/8)],options={'maxiter':300,'ftol':1e-12})
        return r.x,float(s.H(r.x))
def solve_course(c,w,log,ngrid=12,ntake=3):
    s=P4(c); s.w=w; k=s.k; s.setup_h()
    if k.n>=1000: s.stride=2
    t=time.time(); hs=[]
    for u0 in np.arange(0,k.L,k.L/ngrid):
        p,h=s.hfit(u0); hs.append((h,p))
    hs.sort(key=lambda x:x[0]); take=[]
    for h,p in hs:
        if all(np.abs(p[:k.R]-q[:k.R]).max()>0.02 or abs(((p[k.R+1]-q[k.R+1]+k.L/2)%k.L)-k.L/2)>20 for _,q in take): take.append((h,p))
        if len(take)>=ntake: break
    sols=[]
    for h,p in take:
        try: q,it=s.run(p.copy())
        except Exception as e: log('   failed %s'%e); continue
        d=s.rep(q); d['H']=h; sols.append(d); log('   H %.4f (rad^2) | %s | it %d %.0fs'%(h,fmt3(d),it,time.time()-t))
    good=sorted([d for d in sols if d['valid']],key=lambda d:d['obj'])
    return dict(sols=sols,best=good[0] if good else None)
if __name__=='__main__':
    tag=sys.argv[1]; S={}
    for f in ['s3-continental.json','s3-pole.json','s3-final.json']:
        try: S.update(json.load(open(f)))
        except FileNotFoundError: pass
    out={}
    for c in K:
        if tag not in c: continue
        ref=S[c]['60.0']['best']['obj'] if c in S else float('nan'); print(name(c),'ref obj %.3f'%ref,flush=True)
        out[c]=solve_course(c,60.0,lambda m:print(m,flush=True))
        b=out[c]['best']; print('   => best %s (ref %.3f)'%(('%.3f'%b['obj']) if b else 'NONE',ref),flush=True)
        json.dump(out,open(f'h-{tag}.json','w'))
