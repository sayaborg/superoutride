# Car model tools (the Nissan 300ZX Turbo of 1984 and its police car)

The auditor's scripts that took K's generated GLB (`sports_car_3d_model__1_.glb`, 147,469,824 bytes, SHA-256
`9daa2b1c…2419b682`, supplied grey) to the models on `codex/nissan-300zx-turbo-1984-glb-source`
(`30ed4919…0f640223`, commit `309f106b`, draft PR #2150) and `codex/nissan-300zx-turbo-police-1984-glb-source`
(`6d64b65f…30f81dc3`, commit `68201cfc`, draft PR #2151), 2026-12-01. A record, not a library, laid out and run as
`../supra-a70/`'s.

Order: `prep` → `wheels0` → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b4_win` → `b5_build civil` → `b5_build police`.

- `c1_cls.py`: the body is a grey with its shading drawn in, so the paint candidates are the unsaturated mid greys.
- `c2_paint.py`: two keys (the body, the red lens joining the rear lamps); the sills' letters and the lens's letters
  gone (K); the headlamps' glass and the tail pipes, greys too, kept as supplied.
- `b5_build.py police`: as CISCO HEAT's sedan (K): the doors white, an eight-pointed star in the body's key on each,
  JALECO on each rear wing, a light bar on the middle of the roof. The star and the lettering are the auditor's
  drawing after the game's pictures.
- The note inside both GLBs gives the width's scale as 0.954; it is 0.949.
