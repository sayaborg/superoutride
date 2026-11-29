# Car model tools (the Mercedes-Benz 240D of 1977)

The auditor's scripts that took K's generated GLB (`e47f7881-a1a5-4182-8b2a-7713f97c7719.glb`, 145,921,424 bytes, SHA-256
`45cf6bcc…fcbff529`) to the model on `codex/mercedes-benz-240d-1977-glb-source` (`mercedes-benz-240d-1977.glb`,
89,621,228 bytes, `832aa76f…72bf1799`, commit `b2c16bc`, draft PR #2135), 2026-11-30. They are a record, not a library:
paths assume a work folder with `in/w123-src.glb` (K's GLB), `tools/`, `work/`, `out/` and `simp/`, run from its root as
`python3 tools/<name>.py`, and the car's coordinates are written into them. Read a script before using it on another car.

`tools/view.py`, `rast.py`, `glbio.py`, `setview.py`, `ao.py` and `glbviews.py`, and `simp/`, are byte for byte
`../m850/`'s. Needs are `../m850/`'s. Delete `work/simp.npy` before running `b5_build` again.

## Order

`prep` → `meas0` → `wheels0` → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b4_win` → `b5_build`. There is no shape
step (`b3b_flat`) for this car.

| Script | What it does |
| --- | --- |
| `tools/prep.py` | welds the vertices, rasterises the texture's coordinates to faces, saves the texture |
| `tools/meas0.py` | first measurements in model units: the contact patches' centres `wheels0` starts from |
| `tools/wheels0.py` | each tyre's circle from its tread's lower arc |
| `tools/fit.py` | sizes the model: length 4.849 m (the United States car's, secondary sources), the painted body 1.786 m wide, the roof 1.438 m up, wheelbase 2.795 m (Mercedes-Benz Classic's archive page). Against the length the width is scaled by 1.011 and the height by 0.969 |
| `tools/c1_cls.py` | texel positions and normals; first classes |
| `tools/c2_paint.py` | the paint key (200, 20, 26); glass; matte black; the moulding along each side made body colour (K): its line is read from the left side's bright texels as a parabola, and what is not paint within 30 mm of it becomes paint; in each rear lamp the rear-facing red inward of 0.69 m is the brake lamp; the mottled strip under each lens matte black |
| `tools/b3_wheels.py` | tyres round (175 SR 14 taken as 0.643 m across, 0.175 m wide; treads 1.488 and 1.446 m). Each tyre's own flat is used (the front tyres stood 3.7 mm off the road), and the first circles are used as they are (fitted again over the lower half, the rear tyres came out 3 mm too big, the arch's dark lining close above them) |
| `tools/b4_win.py` | every window made one smooth surface, each pane by itself |
| `tools/b5_build.py` | writes the GLB: the mesh thinned from 4.8 to 2 million triangles (no vertex moved), Morton order |
| `tools/info.py`, `glbviews.py`, `views.py`, `close.py` | counts of a GLB; six shaded views of a GLB or of a working state; close-ups (for looking only) |

## Notes

- Kept as supplied by K's word: the stars and the garbled letters on the boot lid. The star on the bonnet is pinkish in
  the model and stays so under every livery.
- The rear lamps' outer ends differ left and right in the model (amber on the left, redder on the right) and were left.
