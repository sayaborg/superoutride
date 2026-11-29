import sys,io,os,hashlib,time; sys.path.insert(0,'tools')
import glbio, ao, numpy as np
from PIL import Image
from scipy import ndimage as ndi
OUT='out/ford-f-700-1980.glb'
RED=(231,10,14); BLUE=(1,140,229); YEL=(245,180,20); WHT=(236,236,232); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
js,binb=glbio.load('in/f700-src.glb'); prim=js['meshes'][0]['primitives'][0]
w=np.load('work/weld.npz'); inv=w['inv']; J=w['J']; X=np.load('work/X4.npy'); torn=np.load('work/torn.npy')
I=glbio.acc(js,binb,prim['indices']).reshape(-1,3).astype(np.int64); I2=I[~torn]; J2=J[~torn]
fn=np.cross(X[J2[:,1]]-X[J2[:,0]],X[J2[:,2]]-X[J2[:,0]]); N=np.zeros_like(X)
for i in range(3): np.add.at(N,J2[:,i],fn)
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-20
P=X[inv].astype('<f4'); Nv=N[inv].astype('<f4')
UV=glbio.acc(js,binb,prim['attributes']['TEXCOORD_0']).astype('<f4').copy()
# the body's front wall had no skin behind the cab (the cab back stood in for it): one flat panel, 4 mm behind the wall's face
from scipy import ndimage as _n
_c=np.load('work/cls1.npy'); _in=_n.binary_erosion(_c==4,np.ones((15,15))); _r,_q=np.argwhere(_in)[len(np.argwhere(_in))//2]
fi_=np.load('work/fitinfo.npy',allow_pickle=True).item(); zw=fi_['ZBF']-0.004; n0=len(P)
quad=np.array([[-1.19,1.215,zw],[1.19,1.215,zw],[1.19,3.33,zw],[-1.19,3.33,zw]],'<f4')
P=np.vstack([P,quad]); Nv=np.vstack([Nv,np.tile(np.array([[0,0,1]],'<f4'),(4,1))]); UV=np.vstack([UV,np.tile(np.array([[(_q+0.5)/4096,(_r+0.5)/4096]],'<f4'),(4,1))])
I2=np.vstack([I2,[[n0,n0+1,n0+2],[n0,n0+2,n0+3]]]); print('front wall panel added at z %.4f, uv texel (%d,%d) class %d'%(zw,_r,_q,_c[_r,_q]))
tex=np.load('work/tex1.npy').copy(); I=np.vstack([I,[[0,0,0],[0,0,0]]]) if False else I; cls=np.load('work/cls1.npy'); r=np.load('work/uvraster.npz'); tb=r['tb'].astype(np.int64); wb=r['wb'].astype(np.float64); cov=tb>=0
d_,ind=ndi.distance_transform_edt(~cov,return_indices=True); pad=(~cov)&(d_<=8); tex[pad]=tex[ind[0][pad],ind[1][pad]]
def image(k):
    bv=js['bufferViews'][js['images'][k]['bufferView']]; o=bv.get('byteOffset',0); return np.array(Image.open(io.BytesIO(bytes(binb[o:o+bv['byteLength']]))).convert('RGB'))
mat=js['materials'][0]; ib=js['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']; im=js['textures'][mat['pbrMetallicRoughness']['metallicRoughnessTexture']['index']]['source']
M=image(im).copy(); gloss=np.isin(cls,(1,2,3,4,6,7)); dark=(tex.max(2)<72)&~gloss
M[...,1][dark]=230; M[...,1][gloss]=26
for k,nm in ((1,'red'),(2,'blue'),(3,'yellow'),(4,'white'),(6,'glass'),(7,'brake lamp'),(5,'matte black')): print('texels',nm,int(((cls==k)&cov).sum()))
keys=[RED,BLUE,YEL,WHT]
for nm,v,k in (('red',RED,1),('blue',BLUE,2),('yellow',YEL,3),('white',WHT,4)):
    near=(np.abs(tex.astype(int)-np.array(v)).max(2)<=8)&cov&(cls!=k); print('texels within 8 of the',nm,'key that are not it:',int(near.sum()))
print('texels within 4 of the glass that are not it:',int(((np.abs(tex.astype(int)-np.array(GLASS)).max(2)<=4)&cov&(cls!=6)).sum()))
t0=time.time(); Pd=P.astype(np.float64); A=np.empty(len(P))
for s in range(0,len(P),200000): A[s:s+200000]=ao.ao(Pd,Nv.astype(np.float64),I2,np.arange(s,min(len(P),s+200000)),192)
print('occlusion',round(time.time()-t0),'s, mean',A.mean().round(3))
O=np.ones(tex.shape[:2]); O[cov]=np.einsum('nk,nk->n',wb[cov],A[I[tb[cov]]]); O[pad]=O[ind[0][pad],ind[1][pad]]
O8=np.clip(np.round(O*255),0,255).astype(np.uint8); OC=np.stack([O8]*3,2)
def png(a):
    bio=io.BytesIO(); Image.fromarray(a).save(bio,'PNG'); return bio.getvalue()
ia=js['accessors'][prim['indices']]; assert ia['componentType']==5125
repl={js['accessors'][prim['attributes']['POSITION']]['bufferView']:P.tobytes(),js['accessors'][prim['attributes']['NORMAL']]['bufferView']:Nv.tobytes(),ia['bufferView']:I2.astype('<u4').tobytes(),js['accessors'][prim['attributes']['TEXCOORD_0']]['bufferView']:UV.tobytes(),
      js['images'][ib]['bufferView']:png(tex),js['images'][im]['bufferView']:png(M)}
ia['count']=int(I2.size); ia['max']=[int(I2.max())]
for _k in ('POSITION','NORMAL','TEXCOORD_0'): js['accessors'][prim['attributes'][_k]]['count']=len(P)
a=js['accessors'][prim['attributes']['POSITION']]; a['min']=[float(v) for v in P.min(0)]; a['max']=[float(v) for v in P.max(0)]
for k,nm in ((ib,'ford-f-700-1980_basecolor.png'),(im,'metallic_roughness.png')): js['images'][k]['mimeType']='image/png'; js['images'][k]['name']=nm
out=bytearray()
for i in sorted(range(len(js['bufferViews'])),key=lambda i:js['bufferViews'][i].get('byteOffset',0)):
    v=js['bufferViews'][i]; o=v.get('byteOffset',0); data=repl.get(i,bytes(binb[o:o+v['byteLength']]))
    while len(out)%4: out.append(0)
    v['byteOffset']=len(out); v['byteLength']=len(data); out+=data
while len(out)%4: out.append(0)
p=png(OC); js['bufferViews'].append({'buffer':0,'byteOffset':len(out),'byteLength':len(p)}); out+=p
js['images'].append({'name':'occlusion.png','mimeType':'image/png','bufferView':len(js['bufferViews'])-1}); js['textures'].append({'source':len(js['images'])-1,'sampler':0})
mat['occlusionTexture']={'index':len(js['textures'])-1}; js['buffers'][0]['byteLength']=len(out)+(-len(out))%4
ex=dict(np.load('work/wheel_extras.npy',allow_pickle=True).item())
pv=0 #((glbio.acc(js,binb,prim['attributes']['TEXCOORD_0'])[:,1]%1*4096).astype(int),0,4095),np.clip((glbio.acc(js,binb,prim['attributes']['TEXCOORD_0'])[:,0]%1*4096).astype(int),0,4095)]
node=js['nodes'][0]; node['name']='ford-f-700-1980'
node['extras']={'source':'K, Tripo model red_truck_3d_model.glb, fitted by Claude 2026-11-25, repainted 2026-11-30','vehicle':'Ford F-700 (F70) 1980, 4x2 regular cab, 171 in wheelbase, 370-4V, 14 ft x 96 in dry freight van body, US','units':'m','up':'+y','forward':'+z','left':'+x','origin':'ground, mid-wheelbase, centerline',
 'overall':{'length':round(float(P[:,2].max()-P[:,2].min()),4),'width_body':2.438,'width_with_mirrors':round(float(P[:,0].max()-P[:,0].min()),4),'height':round(float(P[:,1].max()),4),'wheelbase':4.343,'front_track':2.0,'rear_track_dual_centres':round(float(ex['RLi']['centre'][0]+ex['RLo']['centre'][0]),4)},
 'paint':{'red':list(RED),'blue':list(BLUE),'yellow':list(YEL),'white':list(WHT),'window':list(GLASS),'matteBlack':list(MATTE),'brakeLamp':list(BRAKE)},**{'wheel_'+k:v for k,v in ex.items()},
 'reflectance':{'roughness':{'paints':0.1,'glass':0.1,'brake_lamp':0.1,'black_parts':0.9}},
 'occlusion':{'note':'occlusion texture, R: the share of its surroundings a point sees, cosine-weighted, 96 directions a side; computed at the vertices'},
 'note':'chassis and cab sized by the tyres (9.00-20, 1.019 m) in height and by BBC 102 in, WB - CA 69 in in length; van body sized to Morgan GVSD79 14 ft x 96 in (4.410 x 2.438 x 2.169 m) on a 1.201 m floor line, 0.1 m behind the cab; width scale runs linearly from the rear axle (body 2.438 m) to the front axle (front track 2.000 m); the two side panels are white with the SAYA BORG logo K supplied (2.80 x 1.426 m) in the blue key, readable on both sides, and the blue key is the blue of the logo (K 2026-11-30); the rear sill is white; the grille is matte black all over (K); amber markers take the yellow key (K); brake lamps are the red of the two lower rear lamps; 1,152 triangles that joined the cab back to the body front were removed and a flat panel closes the body front wall behind the cab; geometry unchanged from the 2026-11-25 file'}
glbio.save(OUT,js,out); print(OUT,round(os.path.getsize(OUT)/1e6,1),'MB',hashlib.sha256(open(OUT,'rb').read()).hexdigest())
print('measured on the file: length %.4f height %.4f width %.4f | triangles %d (removed %d)'%(P[:,2].max()-P[:,2].min(),P[:,1].max(),P[:,0].max()-P[:,0].min(),len(I2),int(torn.sum())-2))
