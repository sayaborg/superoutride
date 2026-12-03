from solve3 import *
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
fp='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
fm.fontManager.addfont(fp); plt.rcParams['font.family']=fm.FontProperties(fname=fp).get_name()
S={}
for f in ['s3-continental.json','s3-pole.json','s3-final.json']: S.update(json.load(open(f)))
fig,axs=plt.subplots(7,2,figsize=(10,35),dpi=120)
for ax,c in zip(axs.flat,K):
    s=P3(c); k=s.k; pk=np.r_[k.keptA,k.keptS,0.0]; dk=s.rep(pk); rk,mk,(XK,YK)=s.P(pk,True)
    d=S[c]['60.0']['best']; _,_,(X,Y)=s.P(np.array(d['p']),True)
    ax.plot(s.MXp,s.MYp,color='#888780',lw=3,label='手本')
    ax.plot(np.r_[XK,XK[:1]],np.r_[YK,YK[:1]],color='#185FA5',lw=1.0,ls='--',label='今の周回')
    ax.plot(np.r_[X,X[:1]],np.r_[Y,Y[:1]],color='#0F6E56',lw=1.6,label='w = 60 m')
    ax.set_aspect('equal'); ax.invert_yaxis(); ax.axis('off')
    ax.set_title(f"{name(c)}\n今 ×{dk['fmin']:.2f}〜{dk['fmax']:.2f}・ふつう {dk['med']:.0f} %・{rk:.0f} m\n→ ×{d['fmin']:.2f}〜{d['fmax']:.2f}・ふつう {d['med']:.0f} %・{d['rms']:.0f} m",fontsize=11)
    row=[name(c),'%.0f%%/%.0fm (x%.2f-%.2f)'%(dk['med'],rk,dk['fmin'],dk['fmax'])]
    for w in ('30.0','60.0','120.0'):
        b=S[c][w]['best']; objs=sorted(x['obj'] for x in S[c][w]['sols'] if x['valid'])
        row.append('%.0f%%/%.0fm (x%.2f-%.2f) E%.2f'%(b['med'],b['rms'],b['fmin'],b['fmax'],b['E']))
    print(' | '.join(row),'| nowE %.2f'%dk['E'])
axs.flat[0].legend(loc='lower right',fontsize=9,frameon=False)
fig.suptitle('手本（灰）、今の周回（青の点線）、w = 60 m の周回（緑）。「ふつう」は倍率の変化の中央値、m は手本からの二乗平均',fontsize=12,y=0.997)
fig.tight_layout(rect=(0,0,1,0.995)); fig.savefig('lc-w60-all.png')
