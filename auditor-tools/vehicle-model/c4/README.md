# Car model tools (the Chevrolet Corvette of 1984)

The auditor's scripts that took K's generated GLB (`b9a41021-2b8a-4d7d-ac47-2d6cb37fb578.glb`, 145,948,748 bytes,
SHA-256 `8893f623…1037b54e`) to the model on `codex/corvette-c4-1984-glb-source` ,
2026-12-02. A record, not a library, laid out and run as `../supra-a70/`'s.

Model: `corvette-c4-1984.glb`, 76,698,760 bytes, SHA-256
`1b4ace19e2377ba2b308f696f59958de59460dddc2720e389b8750e782996334`, commit `7a8fcbeb`, draft PR #2181.

Order: `prep` → `wheels0` → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b3b_flat` → `b5_build`.
`b4_win` (one smooth surface per window) was tried and left out: it moved the door glass up to 60 mm onto the
windscreen's surface; `work/X4.npy` is a copy of `work/X3b.npy`.

- `fit.py`: page 17 of the 1984 Corvette dealer catalogue; one width scale (0.959) and one height scale (0.895)
  against the length: the arches still clear a true P215/65R15 by 15 mm, so the height needs no second step.
- `b3_wheels.py`: each tyre is taken from its own centre onto the axle (K's rear-left tyre stood 21 mm ahead of the
  rear-right).
- `c2_paint.py`: one paint key; the four round rear lamps' red lenses (inside the chrome rings) are the brake lamps;
  the rear plate's pocket and the garbled lettering above it are painted in the body colour.
- `b3b_flat.py`: the garbled lettering on the tail panel levelled to the panel round it (as the Firebird's).
