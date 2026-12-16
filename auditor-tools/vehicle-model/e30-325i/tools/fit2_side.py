"""BMW: one side section from the door's front edge to the tail (K 2026-11-26: the rear fender, whose upper edge spreads outward, takes the front fender's shape).
The model's body grows wider toward the rear and its shoulder leans out more there. Each station along the car is scaled in x so that its belt-line
half-width equals the station at z = 0.3 m, and its shoulder (0.80 to 0.90 m up) so that it leans in as that station's does."""
import sys; sys.path.insert(0,'tools')
import numpy as np
w=np.load('work/weld.npz'); X0=w['X']; Cw=w['Cw']; Q=np.load('work/X1.npy'); fi=np.load('work/fitinfo.npy',allow_pickle=True).item()
x=(X0[:,0]-fi['xc'])*fi['sxF']; y=Q[:,1]; z=Q[:,2]; white=Cw.min(1)>165
Z0,Z1=0.30,-1.95; ZR=fi['zr']
def half(zc,yc,dy=0.012,dz=0.05):
    m=white&(np.abs(z-zc)<dz)&(np.abs(y-yc)<dy); return np.abs(x[m]).max() if m.sum()>20 else np.nan
from scipy.ndimage import gaussian_filter
from scipy.interpolate import RegularGridInterpolator
zs=np.arange(Z1,Z0+1e-9,0.05); ysg=np.arange(0.36,0.881,0.02)
H=np.array([[half(v,yc,0.012,0.03) for yc in ysg] for v in zs]); h0=np.array([half(Z0,yc,0.012,0.05) for yc in ysg])
R=h0[None,:]/H
# the rear wheel arch's lip, which stands 4 cm out of the body side in the model, is drawn in with the rest: the front arch has no such lip
for j in range(len(ysg)):
    col=R[:,j]; okc=np.isfinite(col)
    if okc.sum()>len(zs)//3: R[:,j]=np.interp(zs,zs[okc],col[okc])
    else: R[:,j]=np.nan
for i in range(len(zs)):
    row=R[i]; okr=np.isfinite(row); R[i]=np.interp(ysg,ysg[okr],row[okr])      # the rubbing strip's height has no white: carried across in height
R=np.clip(R,0.93,1.05); R=gaussian_filter(R,(1.5,1.0),mode='nearest')
f=RegularGridInterpolator((zs,ysg),R,bounds_error=False,fill_value=None)
m=f(np.stack([np.clip(z,Z1,Z0),np.clip(y,ysg[0],ysg[-1])],1)); fade=np.clip((Z0+0.15-z)/0.15,0,1); m=1+(m-1)*fade
xn=x*m
# one scale for the whole car: the widest white body, mirrors left out, is 64.8 in
body=white&(y>0.3)&(y<0.95)&~((z>0.35)&(z<0.95)&(y>0.84))
g=(1.6459/2)/np.abs(xn[body]).max(); xn*=g
print('x factor: min %.3f max %.3f | at the belt (0.76 m) by z:'%(np.nanmin(R),np.nanmax(R)),{float(round(v,1)):round(float(f([[v,0.76]])[0]),3) for v in (0.3,-0.5,-1.0,-1.5,-1.95)},'| at 0.90 m:',{float(round(v,1)):round(float(f([[v,0.90]])[0]),3) for v in (0.3,-0.5,-1.0,-1.5,-1.95)},'| whole-car factor %.4f'%g)
Q2=Q.copy(); Q2[:,0]=xn; np.save('work/X1a.npy',Q); np.save('work/X1.npy',Q2)
fi2=dict(fi); fi2['sxR']=fi['sxF']*g*float(f([[ZR,0.76]])[0]); fi2['sxF']=fi['sxF']*g; fi2['side']=True; np.save('work/fitinfo.npy',fi2,allow_pickle=True)
x=xn
print('after: half-width of the white body by height')
ys=np.arange(0.40,0.95,0.05); print('  z      '+' '.join('%5.2f'%v for v in ys))
for zc_ in (1.9,0.7,0.3,-0.2,-0.7,-1.7,-1.9,-2.1):
    print('%6.2f  '%zc_+' '.join('%5.3f'%half(zc_,yc) for yc in ys))
print('white body width overall %.4f | with mirrors %.4f'%(2*np.abs(x[body]).max(),x.max()-x.min()))
