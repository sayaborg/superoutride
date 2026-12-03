import json, math, sys
import matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager as fm
fp='/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
fm.fontManager.addfont(fp); plt.rcParams['font.family']=fm.FontProperties(fname=fp).get_name()
d=json.load(open('dense.json'))
names={'pole-position-ii-fuji':'PP2 FUJI','pole-position-ii-suzuka':'PP2 SUZUKA','pole-position-ii-seaside':'PP2 SEASIDE','final-lap-2-japan':'FL2 JAPAN','final-lap-2-monaco':'FL2 MONACO','final-lap-2-italy':'FL2 ITALY'}
fig,axs=plt.subplots(7,2,figsize=(10,34),dpi=120)
for ax,(c,v) in zip(axs.flat,d.items()):
    x,y,mx,my=v['x'],v['y'],v['mx'],v['my']
    dev=[math.hypot(a-b,e-f) for a,b,e,f in zip(x,mx,y,my)]
    step=max(1,len(x)//60)
    for i in range(0,len(x),step): ax.plot([x[i],mx[i]],[y[i],my[i]],color='#E24B4A',lw=0.8,alpha=0.7,zorder=1)
    ax.plot(mx+mx[:1],my+my[:1],color='#888780',lw=3,zorder=2,label='手本')
    ax.plot(x+x[:1],y+y[:1],color='#185FA5',lw=1.6,zorder=3,label='周回')
    ax.plot([x[0]],[y[0]],'o',color='#185FA5',ms=6,zorder=4)
    ax.set_aspect('equal'); ax.invert_yaxis(); ax.axis('off')
    n=names.get(c,'CC '+c.split('-')[-1].upper())
    ax.set_title(f"{n}\nずれ 平均 {sum(dev)/len(dev):.0f} m・最大 {max(dev):.0f} m（1 周 {v['length']:.0f} m）",fontsize=13)
axs.flat[0].legend(loc='lower right',fontsize=11,frameon=False)
fig.suptitle('手本（灰）と今の周回（青）。赤は、同じ道のりの点どうしを結んだ線。丸はスタート',fontsize=13,y=0.995)
fig.tight_layout(rect=(0,0,1,0.99)); fig.savefig('lap-vs-model.png')
