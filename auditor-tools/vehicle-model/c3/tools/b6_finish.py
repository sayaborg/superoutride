import sys,io,json,hashlib,time,os,numpy as np; sys.path.insert(0,'tools'); import glbio,ao
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
SRC='out/corvette-c3-1970-for-painting-v1.glb'; DST='out/corvette-c3-1970.glb'
PAINT=(231,10,14); MAG=(255,0,255); WIN=(10,10,12); MATTE=(22,22,24)
js,b,P,N,UV,I=ao.load(SRC)
ref=ao.load('out/corvette-c3-1970-for-painting-v1.glb'); assert np.array_equal(P,ref[2]) and np.array_equal(I,ref[5])
def img(k):
    bv=js['bufferViews'][js['images'][k]['bufferView']];o=bv.get('byteOffset',0);return np.array(Image.open(io.BytesIO(bytes(b[o:o+bv['byteLength']]))).convert('RGB'))
B=img(0); M=img(1).copy(); B0=B.copy()
r=np.load('work/uvraster.npz'); tb=r['tb'].astype(np.int64); wb=r['wb'].astype(np.float64); cov=tb>=0
# texel positions on the finished shape
X=np.full(B.shape,np.nan,np.float32); t=tb[cov]; ww=wb[cov]
X[cov]=(P[I[t,0]]*ww[:,0:1]+P[I[t,1]]*ww[:,1:2]+P[I[t,2]]*ww[:,2:3]).astype(np.float32); np.save('painted/texpos.npy',X)
# 1) K's colours to the base colours. K's black is the matte black, never the glass.
n_red=int((B==(215,5,17)).all(2).sum()); n_blk=int((B==(17,17,17)).all(2).sum())
B4=np.array(Image.open(io.BytesIO(bytes(ref[1][ref[0]['bufferViews'][ref[0]['images'][0]['bufferView']].get('byteOffset',0):][:ref[0]['bufferViews'][ref[0]['images'][0]['bufferView']]['byteLength']]))).convert('RGB'))
kblk=(B==(17,17,17)).all(2)&(B!=B4).any(2); n_blk=int(kblk.sum())      # only where K painted it; the same value elsewhere is the model's own
B[(B==(215,5,17)).all(2)]=PAINT; B[kblk]=MATTE
print('K red -> key',n_red,'| K black -> matte',n_blk)
# 2) small islands of a flat colour go to what surrounds them; specks of other colours inside one flat colour too
FLAT=[PAINT,MAG,MATTE,WIN]
def cls(T):
    c=np.zeros(T.shape[:-1],np.uint8)
    for k,v in enumerate(FLAT,1): c[(T==v).all(-1)]=k
    return c
ys,xs=np.nonzero(cov); Pc=X[cov].astype(float); C=B[cov].copy(); cc=cls(C)
VOX=0.004; lo=Pc.min(0)-2*VOX; ijk=np.floor((Pc-lo)/VOX).astype(int); shp=tuple(ijk.max(0)+3); tree=cKDTree(Pc); log=[]
def comps(m):
    occ=np.zeros(shp,bool); occ[tuple(ijk[m].T)]=True; lab,n=ndi.label(occ,np.ones((3,3,3))); l=np.zeros(len(Pc),int); l[m]=lab[tuple(ijk[m].T)]; return l,np.bincount(l,minlength=n+1)
def absorb(idx,why,need=0.0,other_ok=True):
    nb=np.unique(np.concatenate(tree.query_ball_point(Pc[idx[::max(1,len(idx)//400)]],0.006))); nb=np.setdiff1d(nb,idx)
    if len(nb)==0: return
    k=np.bincount(cc[nb],minlength=5); kk=int(k.argmax())
    if kk==0 and not other_ok: return
    if k[kk]<need*len(nb): return
    src=nb[cc[nb]==kk]; d,i=cKDTree(Pc[src]).query(Pc[idx]); C[idx]=C[src[i]]; log.append((why,len(idx),Pc[idx].mean(0).round(2).tolist(),kk))
for k,lim in ((1,200),(2,200),(3,200),(4,200)):
    l,sz=comps(cc==k)
    for rr in np.nonzero((sz>0)&(sz<lim))[0]:
        if rr: absorb(np.nonzero(l==rr)[0],f'island of {k}')
cc=cls(C); l,sz=comps(cc==0)
for rr in np.nonzero((sz>0)&(sz<60))[0]:
    if rr: absorb(np.nonzero(l==rr)[0],'speck',need=0.7,other_ok=False)
B[ys,xs]=C; d_,ind=ndi.distance_transform_edt(~cov,return_indices=True); pad=(~cov)&(d_<=8); B[pad]=B[ind[0][pad],ind[1][pad]]
from collections import Counter
print('absorbed:',Counter((w,k) for w,_,_,k in log),'texels',sum(n for _,n,_,_ in log))
for e in sorted(log,key=lambda e:-e[1])[:12]: print('  ',e)
print('texels changed against what K returned (inside the covered area):',int(((B!=B0).any(2)&cov).sum()),'of which only the red and black renamed:',n_red+n_blk)
# anything else that close to the glass colour would be taken for glass: it is a black part
nw=(np.abs(B.astype(int)-WIN).max(2)<=4)&~(B==WIN).all(2); print('near-glass texels of other parts -> matte',int((nw&cov).sum())); B[nw]=MATTE
# 3) roughness: paint, glass, brake lamp 0.10; other dark parts 0.90; the rest as it was
pa=(B==PAINT).all(2); mg=(B==MAG).all(2); wn=(B==WIN).all(2); gloss=pa|mg|wn; dark=(B.max(2)<72)&~gloss
M[...,1][dark]=230; M[...,1][gloss]=26
print('texels: paint',int((pa&cov).sum()),'glass',int((wn&cov).sum()),'brake lamp',int((mg&cov).sum()),'matte black',int(((B==MATTE).all(2)&cov).sum()),'| gloss',int((gloss&cov).sum()),'matt',int((dark&cov).sum()))
near=(np.abs(B.astype(int)-PAINT).max(2)<=8)&~pa&cov; nearw=(np.abs(B.astype(int)-WIN).max(2)<=4)&~wn&cov
print('within 8 of the paint but not it:',int(near.sum()),'| within 4 of the glass but not it:',int(nearw.sum()))
# 4) occlusion at the vertices
t0=time.time(); A=np.empty(len(P))
for s in range(0,len(P),200000): A[s:s+200000]=ao.ao(P,N,I,np.arange(s,min(len(P),s+200000)),192,False)
print('occlusion',round(time.time()-t0),'s, mean',A.mean().round(3)); np.save('painted/ao.npy',A)
O=np.ones(B.shape[:2]); O[cov]=np.einsum('nk,nk->n',wb[cov],A[I[tb[cov]]]); O[pad]=O[ind[0][pad],ind[1][pad]]
O8=np.clip(np.round(O*255),0,255).astype(np.uint8); OC=np.stack([O8]*3,2)
def png(a):
    bio=io.BytesIO(); Image.fromarray(a).save(bio,'PNG'); return bio.getvalue()
mat=js['materials'][0]; ib=js['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']; im=js['textures'][mat['pbrMetallicRoughness']['metallicRoughnessTexture']['index']]['source']
new={ib:(png(B),'corvette-c3-1970_basecolor.png'),im:(png(M),'metallic_roughness.png')}; out=bytearray()
for i in sorted(range(len(js['bufferViews'])),key=lambda i:js['bufferViews'][i].get('byteOffset',0)):
    v=js['bufferViews'][i]; o=v.get('byteOffset',0); data=bytes(b[o:o+v['byteLength']])
    for k,(p,name) in new.items():
        if js['images'][k]['bufferView']==i: data=p; js['images'][k]['mimeType']='image/png'; js['images'][k]['name']=name
    while len(out)%4: out.append(0)
    v['byteOffset']=len(out); v['byteLength']=len(data); out+=data
while len(out)%4: out.append(0)
p=png(OC); js['bufferViews'].append({'buffer':0,'byteOffset':len(out),'byteLength':len(p)}); out+=p
js['images'].append({'name':'occlusion.png','mimeType':'image/png','bufferView':len(js['bufferViews'])-1}); js['textures'].append({'source':len(js['images'])-1,'sampler':0})
mat['occlusionTexture']={'index':len(js['textures'])-1}; js['buffers'][0]['byteLength']=len(out)+(-len(out))%4
e=js['nodes'][0]['extras']; w={k:e[k] for k in ('wheel_FL','wheel_FR','wheel_RL','wheel_RR')}
C2=B[np.clip((UV[:,1]%1*4096).astype(int),0,4095),np.clip((UV[:,0]%1*4096).astype(int),0,4095)]; pv=(C2==PAINT).all(1)
js['nodes'][0]['extras']={'source':'K, Tripo model red_sports_car_3d_model__5_.glb, fitted by Claude 2026-11-25','vehicle':'Chevrolet Corvette Stingray Sport Coupe 1970 (19437, base 350 V8, M20 four-speed, US)','units':'m','up':'+y','forward':'+z','left':'+x','origin':'ground, mid-wheelbase, centerline',
 'overall':{'length':round(float(P[:,2].max()-P[:,2].min()),4),'width':round(float(P[pv,0].max()-P[pv,0].min()),4),'height':round(float(P[:,1].max()),4),'wheelbase':2.489,'front_track':1.491,'rear_track':1.509},
 'body_paint':list(PAINT),'glass':list(WIN),'brake_lamp':list(MAG),'matte_black':list(MATTE),**w,'paint':{'body':list(PAINT),'window':list(WIN),'matteBlack':list(MATTE),'brakeLamp':list(MAG)},
 'reflectance':{'roughness':{'body_paint':0.1,'glass':0.1,'brake_lamp':0.1,'black_parts':0.9},'note':'body paint replaced by the key colour; four panes glass and made flat; brake lamps are the lenses of the outer pair of rear lamps, the inner pair as supplied (K); chrome, grille, lamps, mirrors, bumpers and wheels as supplied; dark parts matte black; tyres F70-15 as round tyres of the rolling radius GM gives (772 rev/mile), standing on the road, at the 1970 treads'},
 'occlusion':{'note':'occlusion texture, R: the share of its surroundings a point sees, cosine-weighted, 96 directions a side; computed at the vertices'},
 'note':'sized to the GM 1970 Corvette specifications (February 1970): length 182.5 in, wheelbase 98.0 in, overhangs 40.6 and 43.9 in, height 47.8 in, front fender 69.0 in and rear fender 68.8 in wide; the width scale runs linearly between the axles; two door mirrors, four red rear lamps and a one-piece roof are as K supplied them'}
glbio.save(DST,js,out); print(DST,round(os.path.getsize(DST)/1e6,1),'MB',hashlib.sha256(open(DST,'rb').read()).hexdigest())
