import sys; sys.path.insert(0,'tools')
import view, numpy as np
js,binb,P,UV,I,img=view.mesh(sys.argv[1])
print('meshes',len(js['meshes']),'prims',[len(m['primitives']) for m in js['meshes']],'nodes',js.get('nodes'))
print('verts',len(P),'tris',len(I),'images',[(i.get('name'),i.get('mimeType')) for i in js['images']],img(0).size)
print('materials',js['materials'])
print('min',P.min(0),'max',P.max(0),'size',P.max(0)-P.min(0))
