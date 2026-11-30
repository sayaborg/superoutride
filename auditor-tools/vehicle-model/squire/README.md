# Car model tools (the Ford LTD Country Squire of 1979)

The auditor's scripts that took K's generated GLB (`vintage_ford_car_3d_model.glb`, 147,607,252 bytes, SHA-256
`c065f059…e10158af`) to the model on `codex/ford-ltd-country-squire-1979-glb-source`
(`ford-ltd-country-squire-1979.glb`, 88,784,672 bytes, `71c8ce50…13025d0`, commit `68e110c`, draft PR #2145),
2026-11-30. They are a record, not a library: paths assume a work folder with `in/sq-src.glb` (K's GLB), `tools/`,
`work/`, `out/` and `simp/`, run from its root as `python3 tools/<name>.py`, and the car's coordinates are written into
them. Read a script before using it on another car.

`tools/view.py`, `rast.py`, `glbio.py`, `setview.py`, `ao.py` and `glbviews.py`, and `simp/`, are byte for byte
`../m850/`'s. Needs are `../m850/`'s. Delete `work/simp.npy` before running `b5_build` again.

## Order

`prep` → `wheels0` → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b4_win` → `b5_build`. There is no shape step
(`b3b_flat`) for this car.

| Script | What it does |
| --- | --- |
| `tools/prep.py` | welds the vertices, rasterises the texture's coordinates to faces, saves the texture |
| `tools/wheels0.py` | each tyre's circle from its tread's lower arc |
| `tools/fit.py` | sizes to Ford's 1979 LTD catalogue: 5.453 m long, 2.014 m across the body, the roof's panel 1.443 m up (the rack stands above it), wheelbase 2.906 m. Against the length the height alone is scaled by 0.912: K's model stood 9.6% too tall |
| `tools/c1_cls.py` | texel positions and normals; first classes: the body's yellow, the wood's brown, dark, amber |
| `tools/c2_paint.py` | two paint keys, the body (236, 208, 122) and the wood (92, 48, 26); the panes glass (the dark split at 4 mm, the eight largest pieces); the window surrounds in bands by distance from the glass (K); the luggage rack silver (K); the trim round the wood body colour; the wood's dark grain lines wood; the rear lamps' red the brake lamp |
| `tools/b3_wheels.py` | tyres round (GR78-14 taken as 0.685 m across and 0.215 m wide), moved in to the catalogue's treads, 1.580 and 1.575 m (the model had them 7 to 8 cm further out a side) |
| `tools/b4_win.py` | each of the eight panes made one smooth surface |
| `tools/b5_build.py` | writes the GLB with both keys: the mesh thinned from 4.8 to 2 million triangles (no vertex moved), Morton order |
| `tools/info.py`, `glbviews.py`, `close.py` | counts of a GLB; six shaded views; close-ups (for looking only) |

## Notes

- The body's key is the model's own chamois, not the red key of the cars before it: the recipe's first livery is the
  model's own paints.
- The window surrounds: round a side pane a silver moulding to 17 mm from the glass, matte black to 34 mm, a silver
  moulding to 52 mm, as the model has them; round the rear window, whose black is wider above and below, the outer
  moulding is the last 16 mm before the body colour. The outer moulding over the rear window is ragged, as the model's
  edge is. The windscreen's frame is as supplied.
- The commit on the model's branch gives K's GLB as 146,091,216 bytes: that is wrong, the figure above is right.
