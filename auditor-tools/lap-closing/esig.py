from lc import *
out={}
for c in K:
    s=Course(c); rows=[]
    net=(s.unit*s.vals*s.mean*s.own).sum()/(2*np.pi)
    for sig in np.arange(0.40,1.61,0.05):
        best=None
        for start in (np.zeros(s.R),):
            f=lambda a:(a**2).sum()
            r=minimize(f,start,jac=lambda a:2*a,constraints=[{'type':'eq','fun':lambda a:s.closure(np.r_[a,sig])}],method='SLSQP',bounds=[(-3,3)]*s.R,options={'maxiter':1000,'ftol':1e-13})
            a=r.x; ok=np.abs(s.closure(np.r_[a,sig])).max()<1e-6
            if ok: X,Y=s.lay(a,sig,dense=5); best=(float(f(a)),crossings(X,Y),float(least_apart(X,Y,s.L)),float(2**a.min()),float(2**a.max()))
        rows.append((round(float(sig),2),best))
    out[c]=rows
    print(name(c).ljust(12),'modelX',s.modelX,'turns',s.turns,'net@1 %.2f'%net)
    print('   ',' '.join('%.2f:%s'%(sg,('%.2f/%d'%(b[0],b[1])) if b else '--') for sg,b in rows),flush=True)
json.dump(out,open('esig.json','w'))
