# Car model tools (the Ford Cargo CF6000 box truck of 1986)

The auditor's scripts that took K's generated GLB (`red_truck_3d_model (1).glb`, 144,111,972 bytes, SHA-256
`9a6ba4a1…67b99e60c`) to the model on `codex/ford-cargo-cf-6000-1986-glb-source` (`ford-cargo-cf-6000-1986.glb`,
84,368,776 bytes, `dbd51a68…a3b3eb65`), 2026-11-30. They are a record, not a library: paths assume a work folder with
`in/cargo-src.glb` (K's GLB), `in/logo.png` (the SUPER OUTRIDE logo K supplied), `tools/`, `work/`, `out/` and `simp/`,
run from its root as `python3 -I tools/<name>.py`, and the truck's coordinates are written into them. Read a script
before using it on another car.

`tools/view.py`, `rast.py`, `glbio.py`, `setview.py`, `ao.py` and `simp/` are byte for byte `../e150/`'s. Needs:
Python 3, numpy, scipy, Pillow; `trimesh` and `embreex` for the occlusion; Node and npm's `meshoptimizer` for `simp/`.

## Order

`prep` → `wheels0` → `fit` → `b3_wheels` → `b3b_shape` → `c1_logo` → `c2_paint` → `b4_win` → `b5_build`.
Pictures: `python3 -I tools/b_views.py work/tex1.npy work/X4.npy <name> work/dropfaces.npy`.

| Script | What it does |
| --- | --- |
| `tools/prep.py` | welds the vertices, rasterises the texture's coordinates to faces, saves the texture |
| `tools/wheels0.py` | each tyre's circle from its tread's lower arc; dual rear tyres |
| `tools/fit.py` | sizes the truck: the chassis with the cab by the tyres (10R22.5, 1.019 m, an estimate) and Ford's 1986 Cargo catalogue (wheelbase 153 in, bumper to front axle 52.7 in, front tread 80.4 in); the van body by another map to 16 ft x 96 in (5.020 x 2.438 x 2.169 m on a 1.201 m lower edge; the length is an estimate), its ends at the chassis scale and its middle shortened; the two maps meet under the body's floor |
| `tools/b3_wheels.py` | tyres round, standing on the road (radius 0.5095 m); tracks and widths as the model has them |
| `tools/b3b_shape.py` | K: the body made a straight box (its sides stood askew: 2.345 m wide at the front, 2.507 m at the rear), its sides flat panels, the steps under the side doors left out, the white box on the cab roof levelled |
| `tools/c1_logo.py` | the logo as a map of the four paint keys |
| `tools/c2_paint.py` | four keys (red cab and rear bumper bar, white body, yellow lamps and markers, blue in the logo); the logo on both sides, readable on both; glass; matte black; brake lamps (the two lamps under the body's rear end) |
| `tools/b4_win.py` | each pane of glass on one smooth surface |
| `tools/b5_build.py` | writes the GLB: roughness, occlusion, the mesh thinned from 4.8 to 2.0 million triangles (no vertex moved), Morton order |
| `tools/b_views.py`, `tools/close.py` | six shaded views; close-ups |

## Notes

- The truck was first built with a 20 ft body on a 189 in wheelbase, then 18 ft, and came out past the 4 m bound on a
  vehicle's reach (half the diagonal of its length and width). Work out the reach before building a long vehicle.
- `b3b_shape.py` reads `work/N0.npy`, vertex normals, which was made by a line that was not kept: add each face's
  normal to its vertices on `work/X3.npy` and normalise.
- `b5_build.py` keeps `work/simp.npy` if it exists. Delete it after changing the shape or the dropped triangles.
- No record of a real CF6000 with a 16 ft body was found; the definitions and what is estimated are in the project
  document `claude/stage-cf-ford-cargo-cf6000-1986-and-f700-repaint-instruction-2026-11-30.md`.
