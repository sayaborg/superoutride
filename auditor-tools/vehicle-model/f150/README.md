# Car model tools (the Ford F-150 of 1975)

The auditor's scripts that took K's generated GLB to the model on `codex/ford-f-150-1975-glb-source`, 2026-11-25
(written in `/home/claude/f150`). Only what differs from the Corvette's is here: lay the work folder out as
`../c3/README.md` says, take the other scripts from `../c3/tools/`, and put these over them.

- `fit.py`: the F-150's sizes.
- `f0_bumper.py`: the bumper, before the paint step.
- `f2_paint.py`: the colour step. The whole inside of the box is paint (K); the tailgate letters lose their colour
  only, the relief stays (K).
- `f5_smooth.py`: the tailgate's outer face and both bumpers made smooth along the car's width (K, 2026-11-25).
- `zebra.py`, `texcmp.py`: views for checking the surfaces and the texture.
