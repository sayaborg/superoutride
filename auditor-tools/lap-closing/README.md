# Lap closing: the auditor's trial tools (Stage LC, 2026-12-04)

The scripts the auditor used to examine the rule of a lap on its model
([Original road data](../../docs/original-road-data.md#a-lap-on-its-model)) and to try the rule K took on 2026-12-04:
the sum of a lap's change from its curve table and its distance from its model in units of 60 m, the distance taken
along the whole lap with the lap laid where it is least, and the road kept off itself by the lap alone. They are a
trial, not the implementation: Python with numerical derivatives, on main `de7153cf`. This branch is not for main.

Nothing here holds ROM data. `kept.json`, `dense.json` and every other file the scripts write hold values read from
the ROMs: they stay in the work directory and enter neither git nor a PR.

## Running

From a work directory outside the repository, with the three ROM zips in the repository's
`reference-media/<original>/rom/`, Node 24, and Python 3 with numpy, scipy and matplotlib. `T` is this directory and
`REPO` the repository's root. Copy the scripts into the work directory first: they read and write beside themselves.

```
python3 make-model-lap-x.py $REPO               # model-lap-x.mts: the solver with its start open and its tries recorded
REPO=$REPO node --import tsx kept.mts           # kept.json: each course's table, model points and kept lap
REPO=$REPO node --import tsx dense.mts          # dense.json: each kept lap and its model every 5 m
REPO=$REPO node --import tsx run.mts j1e-9 j1e-9.json   # the kept procedure from a start moved by 1e-9 doublings
REPO=$REPO node --import tsx run.mts w1.01 w1.01.json   # ... at 1.01 road widths
python3 a1.py                                   # a1.json: the least change that closes each table, no model
python3 esig.py                                 # that least change at each turn scale
python3 hstart.py continental                   # the rule at 60 m from starts fitted in heading (also: pole, final)
python3 plot.py; python3 plot2.py; python3 plot5.py     # the pictures K saw
```

`run.mts` takes a variant (`j<size>` a start moved by that many doublings, `w<factor>` a road width that many times
the original's, anything else the procedure as it is), an output file and, optionally, a part of a course's id.
`node --import tsx` must find the repository's `tsx`: run it from the repository's root with the scripts' full paths,
or link the repository's `node_modules` into the work directory.

## The scripts

- `lc.py`: a course's table as a lap (`Course.lay`, the same arcs as `model-lap.ts`), its closure, crossings and least
  distance from itself.
- `a1.py`, `esig.py`: the least sum of squared doublings that closes a table, its turn scale free or held.
- `rsolve.py`: the distance from the model along the whole lap with the lap laid where it is least (`Prob.P`), and a
  first solver. Its `__main__` tried a bound on each run's factor, which K did not take: the bound let every run move
  as far as it allowed for a few metres of distance.
- `solve2.py`: the road kept off itself by the lap alone (`P2.near`, `P2.valid`) and the solver in small steps
  (`P2.step`, `P2.run`).
- `solve3.py`: the sum K took (`P3.obj`), solved from the kept lap and from other valleys.
- `hstart.py`: the starts the instruction describes, each fitted in heading at one of 12 places round the model, the 3
  best solved; what the instruction's table of trial answers came from.
- `plot.py`, `plot2.py`, `plot5.py`: the kept laps on their models, the least-change laps on their models, and the laps
  at 60 m beside the kept ones.

`plot5.py` and `solve3.py`'s `__main__` read answers of earlier runs (`s3-*.json`, `ms-*.json`); `hstart.py` reads
`s3-*.json` only to print each course's earlier sum beside its own.

## What the trial's check of the road on itself is

Not the rule's wording. `P2.near` takes the pairs of points, no more than 10 m apart along the lap (FINAL LAP 2's 11 m),
whose lap between them is longer than the half circle on them, and, in a course whose model crosses itself, leaves out
those within the road's width over the crossing's sine, and 15 m, of a crossing along both its branches.
