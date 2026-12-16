# Effect pictures survey tools (Stage FX-0)

Research scripts used to list the effect pictures (tyre smoke, dust, spray, flames, sparks, crash smoke) of every
original. They are kept as they were run: their outputs and ROM-derived values stay outside Git, in the project's
files.

- `lua/`: MAME autoboot scripts. `play.lua` inserts a coin, starts a game, holds the accelerator, weaves the steering and
  pulses a button, and dumps sprite RAM, shares and palettes at chosen frames (all set by environment variables, read
  at its top). The others list ports, shares and devices, dump opcodes, and scan RAM for candidate sprite codes.
- `ts/`: picture extractors over this repository's ROM decoders (`tools/road-data`), run with
  `node --import tsx <file>.mts`; they write JSON frame lists.
- `py/`: `render.py` draws a JSON frame list as a sheet at 1x and 4x on grey and road-coloured backgrounds;
  `sheet.py` and `montage.py` make contact sheets; `chsheet.py`, `chjson.py` and `brjson.py` draw the JALECO board's
  sprites from sprite RAM dumps.

Paths under `/tmp` are the scratch places the survey used.
