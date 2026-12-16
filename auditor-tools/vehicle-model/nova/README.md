# Car model tools (the Chevrolet Nova of 1975 and its police car)

The auditor's scripts that took K's generated GLB (`in/nova-src.glb`) to the models on
`codex/chevrolet-nova-1975-glb-source` and `codex/chevrolet-nova-police-1975-glb-source`, 2026-11-26. A record, not
a library; they follow `../c3/`'s (written in `/home/claude/nova`).

Layout: a work folder with `in/`, `tools/`, `work/`, `out/` and `simp/` (`npm i meshoptimizer`, and `simp.mjs`);
run `python3 -I tools/<name>.py` from the work folder.

Order: `prep` → `wheels0` (once) → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b3b_flat` → `b4_win` →
`b4b_rear` → `b5_build.py civil` → `b5_build.py police`. `glbviews.py` and `close.py` only draw views.

- `view.py`, `rast.py`, `glbio.py`, `setview.py` are `../car/`'s and `ao.py` is `../c3/tools/`'s; none is repeated
  here.
- `b5_build.py` thins the triangles to 2 million on its first run only and leaves them in `work/simp.npy`. In this
  run `work/simp.npy` was then put in Morton order of the triangles' centres (2 mm cells, bits woven x, y, z).
  Both cars take the same `work/simp.npy`.
- Found: the black dots in the baked pictures came from the recipe's `spacing` (0.008) and went at 0.004. Black
  as a key colour cannot be told from the matte black.
