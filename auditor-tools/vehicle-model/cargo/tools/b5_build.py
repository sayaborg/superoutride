"""Ford Cargo CF6000 1986: write the GLB. Four paint keys (the F-700's). The triangles of work/dropfaces.npy are left out; the mesh is thinned to 2.0 million triangles
(meshoptimizer, no vertex moved) and written in Morton order."""
import sys,io,os,hashlib,time; sys.path.insert(0,'tools')
import glbio, ao, numpy as np, scipy.sparse as sp
from PIL import Image
from scipy import ndimage as ndi
NAME='ford-cargo-cf-6000-1986'; OUT='out/%s.glb'%NAME
RED=(231,10,14); BLUE=(24,40,130); YEL=(245,180,20); WHT=(236,236,232); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255); KEYS=[RED,BLUE,YEL,WHT]
js,binb=glbio.load('in/cargo-src.glb'); prim=js['meshes'][0]['primitives'][0]
w=np.load('work/weld.npz'); inv=w['inv']; J=w['J']; X=np.load('work/X4.npy'); drop=np.load('work/dropfaces.npy')
I=glbio.acc(js,binb,prim['indices']).reshape(-1,3).astype(np.int64); I2=I[~drop]; J2=J[~drop]
fn=np.cross(X[J2[:,1]]-X[J2[:,0]],X[J2[:,2]]-X[J2[:,0]]); N=np.zeros_like(X)
for i in range(3): np.add.at(N,J2[:,i],fn)
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-20
P=X[inv].astype('<f4'); Nv=N[inv].astype('<f4'); UV=glbio.acc(js,binb,prim['attributes']['TEXCOORD_0']).astype('<f4').copy()
tex=np.load('work/tex1.npy').copy(); cls=np.load('work/cls1.npy'); r=np.load('work/uvraster.npz'); tb=r['tb'].astype(np.int64); wb=r['wb'].astype(np.float64); cov=tb>=0; T=4096
d_,ind=ndi.distance_transform_edt(~cov,return_indices=True); pad=(~cov)&(d_<=8); tex[pad]=tex[ind[0][pad],ind[1][pad]]
def image(k):
    bv=js['bufferViews'][js['images'][k]['bufferView']]; o=bv.get('byteOffset',0); return np.array(Image.open(io.BytesIO(bytes(binb[o:o+bv['byteLength']]))).convert('RGB'))
mat=js['materials'][0]; ib=js['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']; im=js['textures'][mat['pbrMetallicRoughness']['metallicRoughnessTexture']['index']]['source']
M=image(im).copy(); gloss=np.isin(cls,(1,2,3,4,6,7)); dark=(tex.max(2)<72)&~gloss
M[...,1][dark]=230; M[...,1][gloss]=26
for k,nm in ((1,'red'),(2,'blue'),(3,'yellow'),(4,'white'),(6,'glass'),(7,'brake lamp'),(5,'matte black')): print('texels',nm,int(((cls==k)&cov).sum()))
for nm,v,k in (('red',RED,1),('blue',BLUE,2),('yellow',YEL,3),('white',WHT,4)):
    print('texels within 8 of the',nm,'key that are not it:',int(((np.abs(tex.astype(int)-np.array(v)).max(2)<=8)&cov&(cls!=k)).sum()))
print('texels within 4 of the glass that are not it:',int(((np.abs(tex.astype(int)-np.array(GLASS)).max(2)<=4)&cov&(cls!=6)).sum()))
t0=time.time(); Pd=P.astype(np.float64); A=np.empty(len(P))
for s in range(0,len(P),200000): A[s:s+200000]=ao.ao(Pd,Nv.astype(np.float64),I2,np.arange(s,min(len(P),s+200000)),192)
print('occlusion',round(time.time()-t0),'s, mean',A.mean().round(3))
nw=len(X); Aw=np.zeros(nw); cw=np.zeros(nw); np.add.at(Aw,inv,A); np.add.at(cw,inv,1); Aw/=cw
E=np.concatenate([J2[:,[0,1]],J2[:,[1,2]],J2[:,[2,0]]]); Adj=sp.coo_matrix((np.ones(len(E)*2),(np.concatenate([E[:,0],E[:,1]]),np.concatenate([E[:,1],E[:,0]]))),shape=(nw,nw)).tocsr(); Adj.data[:]=1.0
deg=np.asarray(Adj.sum(1)).ravel(); fixed=0
for _ in range(2):
    m1=(Adj@Aw)/np.maximum(deg,1); m2=(Adj@m1)/np.maximum(deg,1); bad=(Aw<0.6*m2)&(m2>0.5); Aw[bad]=m2[bad]; fixed+=int(bad.sum())
print('occlusion: %d lone dark vertices raised to their surroundings'%fixed); A=Aw[inv]
O=np.ones(tex.shape[:2]); O[cov]=np.einsum('nk,nk->n',wb[cov],A[I[tb[cov]]]); O[pad]=O[ind[0][pad],ind[1][pad]]
O8=np.clip(np.round(O*255),0,255).astype(np.uint8); OC=np.stack([O8]*3,2)
def png(a):
    bio=io.BytesIO(); Image.fromarray(a).save(bio,'PNG'); return bio.getvalue()
if not os.path.exists('work/simp.npy'):
    import subprocess
    os.makedirs('work/simp',exist_ok=True)
    I2.astype('<u4').tofile('work/simp/idx.u32'); P.tofile('work/simp/pos.f32'); np.hstack([UV,Nv*0.5]).astype('<f4').tofile('work/simp/att.f32')
    print(subprocess.run(['node','simp/simp.mjs','work/simp','2000000','1'],capture_output=True,text=True,env={**os.environ,'PATH':'/home/claude/node24/node_modules/.bin:'+os.environ['PATH']}).stdout.strip())
    Is_=np.fromfile('work/simp/out.u32','<u4').reshape(-1,3).astype(np.int64); c_=(P[Is_[:,0]]+P[Is_[:,1]]+P[Is_[:,2]]).astype(np.float64)/3; q_=np.floor((c_-c_.min(0))/0.002).astype(np.uint64)
    def spread(v):
        v=v&np.uint64(0x1fffff); v=(v|(v<<np.uint64(32)))&np.uint64(0x1f00000000ffff); v=(v|(v<<np.uint64(16)))&np.uint64(0x1f0000ff0000ff)
        v=(v|(v<<np.uint64(8)))&np.uint64(0x100f00f00f00f00f); v=(v|(v<<np.uint64(4)))&np.uint64(0x10c30c30c30c30c3); v=(v|(v<<np.uint64(2)))&np.uint64(0x1249249249249249); return v
    np.save('work/simp.npy',Is_[np.argsort(spread(q_[:,0])|(spread(q_[:,1])<<np.uint64(1))|(spread(q_[:,2])<<np.uint64(2)),kind='stable')])
Is=np.load('work/simp.npy'); used=np.unique(Is); remap=np.full(len(P),-1,np.int64); remap[used]=np.arange(len(used))
print('triangles: supplied %d, left out %d, thinned to %d | vertices %d -> %d'%(len(I),int(drop.sum()),len(Is),len(P),len(used)))
Pw=P[used]; Nw=Nv[used]; UVw=UV[used]; Iw=remap[Is]
ia=js['accessors'][prim['indices']]; assert ia['componentType']==5125
repl={js['accessors'][prim['attributes']['POSITION']]['bufferView']:Pw.tobytes(),js['accessors'][prim['attributes']['NORMAL']]['bufferView']:Nw.tobytes(),ia['bufferView']:Iw.astype('<u4').tobytes(),js['accessors'][prim['attributes']['TEXCOORD_0']]['bufferView']:UVw.tobytes(),
      js['images'][ib]['bufferView']:png(tex),js['images'][im]['bufferView']:png(M)}
ia['count']=int(Iw.size); ia['max']=[int(Iw.max())]
for _k in ('POSITION','NORMAL','TEXCOORD_0'): js['accessors'][prim['attributes'][_k]]['count']=len(Pw)
a=js['accessors'][prim['attributes']['POSITION']]; a['min']=[float(v) for v in Pw.min(0)]; a['max']=[float(v) for v in Pw.max(0)]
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
ex={k:{a:(float(b) if not isinstance(b,list) else [float(c) for c in b]) for a,b in v.items()} for k,v in np.load('work/wheel_extras.npy',allow_pickle=True).item().items()}
fi=np.load('work/fitinfo.npy',allow_pickle=True).item()
node=js['nodes'][0]; node['name']=NAME
node['extras']={'source':'K, Tripo model red_truck_3d_model (1).glb, fitted by Claude 2026-11-30','vehicle':'Ford Cargo CF6000 1986, US, 153 in wheelbase, 6.6 L turbo diesel six, five-speed manual, 16 ft dry van body','units':'m','up':'+y','forward':'+z','left':'+x','origin':'ground, mid-wheelbase, centerline',
 'overall':{'length':round(float(Pw[:,2].max()-Pw[:,2].min()),4),'width_body':2.438,'width_with_mirrors':round(float(Pw[:,0].max()-Pw[:,0].min()),4),'height':round(float(Pw[:,1].max()),4),'wheelbase':3.8862,'front_track':2.0422,'rear_track_dual_centres':round(ex['RLi']['centre'][0]+ex['RLo']['centre'][0],4)},
 'paint':{'red':list(RED),'blue':list(BLUE),'yellow':list(YEL),'white':list(WHT),'window':list(GLASS),'matteBlack':list(MATTE),'brakeLamp':list(BRAKE)},**{'wheel_'+k:v for k,v in ex.items()},
 'reflectance':{'roughness':{'paints':0.1,'glass':0.1,'brake_lamp':0.1,'black_parts':0.9}},
 'occlusion':{'note':'occlusion texture, R: the share of its surroundings a point sees, cosine-weighted, 96 directions a side; computed at the vertices'},
 'note':'chassis and cab sized by the tyres (10R22.5, 1.019 m, an estimate) in height and by Ford\'s 1986 Cargo catalogue in length (wheelbase 153 in, bumper to front axle 52.7 in); the length between the axles is taken out of the chassis between the wheels; van body sized to 16 ft (5.020 x 2.438 x 2.169 m, from the F-700\'s Morgan data, an estimate) on a 1.201 m lower edge, its front wall 0.1 m behind the effective back of cab (30 in behind the front axle), its ends at the chassis scale and its middle shortened; width scale runs linearly from the rear axle (body 2.438 m) to the front axle (front tread 80.4 in); K 2026-11-30: the body is made a straight box (its sides stood askew, 2.345 m wide at the front and 2.507 m at the rear), its sides flat panels (side doors, hardware and ribs gone), the steps under them left out, the white box on the cab roof levelled, the rear bumper bar drawn in under the body\'s rear end and painted the cab\'s key, the roof\'s stains painted over, the five marker lamps on the cab roof painted amber, the light parts under the body\'s rear edge matte black, K\'s logo on both sides in the four keys, readable on both; amber lamps on the cab and the markers at the body\'s rear end take the yellow key, the body\'s other markers are painted over; brake lamps are the two lamps under the body\'s rear end; the mesh is thinned from 4.8 to 2.0 million triangles without moving a vertex, written in Morton order'}
glbio.save(OUT,js,out); print(OUT,os.path.getsize(OUT),'bytes',hashlib.sha256(open(OUT,'rb').read()).hexdigest())
print('measured on the file: length %.4f height %.4f width %.4f | vertices %d triangles %d'%(Pw[:,2].max()-Pw[:,2].min(),Pw[:,1].max(),Pw[:,0].max()-Pw[:,0].min(),len(Pw),len(Iw)))
