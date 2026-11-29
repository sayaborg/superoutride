# Car model tools (the Ford F-700 box truck of 1980)

The auditor's scripts that took K's generated GLB (`red_truck_3d_model.glb`, 64,321,168 bytes) to the model on
`codex/ford-f-700-1980-glb-source` (`ford-f-700-1980.glb`): first on 2026-11-25 (`89b21b24…5e797e`), then repainted on
2026-11-30 (86,390,400 bytes, `dc9f91c7…4732bd8b`) without moving a vertex. They are a record, not a library: paths
assume a work folder with `in/f700-src.glb` (K's GLB), `in/logo-sayaborg.png` (the logo K supplied, 1774 x 887,
SHA-256 `68079a46…495ccdf`), `tools/`, `work/` and `out/`, run from its root as `python3 -I tools/<name>.py`, and the
truck's coordinates are written into them. Read a script before using it on another car.

`tools/view.py`, `rast.py`, `glbio.py`, `setview.py` and `ao.py` are byte for byte `../e150/`'s. The mesh is not
thinned (1.9 million triangles as supplied).

## Order

2026-11-25: `look0` → `prep` → `wheels0` → `fit` → `b3_wheels` → `c0_texpos` → `c2_paint_v1` → `b4_win` → `b5_build`.
2026-11-30 (the repaint): `c1_logo` → `c2_paint` → `b4_win` (its result did not change) → `b5_build`.

| Script | What it does |
| --- | --- |
| `tools/look0.py` | six views of the supplied model; writes `work/mesh0.npz` |
| `tools/prep.py` | welds the vertices, rasterises the texture's coordinates to faces, saves the texture |
| `tools/wheels0.py`, `tools/wheels0b.py` | each tyre's circle; two versions, and which one wrote the kept `work/wheels0.npy` was not recorded |
| `tools/fit.py` | sizes the truck: chassis and cab by the tyres (9.00-20, 1.019 m, an estimate), BBC 102 in and 69 in from the front axle to the back of cab; the van body by another map to Morgan's GVSD79 14 ft x 96 in (4.410 x 2.438 x 2.169 m on a 1.201 m lower edge) |
| `tools/b3_wheels.py` | tyres round, standing on the road |
| `tools/c0_texpos.py` | texel positions and normals |
| `tools/c2_paint_v1.py` | the paint of 2026-11-25: bands and script on the side panels, the right side the master and the left its mirror image |
| `tools/c1_logo.py` | the SAYA BORG logo as a map of its letters |
| `tools/c2_paint.py` | the paint of 2026-11-30: the side panels white with the logo (2.80 x 1.426 m) in the blue key, readable on both sides; the blue key the logo's blue (1,140,229); the rear sill white; the grille matte black all over (K) |
| `tools/b4_win.py` | each pane of glass on one smooth surface |
| `tools/b5_build.py` | writes the GLB (as of 2026-11-30): roughness, occlusion, a flat panel closing the body's front wall |
| `tools/b_views.py` | six shaded views; it does not leave out the triangles that joined cab and body, so red streaks show behind the cab that the GLB does not have |

## Notes

- The body was already a straight box (2.4382 m wide at the rear, 2.4373 m at the front; the side skins within
  7 to 11 mm of a plane), so nothing like the Cargo's `b3b_shape.py` was run.
- `b5_build.py` writes `out/ford-f-700-1980.glb` over the earlier file.
