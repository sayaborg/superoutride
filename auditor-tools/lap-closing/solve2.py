import sys, time
from rsolve import *
def cross_pts(X,Y):
    """crossings of the closed polyline: list of (i,j,sin of angle)"""
    n=len(X); P=np.c_[X,Y]; Q=np.roll(P,-1,0); out=[]
    def side(a,b,c): return (b[...,0]-a[...,0])*(c[...,1]-a[...,1])-(b[...,1]-a[...,1])*(c[...,0]-a[...,0])
    for i in range(n):
        j=np.arange(i+2,n if i>0 else n-1)
        if len(j)==0: continue
        a=P[i];b=Q[i];c=P[j];d=Q[j]
        m=(side(a,b,c)*side(a,b,d)<0)&(side(c,d,a)*side(c,d,b)<0)
        for jj in j[m]:
            u=Q[i]-P[i]; v=Q[jj]-P[jj]; sn=abs(u[0]*v[1]-u[1]*v[0])/(np.hypot(*u)*np.hypot(*v)+1e-12); out.append((i,int(jj),sn))
    return out
class P2(Prob):
    def near(s,p,lim):
        """non-adjacent sample pairs nearer than lim that are not about a crossing; and the least such distance"""
        k=s.k; X,Y,sa,w=s.pts(p); st=getattr(s,'stride',1); sel=np.arange(0,len(X),st); X=X[sel];Y=Y[sel];sa=sa[sel]; n=len(X)
        dl=np.hypot(X[:,None]-X[None,:],Y[:,None]-Y[None,:]); gap=np.abs(sa[:,None]-sa[None,:]); gap=np.minimum(gap,k.L-gap)
        ok=(gap>np.pi*dl/2)&np.triu(np.ones((n,n),bool),1)
        cr=cross_pts(X,Y)
        for (i,j,sn) in (cr if k.modelX>0 else []):
            T=s.W/max(sn,0.2)+15
            di=np.abs(sa-sa[i]); di=np.minimum(di,k.L-di); dj=np.abs(sa-sa[j]); dj=np.minimum(dj,k.L-dj)
            ex=(di[:,None]<=T)&(dj[None,:]<=T); ok&=~(ex|ex.T)
        least=dl[ok].min() if ok.any() else 1e9
        i,j=np.where(ok&(dl<lim)); return least,sel[i],sel[j],len(cr)
    def valid(s,p):
        least,_,_,nc=s.near(p,0); k=s.k
        return bool(np.abs(k.closure(p[:k.R+1])).max()<1e-6 and nc==k.modelX and least>=s.W-1e-3), least, nc
    def step(s,p,b,da=0.04):
        k=s.k; R=k.R
        lo=np.maximum(-b,p[:R]-da); hi=np.minimum(b,p[:R]+da); lo=np.minimum(lo,hi); 
        bounds=list(zip(lo,hi))+[(max(0.1,p[R]-0.02),min(s.sigmax,p[R]+0.02)),(p[R+1]-15,p[R+1]+15)]
        q=p.copy(); q[:R]=np.clip(q[:R],lo,hi); q[R]=min(q[R],s.sigmax); bounds[R]=(max(0.1,q[R]-0.02),min(s.sigmax,q[R]+0.02))
        _,I,J,_=s.near(q,2.0*s.W)
        cons=[{'type':'eq','fun':lambda z:k.closure(z[:R+1])}]
        if len(I):
            cons.append({'type':'ineq','fun':lambda z:(np.hypot(*(lambda X,Y,_a,_b:(X[I]-X[J],Y[I]-Y[J]))(*s.pts(z)))-s.W*1.002)/s.W})
        r=minimize(lambda z:s.P(z)/100.0,q,constraints=cons,method='SLSQP',bounds=bounds,options={'maxiter':40,'ftol':1e-10})
        return r.x
    def run(s,p,b_end,log=None,maxit=150):
        k=s.k; R=k.R; b=max(b_end,float(np.abs(p[:R]).max())); last=None; calm=0
        for it in range(maxit):
            if b>b_end: b=max(b_end,b-0.04)
            p=s.step(p,b); v=s.P(p)
            if b==b_end:
                if last is not None and abs(last-v)<1e-7*max(1,v): calm+=1
                else: calm=0
                if calm>=3: break
                last=v
        return p,it
    def rep(s,p):
        k=s.k; a=p[:k.R]; rms,mx,_=s.P(p,True); ok,least,nc=s.valid(p)
        return dict(valid=ok,rms=rms,maxd=mx,sig=float(p[k.R]),fmin=float(2**a.min()),fmax=float(2**a.max()),cross=nc,mcross=k.modelX,apart=float(least),tight=float(1/(p[k.R]*k.unit*np.abs(k.vals).max())),p=p.tolist())
def fmt(d): return '%s rms %5.1f max %5.1f sig %.3f x%.2f-%.2f cross %d/%d apart %5.1f tight %4.1f'%('ok ' if d['valid'] else 'BAD',d['rms'],d['maxd'],d['sig'],d['fmin'],d['fmax'],d['cross'],d['mcross'],d['apart'],d['tight'])

def multistart(c,b,nstart=6,log=print):
    s=P2(c); k=s.k
    if k.n>=1000: s.stride=2
    t=time.time(); pk=np.r_[k.keptA,k.keptS,0.0]; dk=s.rep(pk); log(name(c).ljust(12)+' kept | '+fmt(dk))
    pl=np.array(A1[c]['all']['p']); offs=[]
    for u in np.arange(0,k.L,k.L/48):
        q=np.r_[pl[:k.R+1],u]; offs.append((s.P(q),u))
    offs.sort(); chosen=[]
    for v,u in offs:
        if all(min(abs(u-w),k.L-abs(u-w))>k.L/16 for w in chosen): chosen.append(u)
        if len(chosen)>=nstart: break
    starts=[('kept',pk)]+[('lc@%d'%u,np.r_[pl[:k.R+1],u]) for u in chosen]
    sols=[]
    for nm_,p0 in starts:
        try: p,it=s.run(p0,b)
        except Exception as e: log('   %s failed %s'%(nm_,e)); continue
        d=s.rep(p); d['start']=nm_; sols.append(d); log('   %-9s | %s | it %d %.0fs'%(nm_,fmt(d),it,time.time()-t))
    good=sorted([d for d in sols if d['valid']],key=lambda d:d['rms'])
    return dict(kept=dk,sols=sols,best=good[0] if good else None), s
if __name__=='__main__':
    tag=sys.argv[1]; b=math.log2(1.5); out={}
    for c in K:
        if tag not in c: continue
        res,s=multistart(c,b,log=lambda m:print(m,flush=True)); out[c]=res
        json.dump(out,open(f'ms-{tag}.json','w'))
