# Car model tools (the Aston Martin V8 Vantage of 1987)

The auditor's scripts that took K's generated GLB (`6204bb5a-9ca8-429c-91fd-539cfb90be8f_1.glb`, 149,251,320 bytes,
SHA-256 `11215cf0…b79e3f1e`) to the model on `codex/aston-martin-v8-vantage-1987-glb-source`, 2026-12-03. A record,
not a library, laid out and run as `../c4/`'s.

Model: `aston-martin-v8-vantage-1987.glb`, 86,064,216 bytes, SHA-256
`2a178a477c65ef9162a907f613f7a5e910cb3e3c2349d6a6f42479a4707094dc`, commit `1da634b5`, draft PR #2191.

Order: `prep` → `comp` → `wheels0` → `fit` → `b3_wheels` → `c1_cls` → `c2_paint` → `b3b_flat` → `b4_win` → `b5_build`.

- `fit.py`: the length, the height and the wheelbase from Aston Martin Lagonda's 1980 brochure, the width over the
  arches, the treads and the tyres from astonmartins.com's record of the X-Pack; one width scale (0.9614) and one height
  scale (0.9505) against the length; between the axles shortened by 0.9785.
- `b3_wheels.py`: K's wheels toe and lean (the front ones 2.4 and 6.5 degrees out, the rear ones 1.1 and 1.4 degrees
  in; 1.2 to 2.4 degrees of negative camber): each turned upright and straight about its hub, made true (255/50R16), the
  plane between its sidewalls on its tread. The front wheels are joined to the arches' lining, which follows them where
  it hugs them (the Corvette's blend); the rear ones are pieces of their own.
- `c2_paint.py`: one paint key; every dark texel inside a window's outline and on its surface is its glass (K's texture
  draws the cabin through the windows in darker greys), the chrome mouldings round them kept (K, 2026-12-03); the tail
  lamps' red lenses outboard of the amber are the brake lamps; the boot's VANTAGE script takes the body's colour and the
  lettering on the front wings' strakes their silver (K, 2026-12-03).
- `b3b_flat.py`: the script's plate and the strakes' lettering plates levelled.
- `b4_win.py`: every window levelled (K, 2026-12-03): a least-squares cubic spline with knots 10 cm apart in the
  window's own plane; the glass within 1 cm of its frame kept still. It moved the windscreen up to 0.5 mm and the rear
  window up to 3.9 mm. (A single polynomial, as on the earlier cars, would have moved the windscreen up to 24 mm.)
- `comp.py`: written afterwards to make again what the run made by hand (`work/comp.npy`); its output was checked
  identical.
- Looking only: `views.py`, `glbviews.py`, `gridview.py`, `close.py`, `info.py`, `setview.py`.
