"""BMW M3 1987: the welded mesh's connected pieces (by shared vertices). Writes work/comp.npy: a piece's label for each vertex.
K's model: the body and its four wheels, each a piece of its own."""
import numpy as np, scipy.sparse as sp
from scipy.sparse.csgraph import connected_components
w=np.load('work/weld.npz'); J=w['J']; n=len(w['X'])
E=np.concatenate([J[:,[0,1]],J[:,[1,2]],J[:,[2,0]]])
nc,lab=connected_components(sp.coo_matrix((np.ones(len(E)),(E[:,0],E[:,1])),shape=(n,n)),directed=False)
print('pieces',nc,'sizes',np.sort(np.bincount(lab))[::-1][:6])
np.save('work/comp.npy',lab)
