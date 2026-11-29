"""First look at the source GLB: bounding box and 6 orthographic views (ray cast, texture colour)."""
import sys
import numpy as np
import trimesh
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
scene = trimesh.load(src, process=False)
meshes = scene.dump() if isinstance(scene, trimesh.Scene) else [scene]
print("meshes", len(meshes))
V, F, UV, off = [], [], [], 0
tex = None
for m in meshes:
    V.append(m.vertices); F.append(m.faces + off); off += len(m.vertices)
    uv = getattr(m.visual, "uv", None)
    UV.append(uv if uv is not None else np.zeros((len(m.vertices), 2)))
    mat = getattr(m.visual, "material", None)
    img = getattr(mat, "baseColorTexture", None) if mat is not None else None
    if img is not None and tex is None:
        tex = np.asarray(img.convert("RGB"))
V = np.vstack(V); F = np.vstack(F); UV = np.vstack(UV)
print("verts", len(V), "faces", len(F), "tex", None if tex is None else tex.shape)
lo, hi = V.min(0), V.max(0)
print("min", lo.round(4), "max", hi.round(4), "size", (hi - lo).round(4))
np.savez(out + "/mesh0.npz", V=V, F=F, UV=UV)
mesh = trimesh.Trimesh(V, F, process=False)
from trimesh.ray.ray_pyembree import RayMeshIntersector
rmi = RayMeshIntersector(mesh)
c = (lo + hi) / 2; R = np.linalg.norm(hi - lo)

def view(name, d, up, W=1100):
    d = np.array(d, float); up = np.array(up, float)
    r = np.cross(up, d); r /= np.linalg.norm(r); u = np.cross(d, r)
    pr = V @ r; pu = V @ u
    x0, x1, y0, y1 = pr.min(), pr.max(), pu.min(), pu.max()
    s = (x1 - x0) / W; H = int(np.ceil((y1 - y0) / s))
    xs = x0 + (np.arange(W) + .5) * s; ys = y1 - (np.arange(H) + .5) * s
    X, Y = np.meshgrid(xs, ys)
    o = X[..., None] * r + Y[..., None] * u + (c @ d - R) * d
    o = o.reshape(-1, 3)
    tri = rmi.intersects_first(o, np.tile(d, (len(o), 1)))
    img = np.full((H * W, 3), 255, np.uint8)
    hit = tri >= 0
    f = F[tri[hit]]
    # crude: colour of triangle centroid uv, shaded by normal
    uvc = UV[f].mean(1)
    if tex is not None:
        th, tw = tex.shape[:2]
        px = np.clip((uvc[:, 0] % 1) * tw, 0, tw - 1).astype(int)
        py = np.clip((1 - uvc[:, 1] % 1) * th, 0, th - 1).astype(int)
        col = tex[py, px].astype(float)
    else:
        col = np.full((hit.sum(), 3), 180.)
    n = mesh.face_normals[tri[hit]]
    sh = 0.55 + 0.45 * np.abs(n @ d)
    img[hit] = np.clip(col * sh[:, None], 0, 255).astype(np.uint8)
    Image.fromarray(img.reshape(H, W, 3)).save(f"{out}/look_{name}.png")

# guess: glTF y up
view("side_px", [-1, 0, 0], [0, 1, 0])
view("side_nx", [1, 0, 0], [0, 1, 0])
view("front_pz", [0, 0, -1], [0, 1, 0], 700)
view("back_nz", [0, 0, 1], [0, 1, 0], 700)
view("top", [0, -1, 0], [0, 0, 1], 700)
view("bottom", [0, 1, 0], [0, 0, 1], 700)
