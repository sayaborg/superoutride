# Car model tools (the BMW M3 of 1987)

The auditor's scripts that took K's generated GLB (`red_bmw_car_3d_model.glb`, 149,962,244 bytes,
SHA-256 `0704aea2…9644b3da7a`) to the model on `codex/bmw-m3-1987-glb-source`, 2026-12-03. A record, not a library,
laid out and run as `../c4/`'s.

Model: `bmw-m3-1987.glb`, 83,812,712 bytes, SHA-256
`66936e3933524234bf69b2fb364f412da6d7752ecf7488250d28ab88eee311bb`, commit `32d3864f`, draft PR #2190.

Order: `prep` → `comp` → `wheels0` → `fit` → `fender` → `b3_wheels` → `c1_cls` → `c2_paint` → `bodyv` → `b4_win` →
`b5_build`.

- `fit.py`: BMW Group's press data sheet and auto motor und sport's data; one width scale (1.0017) and one height scale
  (0.9969) against the length; between the axles stretched by 1.067.
- `fender.py`: the front wings moved outward up to 46.7 mm a side, so that the wings front and rear are the car's widest
  (K, 2026-12-03).
- `b3_wheels.py`: each wheel made true about its hub (205/55R15), upright (K: no camber), its contact centre on its
  tread.
- `c2_paint.py`: one paint key; every dark texel inside a window's outline and on its surface is its glass (the Aston
  Martin's rule, K 2026-12-03); the tail lamps' red lenses are the brake lamps; every badge kept (K, 2026-12-03).
- `b4_win.py`: every window levelled as the Aston Martin's (a cubic spline with knots 10 cm apart, the glass within
  1 cm of its frame kept still); it moved the glass up to 0.44 mm. (A single polynomial would have moved the windscreen
  26 mm.)
- `comp.py`, `bodyv.py`: written afterwards to make again what the run made by hand (`work/comp.npy`, `work/bodyv.npy`);
  their output was checked identical.
- Looking only: `views.py`, `glbviews.py`, `gridview.py`, `close.py`, `cmp.py`, `w0.py`, `m0.py`, `info.py`,
  `setview.py`.
