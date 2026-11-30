"""Pontiac Firebird Trans Am 1979 (K's model, green): flat colours on the texture. Two paint keys: the body, and the gold of the hood bird and of TRANS AM on the tail;
glass, matte black, brake lamp.
K 2026-12-01: the hood carries the bird of K's picture in gold (its outline; the picture's inner lines are too fine for the game's pictures, so the figure is filled); TRANS AM is written again in gold on the tail panel, its face levelled; the letters on the front wings and the doors go, levelled.
Chosen here, not K's: the scoop carries no part of the bird; the red and orange block on the roof and the sunk rectangle round it go;
the brake lamp is the red strip under the rear lamps; the small birds behind the side windows, the lamps, grilles, mirrors' glass and wheels are as supplied."""
import sys; sys.path.insert(0,'tools')
import numpy as np
from scipy import ndimage as ndi
from PIL import Image, ImageDraw
PAINT=(200,20,26); GOLD=(214,164,44); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
z=np.load('work/uvraster.npz'); tb=z['tb'].astype(np.int64); cov=tb>=0
a=np.load('work/tex0.npy').astype(np.int32); T=4096
pos=np.load('work/texpos.npy'); c0=np.load('work/cls0.npy').copy(); nrm=np.load('work/texnrm.npy')
fi=np.load('work/fitinfo.npy',allow_pickle=True).item(); wh=np.load('work/wheels0.npy',allow_pickle=True).item()
x,y,zz=pos[...,0],pos[...,1],pos[...,2]; nx,ny,nz=nrm[...,0],nrm[...,1],nrm[...,2]; ax=np.abs(x)
r,g,b=[a[...,k].astype(float) for k in range(3)]; lum=(r+g+b)/3
cls=np.zeros((T,T),np.uint8); cls[c0==2]=2; cls[c0==1]=1
def components(m,VOX):
    Pc=pos[m].astype(float); lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int)
    occ=np.zeros(tuple(ijk.max(0)+3),bool); occ[tuple(ijk.T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3)))
    l=lab[tuple(ijk.T)]; return Pc,l,np.bincount(l,minlength=n+1),np.nonzero(m.ravel())[0]
# tyres and wheels
keep=np.zeros((T,T),bool); s0=fi['s0']; sy=fi['sy']
for k_ in wh:
    zc=fi['zf'] if k_[0]=='F' else fi['zr']; cy=wh[k_][1]*sy; r0=wh[k_][2]
    rho=np.sqrt(((zz-zc)/s0)**2+((y-cy)/sy)**2)/r0          # in tyre radii, as supplied
    keep|=cov&(ax>0.55)&(rho<1.06)&((x>0)==(k_[1]=='L'))
np.save('work/keep.npy',keep)
# glass: the dark pieces above the waist, inside the body's width
m=(c0==2)&(y>0.86)&(ax<0.86); Pc,l,sz,idx=components(m,0.012)
for rr in np.argsort(-sz)[:20]:
    if rr==0 or sz[rr]<3000: continue
    q=Pc[l==rr]; lo_,hi_=q.min(0),q.max(0)
    if lo_[1]<0.85 or hi_[1]<1.0: print('dark piece, not a window:',sz[rr],lo_.round(2),hi_.round(2)); continue
    sel=np.zeros(T*T,bool); sel[idx[l==rr]]=True; sel=sel.reshape(T,T); cls[sel]=3
    # what lies on the pane inside its outline is glass too (the inside mirror seen through the windscreen)
    d=0 if abs(nrm[sel][:,0].mean())>0.6 else 1; u,v=[k for k in range(3) if k!=d]; G=0.01
    box=cov&(pos[...,d]>lo_[d]-0.03)&(pos[...,d]<hi_[d]+0.03)&(pos[...,u]>lo_[u])&(pos[...,u]<hi_[u])&(pos[...,v]>lo_[v])&(pos[...,v]<hi_[v])
    iu=np.floor((pos[...,u][box]-lo_[u])/G).astype(int)+4; iv=np.floor((pos[...,v][box]-lo_[v])/G).astype(int)+4
    M=np.zeros((int((hi_[u]-lo_[u])/G)+9,int((hi_[v]-lo_[v])/G)+9),bool); gg=sel[box]; M[iu[gg],iv[gg]]=True
    M=ndi.binary_fill_holes(ndi.binary_closing(M,np.ones((3,3)),iterations=2)); M=ndi.binary_erosion(M,np.ones((3,3)),iterations=2)
    inside=np.zeros((T,T),bool); inside[box]=M[iu,iv]; add=inside&(cls!=3)&(cls!=1); cls[add]=3
    print('window',sz[rr],lo_.round(2),hi_.round(2),'| on the pane, made glass:',int(add.sum()))
fixed=cls==3
def topaint(mask,name):
    q=mask&cov&~fixed&~keep&(cls!=1); print('%s -> paint: %d texels (gold %d, red %d, amber %d, dark %d, other %d)'%(name,int(q.sum()),*[int((q&(c0==k)).sum()) for k in (6,4,5,2,0)])); cls[q]=1; return q
# the roof: everything on its panel is body colour (the red and orange block, the sunk rectangle's shading, stray dark dots)
roofm=topaint((y>1.19)&(ny>0.5)&(ax<0.60)&(zz>-1.02)&(zz<0.12),'roof panel')
# the letters on the front wings and the doors (K)
topaint((ax>0.84)&(y>0.570)&(y<0.660)&(((zz>0.645)&(zz<1.05))|((zz>-0.83)&(zz<-0.63))),'letters on the wings and doors')
# the tail panel's face (K): the garbled letters go; TRANS AM is written again in gold
face=cov&(zz<-2.30)&(nz<-0.3)&(ax<0.62)&(y>0.798)&(y<0.885)
topaint(face&(((c0==6)|(c0==5)|(c0==0))|((ax<0.575)&(y>0.795)&(y<0.878))),'tail panel letters')
H=0.050; S=0.0005; adv=[]; pen=0.0                                   # letters 50 mm tall on a 0.5 mm grid: strokes 9 mm, each letter 44 mm wide (M 58), 14 mm apart, the word gap 40 mm
W_=0.075; st=0.013
GL={'T':[(0,1,1,1),(0.5,0,0.5,1)],'R':[(0,0,0,1),(0,1,1,1),(1,1,1,0.5),(0,0.5,1,0.5),(0.45,0.5,1,0)],'A':[(0,0,0,1),(1,0,1,1),(0,1,1,1),(0,0.45,1,0.45)],
    'N':[(0,0,0,1),(1,0,1,1),(0,1,1,0)],'S':[(1,1,0,1),(0,1,0,0.5),(0,0.5,1,0.5),(1,0.5,1,0),(1,0,0,0)],'M':[(0,0,0,1),(1,0,1,1),(0,1,0.5,0.35),(0.5,0.35,1,1)]}
word='TRANS AM'; widths=[0.050 if ch==" " else (0.095 if ch=="M" else W_) for ch in word]; total=sum(widths)+0.020*(len(word)-1)
img=Image.new('L',(int(total/S)+40,int(H/S)+40),0); dr=ImageDraw.Draw(img); px=20
for ch,wd in zip(word,widths):
    if ch!=' ':
        for (u0,v0,u1,v1) in GL[ch]:
            p0=(px+(st/2+u0*(wd-st))/S,20+(H-(st/2+v0*(H-st)))/S); p1=(px+(st/2+u1*(wd-st))/S,20+(H-(st/2+v1*(H-st)))/S)
            dr.line([p0,p1],fill=255,width=int(round(st/S))); 
            for p in (p0,p1): dr.rectangle([p[0]-st/2/S,p[1]-st/2/S,p[0]+st/2/S,p[1]+st/2/S],fill=255)
    px+=int(round((wd+0.020)/S))
L=np.asarray(img)>127; YC=0.836
uu=((-x)+total/2)/S+20; vv=((YC+H/2)-y)/S+20                             # read from behind the car: the reader's right is the car's left... the car's left (+x) is the reader's left
ok=face&(uu>=0)&(uu<L.shape[1]-1)&(vv>=0)&(vv<L.shape[0]-1)
let=np.zeros((T,T),bool); let[ok]=L[vv[ok].astype(int),uu[ok].astype(int)]
print('TRANS AM: %.3f m wide, %.3f m tall, centre y %.3f | gold texels %d, x %.3f..%.3f y %.3f..%.3f'%(total,H,YC,int(let.sum()),x[let].min(),x[let].max(),y[let].min(),y[let].max()))
# the hood bird (K's picture): the figure is the second key. 1.763 mm to the picture's dot: tail feathers' end 2.10 m ahead of the middle, wing tips 0.88 m, 1.246 m across
B=np.asarray(Image.open('in/bird.jpg').convert('RGB')).astype(int); gm=B.min(2)<200   # the whole figure, gold lines and dark filling alike: at the size the game draws the car the lines alone (9 mm) break into dashes (tried, 2026-12-01)
gm=ndi.zoom(gm.astype(float),4,order=1)>0.5; SB=0.001763/4; hB,wB=gm.shape
ub=wB/2+x/SB; vb=hB-(2.10-zz)/SB
hood=cov&(ny>0.45)&(y>0.70)&(zz>0.80)&(zz<2.16)&(ax<0.70)&~((ax<0.215)&(zz>0.84)&(zz<1.345))&(cls==1)
okb=hood&(ub>=0)&(ub<wB-1)&(vb>=0)&(vb<hB-1); bird=np.zeros((T,T),bool); bird[okb]=gm[vb[okb].astype(int),ub[okb].astype(int)]
print('hood bird: gold texels %d, x %.3f..%.3f z %.3f..%.3f'%(int(bird.sum()),x[bird].min(),x[bird].max(),zz[bird].min(),zz[bird].max()))
cls[let|bird]=5; fixed|=let|bird
out=a.copy()
# brake lamp: the red strip under the rear lamps
br=cov&(c0==4)&(zz<-2.38)&(y>0.62)&(y<0.69)&(ax<0.84); br=ndi.binary_closing(br,np.ones((3,3)))&cov&(zz<-2.38)
q=pos[br]; print('brake lamp: %d texels, |x| ..%.3f y %.3f..%.3f z %.3f..%.3f'%(len(q),np.abs(q[:,0]).max(),q[:,1].min(),q[:,1].max(),q[:,2].min(),q[:,2].max()))
cls[br]=0; out[br]=BRAKE; fixed|=br
# specks: tiny clusters of other colours inside the paint are absorbed (under 40 texels; not amber, not near lamps or wheels)
oth=(cls==0)&cov&~br&(c0!=5)&(c0!=6)&(c0!=4)
labk,nk=ndi.label(oth,np.ones((3,3))); szk=np.bincount(labk.ravel(),minlength=nk+1); szk[0]=0
prot=keep|fixed|(cov&(zz>2.15))|(cov&(zz<-2.36))
small=oth&(szk[labk]<40)&~prot
idx2=ndi.distance_transform_edt((cls==0)|~cov,return_distances=False,return_indices=True)
cls[small]=cls[idx2[0],idx2[1]][small]
print('absorbed small other texels',int(small.sum()))
dk=(cls==2)&cov; labd,nd=ndi.label(dk,np.ones((3,3))); szd=np.bincount(labd.ravel(),minlength=nd+1); szd[0]=0
ring=ndi.binary_dilation(dk,np.ones((5,5)))&~dk&cov; big=ndi.grey_dilation(labd,size=(5,5))
nb_all=np.bincount(big[ring],minlength=nd+1); nb_paint=np.bincount(big[ring&(cls==1)],minlength=nd+1)
okc=(szd>0)&(szd<40)&(nb_paint>0.8*np.maximum(nb_all,1)); speck=dk&okc[labd]&~prot
cls[speck]=1; print('dark specks inside the paint -> paint: %d clusters, %d texels'%(int(okc.sum()),int(speck.sum())))
print('paint texels inside the wheels, left as they came:',int((keep&(cls==1)).sum())); cls[keep&(cls==1)]=0
out[cls==1]=PAINT; out[cls==2]=MATTE; out[cls==3]=GLASS; out[cls==5]=GOLD
print('paint %.3f gold %.4f matte %.3f glass %.3f other %.3f'%tuple((cls[cov]==k).mean() for k in (1,5,2,3,0)))
np.save('work/cls1.npy',cls); np.save('work/tex1.npy',out.astype(np.uint8)); np.save('work/roofm.npy',roofm)
