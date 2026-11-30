# Car model tools (the Cadillac Sedan deVille of 1980 and its police car)

The auditor's scripts that took K's generated GLB (`16c94c7f-463c-4ae0-a24b-c9d6db41ee0d.glb`, 147,209,548 bytes,
SHA-256 `133be535…d10915a66`) to the models on `codex/cadillac-sedan-deville-1980-glb-source` (`65649bf6…de1413783`,
commit `3b8d75eb`, draft PR #2152) and `codex/cadillac-sedan-deville-police-1980-glb-source` (`6a7626ef…388b28fd8e`,
commit `0a2c41db`, draft PR #2153), 2026-12-01. A record, not a library, laid out and run as `../supra-a70/`'s.

Order: `prep` → `wheels0` → `fit` → `c1_cls` → `c2_paint` → `b3_wheels` → `b4_win` → `b5_build civil` → `b5_build police`.

- `wheels0.py` does not fit the rear tyres (they stand 14 mm off the ground under the wings): their circles were
  fitted by hand to the lowest points of the tread and written into `work/wheels0.npy`.
- `c2_paint.py`: two paint keys, the body and the roof's covering, both the model's own colours (K); the wings' paint
  over the tyres' tops stays paint (K); the rear doors' small pane behind the divider is glass (K).
- `b5_build.py police`: as CISCO HEAT's sedan (K): doors, roof and pillars white, an eight-pointed star in the body's
  key on each front door, JALECO on each rear wing, a light bar on the middle of the roof.
- `cisco_sprites.py`: the functions that drew CISCO HEAT's own sedan from the sprite ROMs for looking at (the frames'
  table at M 0x8B28, the descriptors from 0x40000, the palettes from M 0x1AB3C). No ROM data is here.
