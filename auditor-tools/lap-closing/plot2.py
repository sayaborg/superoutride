from lc import *
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
fp='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
fm.fontManager.addfont(fp); plt.rcParams['font.family']=fm.FontProperties(fname=fp).get_name()
A=json.load(open('a1.json'))
fig,axs=plt.subplots(7,2,figsize=(10,35),dpi=120)
for ax,c in zip(axs.flat,K):
    s=Course(c); o=A[c]['all']; p=np.array(o['p']); X,Y=s.lay(p[:s.R],p[s.R],dense=5)
    d=D[c]; MX=np.array(d['mx']); MY=np.array(d['my']); n=400
    def res(x,y,m): 
        t=np.linspace(0,1,len(x),endpoint=False); tt=np.linspace(0,1,m,endpoint=False); return np.interp(tt,t,x),np.interp(tt,t,y)
    lx,ly=res(X,Y,n); mx,my=res(MX,MY,n); best=None
    for sh in range(0,n,4):
        ax_,ay_=np.roll(mx,-sh),np.roll(my,-sh)
        Ac=lx-lx.mean();Bc=ly-ly.mean();Cc=ax_-ax_.mean();Dc=ay_-ay_.mean()
        th=math.atan2((Ac*Dc-Bc*Cc).sum(),(Ac*Cc+Bc*Dc).sum())
        rx=Ac*math.cos(th)-Bc*math.sin(th);ry=Ac*math.sin(th)+Bc*math.cos(th)
        e=((rx-Cc)**2+(ry-Dc)**2).mean()
        if best is None or e<best[0]: best=(e,th,ax_.mean(),ay_.mean())
    e,th,cx,cy=best
    Xc=X-lx.mean();Yc=Y-ly.mean(); RX=Xc*math.cos(th)-Yc*math.sin(th)+cx; RY=Xc*math.sin(th)+Yc*math.cos(th)+cy
    ok=o['x']==s.modelX
    ax.plot(np.r_[MX,MX[:1]],np.r_[MY,MY[:1]],color='#888780',lw=3,label='手本')
    ax.plot(np.r_[RX,RX[:1]],np.r_[RY,RY[:1]],color='#0F6E56' if ok else '#D85A30',lw=1.6,label='表をいちばん変えない周回')
    ax.plot([RX[0]],[RY[0]],'o',color='#0F6E56' if ok else '#D85A30',ms=6)
    ax.set_aspect('equal'); ax.invert_yaxis(); ax.axis('off')
    k=A[c]['kept']
    ax.set_title(f"{name(c)}{'' if ok else '（自分と交わる：'+str(o['x'])+' 回、手本は '+str(s.modelX)+' 回）'}\n倍率 今 ×{k['fmin']:.2f}〜{k['fmax']:.2f} → ×{o['fmin']:.2f}〜{o['fmax']:.2f}　手本から平均 {math.sqrt(e):.0f} m",fontsize=12)
axs.flat[0].legend(loc='lower right',fontsize=10,frameon=False)
fig.suptitle('手本（灰）と、手本を見ずに表をいちばん変えずに閉じた周回（緑。橙は交わり方が手本と違う物）',fontsize=13,y=0.995)
fig.tight_layout(rect=(0,0,1,0.99)); fig.savefig('least-change-vs-model.png')
