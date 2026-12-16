# Car model tools (the Chevrolet Corvette of 1970)

The auditor's scripts that took K's generated GLB (`in/c3-src.glb`) to the model on
`codex/corvette-c3-1970-glb-source`, 2026-11-25. A record, not a library: the car's own numbers (sizes, colour
tests, tyres, lamp positions) are written into the scripts. Read a script before using it on another car.

Layout: a work folder with `in/` (the supplied GLB), `tools/` (these), `work/`, `out/`, `painted/`; run
`python3 tools/<name>.py` from the work folder (the scripts were written in `/home/claude/c3`).

Order: `prep` → `wheels0` → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b4_win` → `b5_build` → `b6_finish`.
`look.py` and `b_views.py` only draw views.

- `view.py`, `rast.py`, `glbio.py`, `setview.py` are not repeated here: they are `../car/`'s, byte for byte.
  `ao.py` differs from `../car/`'s and is here.
- `fair.py` (a trial that smoothed the whole body) was not adopted and was not kept.
- The Ford F-150 of 1975, done the same day, reuses these; its own scripts are in `../f150/`.
