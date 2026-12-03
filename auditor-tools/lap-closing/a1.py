from lc import *
res={}
for c in K:
    s=Course(c)
    p=np.r_[s.keptA,s.keptS]; cl=s.closure(p)
    # raw table
    net=(s.unit*s.vals*s.mean*s.own).sum()  # turn at sigma=1 (rad)
    absn=(s.unit*np.abs(s.vals)*s.mean*s.own).sum()
    sig0=2*np.pi*s.turns/net if s.turns!=0 else s.keptS
    x,y,h,l=s.lay(np.zeros(s.R),sig0); gap=math.hypot(x[-1],y[-1])
    out=dict(turns=s.turns,net=net/(2*np.pi),absn=absn/(2*np.pi),sig0=sig0,gap=gap/s.L)
    def solve(free,start=None):
        idx=np.where(free)[0]
        def full(q):
            a=np.zeros(s.R); a[idx]=q[:-1]; return np.r_[a,q[-1]]
        q0=np.r_[np.zeros(len(idx)),sig0] if start is None else start
        r=minimize(lambda q:(q[:-1]**2).sum(),q0,jac=lambda q:np.r_[2*q[:-1],0],constraints=[{'type':'eq','fun':lambda q:s.closure(full(q))}],method='SLSQP',bounds=[(-4,4)]*len(idx)+[(0.05,4)],options={'maxiter':2000,'ftol':1e-14})
        p=full(r.x); X,Y=s.lay(p[:s.R],p[s.R],dense=5)
        return dict(ok=bool(np.abs(s.closure(p)).max()<1e-6),E=float((p[:s.R]**2).sum()),sig=float(p[s.R]),fmin=float(2**p[:s.R].min()),fmax=float(2**p[:s.R].max()),x=crossings(X,Y),apart=float(least_apart(X,Y,s.L)),p=p.tolist())
    out['all']=solve(np.ones(s.R,bool)); out['str']=solve(s.sign==0)
    Xk,Yk=s.lay(s.keptA,s.keptS,dense=5)
    out['kept']=dict(E=float((s.keptA**2).sum()),sig=s.keptS,fmin=float(2**s.keptA.min()),fmax=float(2**s.keptA.max()),x=crossings(Xk,Yk),apart=float(least_apart(Xk,Yk,s.L)))
    res[c]=out
    f=lambda d:"E %.2f sig %.2f x%.2f-%.2f cross %d apart %.0f%s"%(d['E'],d['sig'],d['fmin'],d['fmax'],d['x'],d['apart'],'' if d.get('ok',True) else ' NOTCLOSED')
    print(name(c).ljust(12),'R',s.R,'str',int((s.sign==0).sum()),'turns',s.turns,'mx',s.modelX,'net %.2f abs %.2f gap %.1f%% keptcl %.0e'%(out['net'],out['absn'],100*out['gap'],np.abs(cl).max()))
    print('    kept |',f(out['kept']));print('    all  |',f(out['all']));print('    str  |',f(out['str']))
json.dump(res,open('a1.json','w'))
