# Car model tools (the Jeep Wrangler of 1987)

The auditor's scripts that took K's generated GLB (`f93a2c7b-17a3-4de6-9652-116c26b0a0ce.glb`, 149,548,372 bytes, SHA-256
`d0452e23…0aa51b88`) to the model on `codex/jeep-wrangler-1987-glb-source` (`jeep-wrangler-1987.glb`, 87,085,064 bytes,
`84aff113…0a32d61b`, commit `61262c0`, draft PR #2138), 2026-11-30. They are a record, not a library: paths assume a work
folder with `in/yj-src.glb` (K's GLB), `tools/`, `work/`, `out/` and `simp/`, run from its root as
`python3 tools/<name>.py`, and the car's coordinates are written into them. Read a script before using it on another car.

`tools/view.py`, `rast.py`, `glbio.py`, `setview.py`, `ao.py` and `glbviews.py`, and `simp/`, are byte for byte
`../m850/`'s. Needs are `../m850/`'s. Delete `work/simp.npy` before running `b5_build` again.

## Order

`prep` → `wheels0` → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b4_win` → `b5_build`. There is no shape step
(`b3b_flat`) for this car.

| Script | What it does |
| --- | --- |
| `tools/prep.py` | welds the vertices, rasterises the texture's coordinates to faces, saves the texture |
| `tools/wheels0.py` | each tyre's circle from its tread's lower arc |
| `tools/fit.py` | sizes to AMC's "Technical Specifications 1987 Wrangler": wheelbase 2.373 m, front overhang 0.607 m, 1.676 m across the flares (the body without tyres and mirrors), the top of the bikini top at the open body's 1.744 m (an estimate). The sheet's length and rear overhang run to the spare tyre, which the model does not carry: the rear overhang is the model's own at the width's scale (0.828 m, an estimate) |
| `tools/c1_cls.py` | texel positions and normals; first classes |
| `tools/c2_paint.py` | the paint key (200, 20, 26); the red pieces that do not touch the body sorted by place: the driver's jacket and cap stay as supplied, the two rear lamps' red is the brake lamp; the windscreen's front face glass (the dark within 22 mm of a plane fitted to it); the rest of the dark matte black |
| `tools/b3_wheels.py` | tyres round (P215/75R15, 0.7035 m across, 0.215 m wide; treads 1.473 m). Each tyre's own flat is used: the front tyres stood 12.7 mm off the road |
| `tools/b4_win.py` | the windscreen made one smooth surface |
| `tools/b5_build.py` | writes the GLB: the mesh thinned from 5.0 to 2 million triangles (no vertex moved), Morton order |
| `tools/info.py`, `glbviews.py`, `close.py` | counts of a GLB; six shaded views; close-ups (for looking only) |

## Notes

- K's model was 4.6% short between the axles against its width. The stretch lies between the wheels; the part ahead of
  the front tyres is drawn in by about 4 cm to meet the sheet's front overhang.
- By K's word: the driver stays, and the car has no spare tyre on its tailgate.
- The windscreen's rear face, seen through the cab from behind, is matte black, not glass.
