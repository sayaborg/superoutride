import sys, time
from lc import *
A1=json.load(open('a1.json'))
class Prob:
    def __init__(s,c):
        s.c=c; s.k=Course(c); k=s.k; d=D[c]
        MX=np.array(d['mx']); MY=np.array(d['my']); nm=len(MX)
        s.MXp=np.r_[MX,MX[:1]]; s.MYp=np.r_[MY,MY[:1]]; ch=np.hypot(np.diff(s.MXp),np.diff(s.MYp)); s.marc=np.r_[0,np.cumsum(ch)]*k.L/ch.sum()
        l0=k.mean*k.own; sub=np.maximum(1,np.ceil(l0/10)).astype(int)
        s.idx=np.repeat(np.arange(k.n),sub); s.frac=np.concatenate([(np.arange(m)+0.5)/m for m in sub]); s.wsub=np.concatenate([np.ones(m)/m for m in sub])
        s.W=K[c]['roadWidth']; s.sigmax=1/(k.unit*np.abs(k.vals).max()*K[c]['leastLaneRadius'])
    def model(s,u):
        u=np.mod(u,s.k.L); return np.interp(u,s.marc,s.MXp),np.interp(u,s.marc,s.MYp)
    def pts(s,p):
        k=s.k; a=p[:k.R]; sig=p[k.R]; x,y,h,l=k.lay(a,sig); kv=sig*k.unit*k.vals
        u=s.frac*l[s.idx]; hf=kv[s.idx]*u/2
        ch=np.where(np.abs(hf)<1e-9,u,u*np.sin(hf)/np.where(np.abs(hf)<1e-9,1,hf))
        return x[s.idx]+ch*np.cos(h[s.idx]+hf), y[s.idx]+ch*np.sin(h[s.idx]+hf), np.r_[0,np.cumsum(l)][s.idx]+u, s.wsub*l[s.idx]
    def P(s,p,full=False):
        k=s.k; X,Y,sa,w=s.pts(p); mx,my=s.model(p[k.R+1]+sa); w=w/w.sum()
        cx,cy,cmx,cmy=(w*X).sum(),(w*Y).sum(),(w*mx).sum(),(w*my).sum()
        A=X-cx;B=Y-cy;C=mx-cmx;Dd=my-cmy
        th=math.atan2((w*(A*Dd-B*C)).sum(),(w*(A*C+B*Dd)).sum())
        rx=A*math.cos(th)-B*math.sin(th); ry=A*math.sin(th)+B*math.cos(th); d2=(rx-C)**2+(ry-Dd)**2
        if full: return math.sqrt((w*d2).sum()), math.sqrt(d2.max()), (rx+cmx,ry+cmy)
        return (w*d2).sum()
    def pairs(s,p,near=None):
        """pairs the rule keeps apart (model points >= W apart, model between them longer than the half circle), lap distance"""
        k=s.k; X,Y,sa,w=s.pts(p); mx,my=s.model(p[k.R+1]+sa); n=len(X)
        dm=np.hypot(mx[:,None]-mx[None,:],my[:,None]-my[None,:]); gap=np.abs(sa[:,None]-sa[None,:]); gap=np.minimum(gap,k.L-gap)
        ok=(dm>=s.W)&(gap>np.pi*dm/2); ok&=np.triu(np.ones((n,n),bool),1)
        dl=np.hypot(X[:,None]-X[None,:],Y[:,None]-Y[None,:])
        least=dl[ok].min() if ok.any() else 1e9
        if near is None: return least
        i,j=np.where(ok&(dl<near)); return least,i,j
    def solve(s,p0,b,maxround=10):
        k=s.k; R=k.R; p=p0.copy(); p[:R]=np.clip(p[:R],-b,b); p[R]=min(p[R],s.sigmax)
        bounds=[(-b,b)]*R+[(0.1,s.sigmax),(None,None)]
        I=np.zeros(0,int); J=np.zeros(0,int)
        for rnd in range(maxround):
            cons=[{'type':'eq','fun':lambda q:k.closure(q[:R+1])}]
            if len(I):
                def apart(q,I=I,J=J):
                    X,Y,_,_=s.pts(q); return (np.hypot(X[I]-X[J],Y[I]-Y[J])-s.W*1.001)/s.W
                cons.append({'type':'ineq','fun':apart})
            r=minimize(lambda q:s.P(q)/100.0,p,constraints=cons,method='SLSQP',bounds=bounds,options={'maxiter':600,'ftol':1e-11})
            p=r.x; least,i,j=s.pairs(p,near=2.0*s.W)
            if least>=s.W-1e-6: break
            key=set(zip(I.tolist(),J.tolist()))|set(zip(i.tolist(),j.tolist()))
            if len(key)==len(I): break
            I=np.array([a for a,_ in key]); J=np.array([b_ for _,b_ in key])
        return p,rnd,len(I)
    def report(s,p):
        k=s.k; a=p[:k.R]; X,Y=k.lay(a,p[k.R],dense=5); rms,mx,_=s.P(p,True)
        return dict(rms=rms,maxd=mx,sig=float(p[k.R]),fmin=float(2**a.min()),fmax=float(2**a.max()),cross=crossings(X,Y),mcross=k.modelX,apart=float(s.pairs(p)),closed=float(np.abs(k.closure(p[:k.R+1])).max()),tight=float(1/(p[k.R]*k.unit*np.abs(k.vals).max())),p=p.tolist())
    def minimax(s):
        k=s.k; R=k.R; p0=np.r_[np.array(A1[s.c]['all']['p']),0.6]
        r=minimize(lambda q:q[-1],p0,jac=lambda q:np.r_[np.zeros(R+1),1.0],constraints=[{'type':'eq','fun':lambda q:k.closure(q[:R+1])},{'type':'ineq','fun':lambda q:q[-1]-q[:R]},{'type':'ineq','fun':lambda q:q[-1]+q[:R]}],method='SLSQP',bounds=[(-3,3)]*R+[(0.1,s.sigmax),(0,3)],options={'maxiter':1000,'ftol':1e-13})
        return float(2**r.x[-1]), bool(np.abs(k.closure(r.x[:R+1])).max()<1e-6)
    def best_u0(s,p):
        k=s.k; q=np.r_[p[:k.R+1],0.0]; best=None
        for u in np.arange(0,k.L,k.L/72):
            q[-1]=u; v=s.P(q)
            if best is None or v<best[0]: best=(v,u)
        q[-1]=best[1]; return q
def lapdiff(s,pa,pb):
    _,_,(xa,ya)=s.P(pa,True); _,_,(xb,yb)=s.P(pb,True)
    # same sample fractions of the table: compare after each's own alignment to the model
    return float(np.hypot(xa-xb,ya-yb).max())
if __name__=='__main__':
    out={}
    for c in K:
        if len(sys.argv)>1 and sys.argv[1] not in c: continue
        s=Prob(c); k=s.k; t=time.time(); rstar,okm=s.minimax()
        pA0=np.r_[k.keptA,k.keptS,0.0]; pB0=s.best_u0(np.array(A1[c]['all']['p']))
        res={'rstar':rstar}
        print(name(c).ljust(12),'r* %.3f%s'%(rstar,'' if okm else '?'),flush=True)
        for r in (1.25,1.5,2.0):
            b=math.log2(r); pa,ra,na=s.solve(pA0,b); pb,rb,nb=s.solve(pB0,b)
            A=s.report(pa); B=s.report(pb); dif=lapdiff(s,pa,pb)
            res[str(r)]={'A':A,'B':B,'diff':dif}
            f=lambda d:'rms %3.0f max %3.0f sig %.2f x%.2f-%.2f cross %d/%d apart %4.1f tight %4.1f cl %.0e'%(d['rms'],d['maxd'],d['sig'],d['fmin'],d['fmax'],d['cross'],d['mcross'],d['apart'],d['tight'],d['closed'])
            print('  r %.2f A | %s | rounds %d pairs %d'%(r,f(A),ra,na)); print('         B | %s | rounds %d pairs %d | A-B %.1f m'%(f(B),rb,nb,dif),flush=True)
        out[c]=res; json.dump(out,open(f'rsolve-{sys.argv[1] if len(sys.argv)>1 else "all"}.json','w'))
        print('   %.0fs'%(time.time()-t),flush=True)
