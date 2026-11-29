# Car model tools (the Morris 850 of 1960)

The auditor's scripts that took K's generated GLB (`red_classic_car_3d_model (1).glb`, 144,279,608 bytes, SHA-256
`c9145553…8e50f75`) to the model on `codex/morris-850-1960-glb-source` (`morris-850-1960.glb`, 86,706,824 bytes,
`b59d336c…8c75bd10`, commit `26133c7`, draft PR #2126), 2026-11-30. They are a record, not a library: paths assume a work
folder with `in/mini-src.glb` (K's GLB), `tools/`, `work/`, `out/` and `simp/`, run from its root as
`python3 tools/<name>.py`, and the car's coordinates are written into them. Read a script before using it on another car.

`tools/view.py`, `rast.py`, `glbio.py`, `setview.py`, `ao.py` and `glbviews.py`, and `simp/simp.mjs`, are byte for byte
`../e150/`'s (the auditor compared them); `simp/package.json` has `"type": "module"` added. Needs: Python 3, numpy,
scipy, Pillow; `trimesh` and `embreex` for the occlusion; Node and npm's `meshoptimizer` for `simp/`. Delete
`work/simp.npy` before running `b5_build` again.

## Order

`prep` → `wheels0` → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b4_win` → `b5_build`. There is no shape step
(`b3b_flat`) for this car.

| Script | What it does |
| --- | --- |
| `tools/prep.py` | welds the vertices, rasterises the texture's coordinates to faces (`uvraster.npz`), saves the texture |
| `tools/wheels0.py` | each tyre's circle from its tread's lower arc (model units, before sizing) |
| `tools/fit.py` | sizes to BMC's figures: length 3.054 m, width 1.410 m, height 1.346 m, wheelbase 2.036 m, treads 1.213 and 1.165 m |
| `tools/c1_cls.py` | texel positions and normals; first classes (the red is the paint candidate) |
| `tools/c2_paint.py` | the paint key (200, 20, 26); glass; matte black; the garbled wipers taken off the windscreen; the red bleed on the bright parts cleaned; the brake lamps the red lower lenses only; in each door window the rear upright line made glass (K) |
| `tools/b3_wheels.py` | tyres round at their nominal size and treads, standing on the road |
| `tools/b4_win.py` | every window made one smooth surface, each pane by itself (K) |
| `tools/b5_build.py` | writes the GLB: the mesh thinned to 2 million triangles (no vertex moved), Morton order |
| `tools/meas0.py`, `info.py` | first measurements and counts of K's GLB |
| `tools/glbviews.py`, `close.py` | six shaded views of a GLB; close-ups of a working state (for looking only) |

## Notes

- The branch's commit message is the full account of what was done to the model.
- Known and left: the wiper arms merged with the bright strip under the windscreen, and small bumps where the wiper
  posts stood.
