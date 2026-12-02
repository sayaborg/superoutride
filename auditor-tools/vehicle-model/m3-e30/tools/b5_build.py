"""BMW M3 1987: write the GLB. One paint key."""
import sys,io,os,hashlib,time; sys.path.insert(0,'tools')
import glbio, ao, numpy as np
from PIL import Image
from scipy import ndimage as ndi
NAME='bmw-m3-1987'; OUT='out/%s.glb'%NAME
P0=(200,20,26); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
js,binb=glbio.load('in/src.glb'); prim=js['meshes'][0]['primitives'][0]
w=np.load('work/weld.npz'); inv=w['inv']; J=w['J']; X=np.load('work/X4.npy')
I=glbio.acc(js,binb,prim['indices']).reshape(-1,3).astype(np.int64)
fn=np.cross(X[J[:,1]]-X[J[:,0]],X[J[:,2]]-X[J[:,0]]); N=np.zeros_like(X)
for i in range(3): np.add.at(N,J[:,i],fn)
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-20
P=X[inv].astype('<f4'); Nv=N[inv].astype('<f4'); UV=glbio.acc(js,binb,prim['attributes']['TEXCOORD_0']).astype('<f4').copy()
tex=np.load('work/tex1.npy').copy(); cls=np.load('work/cls1.npy').copy(); r=np.load('work/uvraster.npz'); tb=r['tb'].astype(np.int64); wb=r['wb'].astype(np.float64); cov=tb>=0; T=4096
brake=(tex==BRAKE).all(2)&cov
gloss=np.isin(cls,(1,3))|brake; keys=[P0]; I2=I
d_,ind=ndi.distance_transform_edt(~cov,return_indices=True); pad=(~cov)&(d_<=8)
tex[pad]=tex[ind[0][pad],ind[1][pad]]
# supplied texels close to the key or the glass must not be read as one
near=(np.abs(tex.astype(int)-np.array(P0)).max(2)<=8)&cov&(cls!=1)
print('supplied texels within 8 of the key %s, darkened by 20: %d'%(P0,int(near.sum()))); tex[near]=np.clip(tex[near].astype(int)-20,0,255)
ng=(np.abs(tex.astype(int)-np.array(GLASS)).max(2)<=4)&cov&(cls!=3); print('texels within 4 of the glass that are not it -> matte:',int(ng.sum())); tex[ng]=MATTE
nb_=(np.abs(tex.astype(int)-np.array(BRAKE)).max(2)<=8)&cov&~brake; print('texels within 8 of the brake lamp colour that are not it:',int(nb_.sum()))
def image(k):
    bv=js['bufferViews'][js['images'][k]['bufferView']]; o=bv.get('byteOffset',0); return np.array(Image.open(io.BytesIO(bytes(binb[o:o+bv['byteLength']]))).convert('RGB'))
mat=js['materials'][0]; ib=js['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']; im=js['textures'][mat['pbrMetallicRoughness']['metallicRoughnessTexture']['index']]['source']
M=image(im).copy(); dark=(tex.max(2)<72)&~gloss
M[...,1][dark]=230; M[...,1][gloss]=26
for k,nm in ((1,'paint key'),(3,'glass'),(2,'matte black')): print('texels',nm,int(((cls==k)&cov).sum()))
print('texels brake lamp',int(brake.sum()))
t0=time.time(); Pd=P.astype(np.float64); A=np.empty(len(P))
for s in range(0,len(P),200000): A[s:s+200000]=ao.ao(Pd,Nv.astype(np.float64),I2,np.arange(s,min(len(P),s+200000)),192)
print('occlusion',round(time.time()-t0),'s, mean',A.mean().round(3))
# single vertices far darker than everything round them (a ray start caught under a stray sliver of the model) take their neighbours' mean
import scipy.sparse as sp
nw=len(X); Aw=np.zeros(nw); cw=np.zeros(nw); np.add.at(Aw,inv,A[:len(inv)]); np.add.at(cw,inv,1); Aw/=cw
E=np.concatenate([J[:,[0,1]],J[:,[1,2]],J[:,[2,0]]]); Adj=sp.coo_matrix((np.ones(len(E)*2),(np.concatenate([E[:,0],E[:,1]]),np.concatenate([E[:,1],E[:,0]]))),shape=(nw,nw)).tocsr(); Adj.data[:]=1.0
deg=np.asarray(Adj.sum(1)).ravel(); fixed=0
for _ in range(2):
    m1=(Adj@Aw)/np.maximum(deg,1); m2=(Adj@m1)/np.maximum(deg,1); bad=(Aw<0.6*m2)&(m2>0.5); Aw[bad]=m2[bad]; fixed+=int(bad.sum())
print('occlusion: %d lone dark vertices raised to their surroundings'%fixed); A[:len(inv)]=Aw[inv]
O=np.ones(tex.shape[:2]); O[cov]=np.einsum('nk,nk->n',wb[cov],A[I[tb[cov]]]); O[pad]=O[ind[0][pad],ind[1][pad]]
O8=np.clip(np.round(O*255),0,255).astype(np.uint8); OC=np.stack([O8]*3,2)
def png(a):
    bio=io.BytesIO(); Image.fromarray(a).save(bio,'PNG'); return bio.getvalue()
# the triangles are written in Morton order of their centres, so the baker's area-run sampling spreads evenly.
# the file's mesh: K's model has 5.0 million triangles (a file over GitHub's 100 MB); it is thinned to 2 million by removing vertices,
# none moved, the borders of the texture's pieces kept (meshoptimizer, attributes: texture coordinates and normals).
nb=len(inv)
if not os.path.exists('work/simp.npy'):
    import subprocess
    os.makedirs('work/simp',exist_ok=True); Pb=X[inv].astype('<f4'); Nb=N[inv].astype('<f4'); UVb=glbio.acc(js,binb,prim['attributes']['TEXCOORD_0']).astype('<f4')
    I.astype('<u4').tofile('work/simp/idx.u32'); Pb.tofile('work/simp/pos.f32'); np.hstack([UVb,Nb*0.5]).astype('<f4').tofile('work/simp/att.f32')
    print(subprocess.run(['node','simp/simp.mjs','work/simp','2000000','1'],capture_output=True,text=True).stdout.strip())
    Is_=np.fromfile('work/simp/out.u32','<u4').reshape(-1,3).astype(np.int64); c_=(Pb[Is_[:,0]]+Pb[Is_[:,1]]+Pb[Is_[:,2]]).astype(np.float64)/3; q_=np.floor((c_-c_.min(0))/0.002).astype(np.uint64)
    def spread(v):
        v=v&np.uint64(0x1fffff); v=(v|(v<<np.uint64(32)))&np.uint64(0x1f00000000ffff); v=(v|(v<<np.uint64(16)))&np.uint64(0x1f0000ff0000ff)
        v=(v|(v<<np.uint64(8)))&np.uint64(0x100f00f00f00f00f); v=(v|(v<<np.uint64(4)))&np.uint64(0x10c30c30c30c30c3); v=(v|(v<<np.uint64(2)))&np.uint64(0x1249249249249249); return v
    np.save('work/simp.npy',Is_[np.argsort(spread(q_[:,0])|(spread(q_[:,1])<<np.uint64(1))|(spread(q_[:,2])<<np.uint64(2)),kind='stable')])
Is=np.load('work/simp.npy'); used=np.unique(Is); remap=np.full(len(P),-1,np.int64); remap[used]=np.arange(len(used))
print('thinned: triangles %d -> %d, vertices %d -> %d | sha256 of the kept vertices\' positions %s'%(len(I),len(Is),nb,len(used),hashlib.sha256(P[used].tobytes()).hexdigest()[:16]))
P=P[used]; Nv=Nv[used]; UV=UV[used]; I2=remap[Is]
ia=js['accessors'][prim['indices']]; assert ia['componentType']==5125
repl={js['accessors'][prim['attributes']['POSITION']]['bufferView']:P.tobytes(),js['accessors'][prim['attributes']['NORMAL']]['bufferView']:Nv.tobytes(),ia['bufferView']:I2.astype('<u4').tobytes(),js['accessors'][prim['attributes']['TEXCOORD_0']]['bufferView']:UV.tobytes(),
      js['images'][ib]['bufferView']:png(tex),js['images'][im]['bufferView']:png(M)}
ia['count']=int(I2.size); ia['max']=[int(I2.max())]
for _k in ('POSITION','NORMAL','TEXCOORD_0'): js['accessors'][prim['attributes'][_k]]['count']=len(P)
a=js['accessors'][prim['attributes']['POSITION']]; a['min']=[float(v) for v in P.min(0)]; a['max']=[float(v) for v in P.max(0)]
for k,nm in ((ib,NAME+'_basecolor.png'),(im,'metallic_roughness.png')): js['images'][k]['mimeType']='image/png'; js['images'][k]['name']=nm
out=bytearray()
for i in sorted(range(len(js['bufferViews'])),key=lambda i:js['bufferViews'][i].get('byteOffset',0)):
    v=js['bufferViews'][i]; o=v.get('byteOffset',0); data=repl.get(i,bytes(binb[o:o+v['byteLength']]))
    while len(out)%4: out.append(0)
    v['byteOffset']=len(out); v['byteLength']=len(data); out+=data
while len(out)%4: out.append(0)
p=png(OC); js['bufferViews'].append({'buffer':0,'byteOffset':len(out),'byteLength':len(p)}); out+=p
js['images'].append({'name':'occlusion.png','mimeType':'image/png','bufferView':len(js['bufferViews'])-1}); js['textures'].append({'source':len(js['images'])-1,'sampler':0})
mat['occlusionTexture']={'index':len(js['textures'])-1}; js['buffers'][0]['byteLength']=len(out)+(-len(out))%4
ex=dict(np.load('work/wheel_extras.npy',allow_pickle=True).item()); body=np.load('work/bodyv.npy')
node=js['nodes'][0]; node['name']=NAME
mirror=(X[:,1]>0.72)&(X[:,2]>0.25)&(X[:,2]<0.80)&(np.abs(X[:,0])>0.72)
node['extras']={'source':'K, Tripo model red_bmw_car_3d_model.glb, fitted by Claude 2026-12-03','vehicle':'BMW M3 1987 (E30, European, S14B23 2.3 L four, 200 PS without a catalyst, Getrag 265 five-speed dog-leg, the coupe)',
 'units':'m','up':'+y','forward':'+z','left':'+x','origin':'ground, mid-wheelbase, centerline',
 'overall':{'length':round(float(X[:,2].max()-X[:,2].min()),4),'width':round(float(X[body&~mirror,0].max()-X[body&~mirror,0].min()),4),'width_with_mirrors':round(float(X[:,0].max()-X[:,0].min()),4),'height':round(float(X[:,1].max()),4),'wheelbase':2.562,'front_track':1.412,'rear_track':1.424},
 'paint':{'body':list(P0),'window':list(GLASS),'matteBlack':list(MATTE),'brakeLamp':list(BRAKE)},**{'wheel_'+k:v for k,v in ex.items()},
 'reflectance':{'roughness':{'paints':0.1,'glass':0.1,'brake_lamp':0.1,'black_parts':0.9}},
 'occlusion':{'note':'occlusion texture, R: the share of its surroundings a point sees, cosine-weighted, 96 directions a side; computed at the vertices'},
 'note':'sized to BMW: 4.345 m long, 1.680 m across the painted body (the door mirrors stand outside it), the roof 1.370 m up, wheelbase 2.562 m, treads 1.412 and 1.424 m; against the length the width is scaled by 1.0017 and the height by 0.9969; the wheelbase was 2.470 m: between the axles stretched by 1.067, the overhangs in the model\'s own share (0.802 and 0.981 m); the front wings moved outward up to 46.7 mm a side so that they, like the rear wings, are the car\'s widest (K, 2026-12-03); tyres 205/55R15 taken as 0.6065 m across and 0.205 m wide, made round about the hub (K\'s tyres sagged 12 mm below their rims, the front ones\' feet leaning out), upright, their contact centres on the treads, the lowest point on the road; rims made 0.208 m alike; the windows glass inside their whole outlines and their surfaces levelled, the ripples under some 10 cm taken out, the glass next to the frames kept (K, 2026-12-03, for the Aston Martin), the frames round them matte black; the tail lamps\' red lenses, between the amber and the reversing lamps, are the brake lamps; the badges (the roundels on the bonnet and the boot, the M3 on the grille and on the boot) as supplied; the front lamps, the indicators, the reversing lamps, the mirrors\' glass, the wheels and the exhaust tips as supplied; the mesh is thinned from 5.0 to 2.0 million triangles without moving a vertex, written in Morton order'}
glbio.save(OUT,js,out); print(OUT,os.path.getsize(OUT),'bytes',hashlib.sha256(open(OUT,'rb').read()).hexdigest())
print('measured on the file: length %.4f height %.4f width %.4f | vertices %d triangles %d'%(P[:,2].max()-P[:,2].min(),P[:,1].max(),P[:,0].max()-P[:,0].min(),len(P),len(I2)))
print('extras overall',node['extras']['overall'])
