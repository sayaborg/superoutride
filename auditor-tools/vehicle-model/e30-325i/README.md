# Car model tools (the BMW 325i Convertible of 1987)

The auditor's scripts that took K's generated GLB (`white_bmw_car_3d_model.glb`) to
`bmw-325i-convertible-1987.glb` (SHA-256 `95834f1d…ca8308`) on `codex/bmw-325i-convertible-1987-glb-source`,
2026-11-27. Only what changed from the Nova's is here: `prep.py`, `close.py` and `simp/simp.mjs` are
`../nova/`'s, `ao.py` is `../c3/tools/`'s, and `view.py`, `rast.py`, `glbio.py`, `setview.py` are `../car/`'s.

Order: `prep` → `fit` → `fit2_side` → `c1_cls` → `c2_paint` → `b3_wheels` → `b4_win` → `b5_build civil`.
`fit2_side` works on top of `fit`'s result, so a rerun always starts from `fit`.

- `fit.py`: wheelbase 2.5705 m, length 4.4907 m, the overhangs in the model's own share, the white body
  1.6459 m wide, the height from the tyre's radius of 0.3046 m.
- `fit2_side.py` (new): K asked for the rear wings in the shape of the front ones. From the door to the tail, the
  half width at each height is set to the front wing's (at z = 0.30 m).
- `c2_paint.py`: the paint key is (200,28,26). The driver's clothes take the key (K). The round badge and the
  325i lettering stay (K).
- `b4_win.py`: a part that does not fit one surface (under 60 % of its points fit) is not flattened.
