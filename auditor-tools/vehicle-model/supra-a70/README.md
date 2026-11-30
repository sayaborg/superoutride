# Car model tools (the Toyota Supra Turbo of 1987)

The auditor's scripts that took K's generated GLB (`15687fbe-6101-4cf3-a926-3cdb0481c3c1.glb`, 145,970,588 bytes, SHA-256
`7d4cbb7f…59b24af6d2f`) to the model on `codex/toyota-supra-turbo-1987-glb-source` (`toyota-supra-turbo-1987.glb`,
81,097,620 bytes, `21ba6b6e…eafca000`, commit `ffcf4911`, draft PR #2149), 2026-12-01. They are a record, not a
library: paths assume a work folder with `in/src.glb` (K's GLB), `tools/`, `work/`, `out/` and `simp/`, run from its
root as `python3 tools/<name>.py`, and the car's coordinates are written into them. Read a script before using it on
another car. Delete `work/simp.npy` before running `b5_build` again.

Order: `prep` → `wheels0` → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b4_win` → `b5_build`.

- `fit.py`: the 1987 catalogue's sizes; against the length the width is scaled by 0.964 and the height by 0.954.
- `c2_paint.py`: one paint key; the panes are the near-black of the dark above the waist; of each rear lamp only the
  part outward of the lens's vertical divider is the brake lamp (K), and the high lamp on the wing.
- `b4_win.py`: the windscreen and the hatch glass are fitted by their height, lying too flat for the other axis.
