import json, math, numpy as np
from scipy.optimize import minimize
K=json.load(open('kept.json')); D=json.load(open('dense.json'))
NAMES={'pole-position-ii-fuji':'PP2 FUJI','pole-position-ii-suzuka':'PP2 SUZUKA','pole-position-ii-seaside':'PP2 SEASIDE','final-lap-2-japan':'FL2 JAPAN','final-lap-2-monaco':'FL2 MONACO','final-lap-2-italy':'FL2 ITALY'}
def name(c): return NAMES.get(c,'CC '+c.split('-')[-1].upper())
class Course:
    def __init__(s,c):
        v=K[c]; s.c=c; s.vals=np.array(v['values'],float); s.n=len(s.vals)
        s.own=np.array(v['lengths'],float) if v['lengths'] else np.ones(s.n)
        s.unit=v['unit']; s.mean=v['mean']; s.L=v['length']; s.runs=v['runsInfo']; s.R=len(s.runs)
        s.runOf=np.zeros(s.n,int)
        for k,r in enumerate(s.runs):
            for j in range(r['count']): s.runOf[(r['from']+j)%s.n]=k
        s.sign=np.array([r['sign'] for r in s.runs])
        d=D[c]; mx=np.array(d['mx']); my=np.array(d['my'])
        # model turning number from dense model points (kept lap order)
        dx=np.diff(np.r_[mx,mx[:1]]); dy=np.diff(np.r_[my,my[:1]]); h=np.arctan2(dy,dx)
        dh=np.diff(np.r_[h,h[:1]]); dh=(dh+np.pi)%(2*np.pi)-np.pi
        s.turns=round(dh.sum()/(2*np.pi)); s.keptA=np.array(v['answer']['factors']); s.keptS=v['answer']['turnScale']
        s.modelX=v['measure']['modelCrossings']
    def lay(s,a,sig,dense=None):
        l=s.mean*s.own*2.0**a[s.runOf]; k=sig*s.unit*s.vals
        half=k*l/2; h0=np.r_[0,np.cumsum(k*l)]
        chord=np.where(np.abs(half)<1e-9,l,l*np.sin(half)/np.where(np.abs(half)<1e-9,1,half))
        x=np.r_[0,np.cumsum(chord*np.cos(h0[:-1]+half))]; y=np.r_[0,np.cumsum(chord*np.sin(h0[:-1]+half))]
        if dense is None: return x,y,h0,l
        X=[];Y=[]
        for i in range(s.n):
            m=max(1,int(math.ceil(l[i]/dense))); u=np.arange(m)*l[i]/m; hf=k[i]*u/2
            ch=np.where(np.abs(hf)<1e-9,u,u*np.sin(hf)/np.where(np.abs(hf)<1e-9,1,hf))
            X.append(x[i]+ch*np.cos(h0[i]+hf)); Y.append(y[i]+ch*np.sin(h0[i]+hf))
        return np.concatenate(X),np.concatenate(Y)
    def closure(s,p):
        a=p[:s.R]; sig=p[s.R]; x,y,h,l=s.lay(a,sig)
        return np.array([(h[-1]-2*np.pi*s.turns)*s.L/(2*np.pi), l.sum()-s.L, x[-1], y[-1]])/s.L*100
def crossings(X,Y):
    n=len(X); P=np.c_[X,Y]; Q=np.roll(P,-1,0); cnt=0
    for i in range(n):
        a=P[i];b=Q[i]; j=np.arange(i+2,n if i>0 else n-1)
        if len(j)==0: continue
        c=P[j];d=Q[j]
        def side(a,b,c): return np.sign((b[...,0]-a[...,0])*(c[...,1]-a[...,1])-(b[...,1]-a[...,1])*(c[...,0]-a[...,0]))
        cnt+=int(np.sum((side(a,b,c)*side(a,b,d)<0)&(side(c,d,a)*side(c,d,b)<0)))
    return cnt
def least_apart(X,Y,L):
    n=len(X); ds=L/n; best=1e9
    P=np.c_[X,Y]
    for i in range(0,n,2):
        d=np.hypot(P[:,0]-P[i,0],P[:,1]-P[i,1]); gap=np.abs(np.arange(n)-i)*ds; gap=np.minimum(gap,L-gap)
        m=gap>np.pi*d/2+1e-9
        if m.any(): best=min(best,d[m].min())
    return best
