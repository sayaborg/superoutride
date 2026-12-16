import sys; sys.path.insert(0,'tools')
import glbio, view, numpy as np, io, hashlib, os
from PIL import Image
from scipy import ndimage as ndi
OUT='out/corvette-c3-1970-for-painting-v1.glb'
js,binb=glbio.load('in/c3-src.glb'); prim=js['meshes'][0]['primitives'][0]
w=np.load('work/weld.npz'); inv=w['inv']; J=w['J']; X=np.load('work/X4.npy')
fn=np.cross(X[J[:,1]]-X[J[:,0]],X[J[:,2]]-X[J[:,0]]); N=np.zeros_like(X)
for i in range(3): np.add.at(N,J[:,i],fn)
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-20
P=X[inv].astype('<f4'); Nv=N[inv].astype('<f4')
for name,arr in (('POSITION',P),('NORMAL',Nv)):
    a=js['accessors'][prim['attributes'][name]]; bv=js['bufferViews'][a['bufferView']]; o=bv.get('byteOffset',0)+a.get('byteOffset',0); binb[o:o+arr.nbytes]=arr.tobytes()
    if name=='POSITION': a['min']=[float(v) for v in P.min(0)]; a['max']=[float(v) for v in P.max(0)]
tex=np.load('work/tex1.npy').copy(); cov=np.load('work/uvraster.npz')['tb']>=0
idx=ndi.distance_transform_edt(~cov,return_distances=False,return_indices=True); tex[~cov]=tex[idx[0],idx[1]][~cov]
png=io.BytesIO(); Image.fromarray(tex).save(png,'PNG'); png=png.getvalue()
iv=js['images'][0]['bufferView']; new=bytearray()
for k,bv in enumerate(js['bufferViews']):
    data=png if k==iv else bytes(binb[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']])
    while len(new)%4: new.append(0)
    bv['byteOffset']=len(new); bv['byteLength']=len(data); new+=data
js['images'][0]['mimeType']='image/png'; js['images'][0]['name']='corvette-c3-1970_basecolor.png'
js['buffers'][0]['byteLength']=len(new)+(-len(new))%4
ex=dict(np.load('work/wheel_extras.npy',allow_pickle=True).item())
node=js['nodes'][0]; node['name']='corvette-c3-1970'
node['extras']={**{'wheel_'+k:v for k,v in ex.items()},'paint':{'body':[231,10,14],'window':[10,10,12],'matteBlack':[22,22,24],'brakeLamp':[255,0,255]}}
glbio.save(OUT,js,new)
print(OUT,round(os.path.getsize(OUT)/1e6,1),'MB',hashlib.sha256(open(OUT,'rb').read()).hexdigest())
