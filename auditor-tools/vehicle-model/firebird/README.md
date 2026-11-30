# Car model tools (the Pontiac Firebird Trans Am of 1979)

The auditor's scripts that took K's generated GLB (`green_muscle_car_3d_model.glb`, 149,553,824 bytes, SHA-256
`fc778a2b…1dac23d2`) to the model on `codex/pontiac-firebird-trans-am-1979-glb-source`
(`pontiac-firebird-trans-am-1979.glb`, 88,432,732 bytes, `d905ad5c…4194aa646`, commit `61872b3`, draft PR #2148),
2026-12-01. They are a record, not a library: paths assume a work folder with `in/fb-src.glb` (K's GLB) and
`in/bird.jpg` (K's picture of the hood bird, kept here as `bird.jpg`), `tools/`, `work/`, `out/` and `simp/`, run from
its root as `python3 tools/<name>.py`, and the car's coordinates are written into them. Read a script before using it
on another car.

`tools/view.py`, `rast.py`, `glbio.py`, `setview.py`, `ao.py`, `glbviews.py`, `info.py` and `close.py`, and `simp/`,
are `../squire/`'s. Needs are `../m850/`'s. Delete `work/simp.npy` before running `b5_build` again.

## Order

`prep` → `wheels0` → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b3b_flat` → `b5_build`. There is no pane step
(`b4_win`): tried, it left the upper edges of the windscreen and the rear window ragged, so the panes are as supplied.

| Script | What it does |
| --- | --- |
| `tools/prep.py` | welds the vertices, rasterises the texture's coordinates to faces, saves the texture |
| `tools/wheels0.py` | each tyre's circle from its tread's lower arc |
| `tools/fit.py` | sizes to Pontiac's 1979 Buyer's Guide: 5.032 m long, 1.854 m wide, wheelbase 2.748 m. The height in two parts: the tyres' own scale up to the top of the arches, one scale above that puts the roof at 1.252 m |
| `tools/c1_cls.py` | texel positions and normals; first classes: the body's green, dark, red, amber, gold |
| `tools/c2_paint.py` | two paint keys, the body (200, 20, 26) and gold (214, 164, 44): the hood bird from K's picture (the figure filled) and TRANS AM on the tail panel; glass; the roof's block and the garbled letters painted over; the red strip the brake lamp |
| `tools/b3_wheels.py` | tyres round, 225/70R15, at the guide's treads |
| `tools/b3b_flat.py` | levels the roof's sunk rectangle and the raised letters on the tail panel, the front wings and the doors |
| `tools/b5_build.py` | writes the GLB with both keys: the mesh thinned from 4.9 to 2 million triangles (no vertex moved), Morton order |
| `tools/views.py`, `topmap.py`, `glbviews.py`, `close.py`, `info.py` | six shaded views of a working state; a gridded plan or elevation of texels (to read coordinates); views of a GLB; close-ups; counts (for looking only) |

## Notes

- Why two parts in the height: sized by the roof alone (scale 4.275 against the length's 5.032) the wheel arches came
  out 0.63 m up, under the top of a true 225/70R15 (0.696 m). With the tyres' scale (4.856) below and 3.631 above, the
  arches stand 0.72 m up; the foot of the side windows comes out 0.91 m up, about 5 cm above a reading of the guide's
  side drawing.
- The bird was first drawn as the picture has it, gold lines round a dark filling (the filling body colour). In the
  game's pictures the 9 mm lines broke into dashes, so the whole figure is gold.
- The key is red, not the default livery's black: black cannot be told from the glass (10, 10, 12) and the matte
  black (22, 22, 24). The recipe's first livery is Mayan Red; the listing's default palette is Starlight Black.
