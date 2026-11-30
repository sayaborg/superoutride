"""Cadillac Sedan deVille 1980: write the GLB. Variant 'civil': two keys (the body, the roof's covering).
Variant 'police' (K 2026-12-01: as CISCO HEAT's own sedan): the same body; the four doors, the roof and the pillars white (a second key), the rest the body's key;
on each front door an eight-pointed star in the body's key; JALECO in white on each rear wing; a light bar on the middle of the roof, red lenses either side of a white centre (a third key)."""
import sys,io,os,hashlib,time; sys.path.insert(0,'tools')
import glbio, ao, numpy as np
from PIL import Image
from scipy import ndimage as ndi
VAR=sys.argv[1]; NAME='cadillac-sedan-deville-1980' if VAR=='civil' else 'cadillac-sedan-deville-police-1980'; OUT='out/%s.glb'%NAME
P0=(80,16,32); ROOF=(104,52,72); GLASS=(10,10,12); MATTE=(22,22,24); BRAKE=(255,0,255)
BODY=(214,30,30); WHITE=(236,236,232); GOLD=(214,164,44); GOLD2=(150,104,24); LENS=(240,20,10); BARC=(196,198,202); FOOT=(60,60,64)
js,binb=glbio.load('in/src.glb'); prim=js['meshes'][0]['primitives'][0]
w=np.load('work/weld.npz'); inv=w['inv']; J=w['J']; X=np.load('work/X4.npy')
I=glbio.acc(js,binb,prim['indices']).reshape(-1,3).astype(np.int64)
fn=np.cross(X[J[:,1]]-X[J[:,0]],X[J[:,2]]-X[J[:,0]]); N=np.zeros_like(X)
for i in range(3): np.add.at(N,J[:,i],fn)
N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-20
P=X[inv].astype('<f4'); Nv=N[inv].astype('<f4'); UV=glbio.acc(js,binb,prim['attributes']['TEXCOORD_0']).astype('<f4').copy()
tex=np.load('work/tex1.npy').copy(); cls=np.load('work/cls1.npy').copy(); r=np.load('work/uvraster.npz'); tb=r['tb'].astype(np.int64); wb=r['wb'].astype(np.float64); cov=tb>=0; T=4096
brake=(tex==BRAKE).all(2)&cov
pos=np.load('work/texpos.npy'); nrm=np.load('work/texnrm.npy'); x,y,zz=pos[...,0],pos[...,1],pos[...,2]
gloss=np.isin(cls,(1,3,6))|brake; keys=[P0,ROOF]; I2=I; extra_note=''; boxrough=[]
if VAR=='police':
    paint=cls==1; top=cls==6
    door=paint&(np.abs(x)>0.6)&(np.abs(x)<0.97)&(zz<0.80)&(zz>-1.32)&(y<=0.92)&(y>0.32)   # the four doors, seam to seam, from the sill moulding to the belt (read off the texture)
    pillar=paint&(y>0.935)&(zz>-1.75)&(zz<0.80)                            # the windscreen's pillars and the paint round the side windows, white as the original's
    white=door|top|pillar; tex[paint&~white]=BODY; tex[white]=WHITE; cls[white]=4
    print('police: body texels %d, doors %d, roof and pillars %d'%(int((paint&~white).sum()),int(door.sum()),int(top.sum())))
    # the star: eight points, in the body's key, on each front door
    zc,yc,R=0.245,0.62,0.23; u=zz-zc; v=y-yc; rho=np.hypot(u,v); th=np.arctan2(v,u)
    side=cov&(np.abs(nrm[...,0])>0.35)&(np.abs(x)>0.7)&(cls==4)
    k=8; a_=np.abs(np.mod(th+np.pi/k,2*np.pi/k)-np.pi/k)/(np.pi/k)          # 0 on a point's axis, 1 between two points
    star=(rho<R*(1-0.47*a_))&(rho>0.12*R)
    em=side&star; tex[em]=BODY; cls[em]=1
    print('door stars: texels %d, centre z %.3f y %.2f radius %.2f m'%(int(em.sum()),zc,yc,R))
    # JALECO on each rear wing, white: read from outside, so it runs rearward on the left side and forward on the right
    from PIL import ImageDraw, ImageFont
    f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',200); bb=f.getbbox('JALECO'); Wt,Ht=bb[2]-bb[0],bb[3]-bb[1]
    im_=Image.new('L',(Wt,Ht),0); ImageDraw.Draw(im_).text((-bb[0],-bb[1]),'JALECO',255,font=f); tm=np.asarray(im_)>127
    z0,hh,yb=-1.42,0.15,0.685; ln=hh*Wt/Ht
    for sgn in (1,-1):
        uu=(z0-zz)/ln if sgn>0 else (zz-(z0-ln))/ln; vv=(y-yb)/hh
        q=cov&(x*sgn>0.7)&(np.abs(nrm[...,0])>0.35)&(uu>=0)&(uu<1)&(vv>=0)&(vv<1)&((cls==1)|((cls==0)&(tex.max(2)<150)))   # on the wing's paint and its shaded edge, not on the bright mouldings
        iy=np.clip(((1-vv[q])*Ht).astype(int),0,Ht-1); ix=np.clip((uu[q]*Wt).astype(int),0,Wt-1); hit=tm[iy,ix]
        t_=np.zeros_like(cov); t_[q]=hit; tex[t_]=WHITE; cls[t_]=4
        print('JALECO %s: %d texels, z %.2f..%.2f, y %.3f..%.3f'%('left' if sgn>0 else 'right',int(t_.sum()),z0-ln,z0,yb,yb+hh))
    keys=[BODY,WHITE,LENS]
    gloss=np.isin(cls,(1,3,4))|brake
    free=ndi.binary_erosion(~cov,np.ones((41,41))); fr_=np.argwhere(free); assert len(fr_)>5
    spots=[fr_[len(fr_)*(i+1)//7] for i in range(5)]
    zc_=-0.69                                                               # the middle of the roof panel, between the windscreen's top and the rear window's
    crown=float(X[(np.abs(X[:,0])<0.05)&(np.abs(X[:,2]-zc_)<0.05),1].max()); edge=float(X[(np.abs(np.abs(X[:,0])-0.46)<0.03)&(np.abs(X[:,2]-zc_)<0.05)&(X[:,1]>1.2),1].max())
    y0=crown+0.012
    boxes=[((-0.14,0.14),(y0,y0+0.115),(zc_-0.13,zc_+0.13),WHITE,0.3),((0.14,0.52),(y0,y0+0.135),(zc_-0.14,zc_+0.14),LENS,0.1),((-0.52,-0.14),(y0,y0+0.135),(zc_-0.14,zc_+0.14),LENS,0.1),
           ((0.43,0.49),(edge-0.03,y0),(zc_-0.05,zc_+0.05),FOOT,0.9),((-0.49,-0.43),(edge-0.03,y0),(zc_-0.05,zc_+0.05),FOOT,0.9)]
    Vn=[];Nn=[];Un=[];In=[]; n0=len(P)
    for (bx,by,bz,col,rough),(ty_,tx_) in zip(boxes,spots):
        tex[ty_-18:ty_+19,tx_-18:tx_+19]=col; boxrough.append((ty_,tx_,rough))
        c=np.array([[bx[i],by[j],bz[k]] for i in (0,1) for j in (0,1) for k in (0,1)],float)
        faces=[((0,1,3,2),(-1,0,0)),((4,6,7,5),(1,0,0)),((0,4,5,1),(0,-1,0)),((2,3,7,6),(0,1,0)),((0,2,6,4),(0,0,-1)),((1,5,7,3),(0,0,1))]
        for q,nn in faces:
            b=n0+len(Vn); Vn+=[c[i] for i in q]; Nn+=[nn]*4; Un+=[((tx_+0.5)/T,(ty_+0.5)/T)]*4
            v0,v1,v2=c[q[0]],c[q[1]],c[q[2]]; flip=np.dot(np.cross(v1-v0,v2-v0),nn)<0
            In+=[[b,b+2,b+1],[b,b+3,b+2]] if flip else [[b,b+1,b+2],[b,b+2,b+3]]
    P=np.vstack([P,np.array(Vn,'<f4')]); Nv=np.vstack([Nv,np.array(Nn,'<f4')]); UV=np.vstack([UV,np.array(Un,'<f4')]); I2=np.vstack([I,np.array(In)])
    print('light bar: roof crown %.4f, at x 0.46 %.4f | bar y %.4f..%.4f, x +-0.52, z %.2f..%.2f | %d vertices, %d triangles added'%(crown,edge,y0,y0+0.135,zc_-0.14,zc_+0.14,len(Vn),len(In)))
    extra_note='; police (as CISCO HEAT\'s own sedan, K): the four doors, the roof and the pillars take the second key (white), the rest of the paint the first; an eight-pointed star in the first key on each front door, 0.46 m across; JALECO in the second key on each rear wing; a light bar of five boxes on the middle of the roof (two red lenses in the third key, a white centre, two feet), the body otherwise vertex for vertex the civil model'
d_,ind=ndi.distance_transform_edt(~cov,return_indices=True); pad=(~cov)&(d_<=8)
for ty_,tx_,_ in boxrough: pad[ty_-18:ty_+19,tx_-18:tx_+19]=False
tex[pad]=tex[ind[0][pad],ind[1][pad]]
kcls={0:1,1:4,2:7} if VAR=='police' else {0:1,1:6}
for i,kc in enumerate(keys):
    near=(np.abs(tex.astype(int)-np.array(kc)).max(2)<=8)&cov&(cls!=kcls[i])
    print('supplied texels within 8 of key %d %s, darkened by 20: %d'%(i+1,kc,int(near.sum()))); tex[near]=np.clip(tex[near].astype(int)-20,0,255)
ng=(np.abs(tex.astype(int)-np.array(GLASS)).max(2)<=4)&cov&(cls!=3); print('texels within 4 of the glass that are not it -> matte:',int(ng.sum())); tex[ng]=MATTE
nb_=(np.abs(tex.astype(int)-np.array(BRAKE)).max(2)<=8)&cov&~brake; print('texels within 8 of the brake lamp colour that are not it:',int(nb_.sum()))
def image(k):
    bv=js['bufferViews'][js['images'][k]['bufferView']]; o=bv.get('byteOffset',0); return np.array(Image.open(io.BytesIO(bytes(binb[o:o+bv['byteLength']]))).convert('RGB'))
mat=js['materials'][0]; ib=js['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']; im=js['textures'][mat['pbrMetallicRoughness']['metallicRoughnessTexture']['index']]['source']
M=image(im).copy(); dark=(tex.max(2)<72)&~gloss
M[...,1][dark]=230; M[...,1][gloss]=26
for ty_,tx_,rough in boxrough: M[ty_-18:ty_+19,tx_-18:tx_+19]=(255,int(rough*255),0)
for k,nm in ((1,'paint key 1'),(4,'white'),(5,'star'),(6,'lens'),(3,'glass'),(2,'matte black')): print('texels',nm,int(((cls==k)&cov).sum()))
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
# the file's mesh: K's model has 4.8 million triangles (a file over GitHub's 100 MB); it is thinned to 2 million by removing vertices,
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
Is=np.load('work/simp.npy'); Iw=np.vstack([Is,I2[len(I):]]); used=np.unique(Iw); remap=np.full(len(P),-1,np.int64); remap[used]=np.arange(len(used))
print('thinned: triangles %d -> %d, vertices %d -> %d | sha256 of the kept vertices\' positions %s'%(len(I),len(Is),nb,len(np.unique(Is)),hashlib.sha256(P[:nb][np.unique(Is)].tobytes()).hexdigest()[:16]))
P=P[used]; Nv=Nv[used]; UV=UV[used]; I2=remap[Iw]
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
ex=dict(np.load('work/wheel_extras.npy',allow_pickle=True).item()); body=np.load('work/body.npy')
node=js['nodes'][0]; node['name']=NAME
waist=(X[:,1]>0.52)&(X[:,1]<0.96); mirror=(X[:,1]>0.75)&(X[:,2]>0.2)&(X[:,2]<0.95)&(np.abs(X[:,0])>0.83)
pk={'body':list(keys[0])}
if VAR=='police': pk['doorsAndRoof']=list(WHITE); pk['roofLamp']=list(LENS)
else: pk['roofCovering']=list(ROOF)
bw=X[X[:,1]<0.86]
node['extras']={'source':'K, Tripo model 16c94c7f-463c-4ae0-a24b-c9d6db41ee0d.glb (sha256 133be535...0915a66), fitted by Claude 2026-12-01','vehicle':'Cadillac Sedan deVille 1980 (D69), United States federal, 6.0 L V8 (L61), THM-400'+(' - police car, after CISCO HEAT\'s sedan' if VAR=='police' else ''),
 'units':'m','up':'+y','forward':'+z','left':'+x','origin':'ground, mid-wheelbase, centerline',
 'overall':{'length':round(float(X[:,2].max()-X[:,2].min()),4),'width':round(float(bw[:,0].max()-bw[:,0].min()),4),'width_with_mirrors':round(float(X[:,0].max()-X[:,0].min()),4),'height':round(float(X[:,1].max()),4),'height_with_light_bar':round(float(P[:,1].max()),4),'wheelbase':3.085,'front_track':1.568,'rear_track':1.542},
 'paint':{**pk,'window':list(GLASS),'matteBlack':list(MATTE),'brakeLamp':list(BRAKE)},**{'wheel_'+k:v for k,v in ex.items()},
 'reflectance':{'roughness':{'paints':0.1,'glass':0.1,'brake_lamp':0.1,'black_parts':0.9}},
 'occlusion':{'note':'occlusion texture, R: the share of its surroundings a point sees, cosine-weighted, 96 directions a side; computed at the vertices'},
 'note':'sized to the 1980 Specifications page of Cadillac\'s 1980 catalogue: 5.614 m long, the roof 1.411 m up, wheelbase 3.085 m, treads 1.568 and 1.542 m; the width, 1.941 m, is from a secondary source; against the length the width is scaled by 0.963 and the height by 0.911 (the model was that much too wide and too tall), and the part between the axles is stretched 2.7 per cent (its wheelbase was short); overhangs in the model\'s own share (1.119 and 1.410 m); tyres P215/75R15, 0.7035 m across and 0.215 m wide, round, standing on the road (the model\'s rear tyres stood 14 mm off it); every window glass, each pane made one smooth surface; two paint keys, the body and the roof\'s covering, both the model\'s own colours (K: the car\'s own two-tone); brake lamps are the red lenses of the two upright rear lamps; badges, lettering, grille, lamps, bumpers, mouldings, mirrors and wheels as supplied; the mesh is thinned from 4.8 to 2.0 million triangles without moving a vertex, written in Morton order'+extra_note}
glbio.save(OUT,js,out); print(OUT,os.path.getsize(OUT),'bytes',hashlib.sha256(open(OUT,'rb').read()).hexdigest())
print('measured on the file: length %.4f height %.4f width %.4f | vertices %d triangles %d'%(P[:,2].max()-P[:,2].min(),P[:,1].max(),P[:,0].max()-P[:,0].min(),len(P),len(I2)))
print('extras overall',node['extras']['overall'])
np.save('work/tex-%s.npy'%VAR,tex)
