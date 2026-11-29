# Car model tools (the Suzuki SJ 410 Pick-up of 1983)

The auditor's scripts that took K's generated GLB (`red_suzuki_jeep_3d_model.glb`, 150,357,988 bytes, SHA-256
`af08152d…d88f99e8`) to the model on `codex/suzuki-sj-410-pick-up-1983-glb-source` (`suzuki-sj-410-pick-up-1983.glb`,
87,790,812 bytes, `4c5fc577…aebe14447`, commit `48c1179`, draft PR #2131), 2026-11-30. They are a record, not a library:
paths assume a work folder with `in/sj-src.glb` (K's GLB), `tools/`, `work/`, `out/` and `simp/`, run from its root as
`python3 tools/<name>.py`, and the car's coordinates are written into them. Read a script before using it on another car.

`tools/view.py`, `rast.py`, `glbio.py`, `setview.py`, `ao.py` and `glbviews.py`, and `simp/`, are byte for byte
`../m850/`'s. Needs are `../m850/`'s. Delete `work/simp.npy` before running `b5_build` again.

## Order

`prep` → `wheels0` → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b3b_flat` → `b4_win` → `b5_build`.

| Script | What it does |
| --- | --- |
| `tools/prep.py` | welds the vertices, rasterises the texture's coordinates to faces, saves the texture |
| `tools/wheels0.py` | each tyre's circle from its tread's lower arc (see the note) |
| `tools/fit.py` | sizes to Suzuki's German catalogue of 9/1983 (read as transcribed): length 3.890 m, the painted body 1.460 m wide, the cab's roof 1.690 m up (the height alone scaled by 0.953: K's model stood 83 mm too tall), wheelbase 2.375 m. The body is the red vertices: a band by height took the rear tyres' sidewalls for it |
| `tools/c1_cls.py` | texel positions and normals; first classes |
| `tools/c2_paint.py` | the paint key (200, 20, 26); glass; matte black; the roof's front bump painted (K); in each rear lamp the red is the brake lamp and the garbled middle one grey (K); the inside of the bed all body colour (K) |
| `tools/b3_wheels.py` | tyres round (195 SR 15 taken as 0.701 m across, 0.195 m wide; treads 1.210 and 1.220 m) |
| `tools/b3b_flat.py` | levels the small bump at the roof's front centre and the ridge behind it (K) |
| `tools/b4_win.py` | every window made one smooth surface, each pane by itself (K) |
| `tools/b5_build.py` | writes the GLB: the mesh thinned from 5.0 to 2 million triangles (no vertex moved), Morton order |
| `tools/info.py`, `glbviews.py`, `close.py` | counts of a GLB; six shaded views; close-ups (for looking only) |

## Notes

- `tools/wheels0.py` was not a file on the day: the same lines were run in place and `work/wheels0.npy` kept. The file
  here was written afterwards from the recorded values and run once more; its circles agree with the kept ones to
  0.000003 in model units (about 0.01 mm on the car).
- Known and left: a trace of the roof's bump at the windscreen's top edge (about 10 cm by 1.5 cm), and a sliver of red
  just inside each rear lamp's frame that is paint, not brake lamp.
