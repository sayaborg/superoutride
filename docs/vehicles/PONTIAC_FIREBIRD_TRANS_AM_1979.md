# Pontiac Firebird Trans Am of 1979

K takes the Pontiac Firebird Trans Am of 1979 in its fastest form as a vehicle of its own (K, 2026-12-01), for TURBO
OUTRUN's hard-driving traffic and CISCO HEAT's traffic once traffic is of two kinds; nothing here claims an original
says so. `PONTIAC_FIREBIRD_TRANS_AM_1979` is the 1979 US Trans Am with the T/A 6.6 (the Pontiac 400), the four-speed
manual, the 3.23 axle, the WS6 handling package and the standard roof, driven by its rear wheels. Its listing selects
the US car, the T/A 6.6 V8 and the 4MT; its engine is shown as `V8`, its identifier as `Trans Am` and its name as `TRANS
AM`. FREE PLAY's classes offer it through catalog membership, as every vehicle. Its numbers follow the [road cars'
conventions](README.md#road-cars); the estimates among them add no formula or rule and no exception for this car. Its
selection order is 64. It is longer than 5 m, by 32 mm.

The source column is the stage auditor's reading (2026-12-01), not read for the PR that wrote this page, of:

- **A**, Pontiac's 1979 Buyer's Guide (Facts & Figures, the Firebird's pages), a primary source
  ([xr793.com](https://xr793.com/wp-content/uploads/2017/02/1979-Pontiac-Fact-Sheet.pdf));
- **B**, Pontiac's 1979 Full Line catalogue (page 27, colors) and 1979 Colors and Interiors (page 6, Firebird), primary
  sources (xr793.com);
- **C**, pontiacv8.com's "1979 Pontiac Trans Am – Discovering Atlantis", a **secondary** source
  ([pontiacv8.com](https://www.pontiacv8.com/articles/2018/2/27/1979-pontiac-trans-am-discovering-atlantis-over-and-over-again));
- **D**, automobile-catalog's 1979 Firebird Trans Am T/A 6.6-litre V8 4-speed, tran-zam.com's 1979 page and 78ta.com,
  **secondary** sources, read in search excerpts and summaries.

| Item                  | Source (auditor's reading)                                                            | Authored `PONTIAC_FIREBIRD_TRANS_AM_1979`                                                             | Class             |
| --------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------- |
| Length, width, height | 198.1 / 73.0 in (5,032 / 1,854 mm) (A); 49.3 in (1,252 mm) (**S**; 49.4 in elsewhere) | 5.032 / 1.854 / 1.252 m                                                                               | source, secondary |
| Tracks, wheelbase     | 61.3 / 60.0 in (1,557 / 1,524 mm); 108.2 in (2,748 mm) (A)                            | 1.557 / 1.524 m; 2.748 m                                                                              | source            |
| Mass                  | 3,662 lb (1,661 kg), the T/A 6.6 4-speed (D; 3,635 lb elsewhere)                      | **1,736 kg**: 1,661 + the 75 kg driver                                                                | secondary         |
| Axles                 | 57.6 % front, 42.4 % rear, given for the 1979 Tenth Anniversary car (**S**)           | **1.1652 / 1.5828 m** from the CG                                                                     | secondary         |
| Engine                | 400 CID (A); 4.12 × 3.75 in, 8.0:1 (C)                                                | 6,558 cc, `cycle` 4, 8.0; idle **750**                                                                | source, estimate  |
| Power, torque         | 220 hp SAE net at 4,000 rpm, 320 lb-ft at 2,800 rpm (C, D)                            | Point 3: 433.861743 N m at 2,800; point 4: 391.650008 N m at 4,000                                    | secondary         |
| Curve's other points  | —                                                                                     | 251.639811 at 750 and 368.78 at 1,775 (0.58 and 0.85 of point 3's), 321.153007 at 4,700 (0.82 of 4's) | estimate          |
| Redline               | —                                                                                     | **4,700 rpm**; the check holds ((1 − 0.82) × 4,000 / (4,700 − 4,000) = 1.03 ≥ 1; 4,720 or below)      | estimate          |
| Transmission          | Borg-Warner Super T-10; first 2.43 (C); 1.61 / 1.23 / 1.00, its 2.43 set's usual (D)  | The four ratios, shifted by the existing automatic shifts                                             | secondary         |
| Final                 | 3.23, the T/A 6.6 4-speed's only axle (A)                                             | 3.23                                                                                                  | source            |
| Tires                 | 225/70R15 on WS6's 15 × 8 wheels (A)                                                  | Radii **0.348 m**, (381 + 2 × 0.70 × 225) / 2; inertias 3.028 / 3.27                                  | source, estimate  |
| Drag                  | —                                                                                     | `q = 0.5 × 1.225 × 0.45 × (1.854 × 1.252 × 0.85)` = **0.5438 kg/m**                                   | estimate          |
| CG height             | —                                                                                     | **0.50 m**, between the Corvette Stingray's 0.46 and the Nova's 0.55                                  | estimate          |
| Inertias              | —                                                                                     | Box estimates 4,160 / 3,890 kg m²                                                                     | calculated        |
| Brakes                | —                                                                                     | 1,736 × 11.5 m/s², 65:35, × 0.348 m, to 25 N m: 4,525 / 2,425 N m                                     | game design       |
| Suspension            | —                                                                                     | 1.5 Hz, 0.4, 0.3 m                                                                                    | game design       |
| Valves, firing        | 1-8-4-3-6-5-7-2; exhaust valve head 1.66 in (42.2 mm) (C)                             | `valve` 0.0422 m, `open` **0.4** (the Nova of 1975's); `firingPhases` by eighths                      | secondary         |
| `exhaust.diameter`    | —                                                                                     | **0.043 m**, the Nova of 1975's                                                                       | estimate          |
| `exhaust.tubes`       | Two log manifolds, a Y pipe, one converter, two silencers, two splitter tails (C)     | Each manifold 0.20 m ends, 0.10 m middles; a crossover of **1.0 m**; **2.8 m**; two of **1.6 m**      | estimate          |

Its reach, half the diagonal of its length and width, is 2.68 m, under the 4 m limit.

## In the current model

- Its four forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.348 m, is the 225/70R15's nominal.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](../specifications/audio.md#observations-and-engine-sounds)): the Nova of 1975's form, the left bank's pipe
  crossing to the right's, one tube through the converter, then two to the tails, every length an estimate. The loudness
  measurement runs it to −41.0 LUFS, not heard.
- Its pictures are baked from K's model in eight Pontiac colors, the bird and TRANS AM gold in all, STARLIGHT BLACK the
  default, at a spacing of 0.004 m.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                         | Measured                                                                               |
| ------------------------------- | -------------------------------------------------------------------------------------- |
| 0–100 km/h                      | 7.6 s (60 mph in 7.2 s); 200 km/h not reached                                          |
| 0–400 m, 0–1,000 m              | 15.6 s, 28.2 s (between 1 s samples)                                                   |
| Speed after 240 s               | 197.5–198.8 km/h in fourth, on the fuel cut (4,918 rpm when sampled; it cuts at 4,935) |
| Redline speeds, first to fourth | 79, 119, 155, 191 km/h                                                                 |
| Shifts                          | 79, 119 and 155 km/h, at 5.4, 10.0 and 16.9 s                                          |
| Braking from 100 km/h           | 2.48 s, 35.1 m                                                                         |

It launches, shifts through its four gears and restarts from rest (103 km/h 8 s after stopping). In fourth, its top
gear, it passes the 4,700 rpm redline at 191 km/h and runs on to the existing fuel cut (1.05 × the redline, 4,935 rpm),
where it stays: the redline, an estimate, not the drag, sets its top speed. No shift rule or value was changed for it.

## Pictures

Its set, `pontiac-firebird-trans-am-1979`, is baked from K's model of the 1979 US Pontiac Firebird Trans Am by the
[240D's recipe](MERCEDES_BENZ_240D_1977.md#pictures) with two key colors (the stage auditor's): the body's red (200, 20, 26) and the gold (214, 164, 44), each within 8, of six and one steps; the same light, reflections, glare, glass key
(three steps), greys (four), spacing (0.004 m), 64 directions and brake lamp colors, none moved for this car, fourteen
steps in all as the 240D's. The gold is K's bird on the bonnet, in K's drawing's outline filled with gold (its 9 mm
lines alone broke apart in the baked pictures; 1.25 m across, not drawn over the scoop), and `TRANS AM` on the smoothed
rear panel, in square letters the stage auditor drew, 50 mm high and 0.735 m across, a short gold band in the baked
pictures; it is the same gold in every livery (K). The fenders' and doors' lettering is painted out and smoothed (K).
The key is the red, not the default black: a black key could not be told from the glass (10, 10, 12) and the matte black
(22, 22, 24). The magenta (255, 0, 255) is the brake lamp, the red band under the black rear lamps (the real car's whole
black lens lights). The small bird on the rear pillars, the lamps, grille, wheels, underside and the windows' shapes are
as the model came.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.374 and −1.374, Pontiac's 2,748 mm wheelbase). K's model was 14 % too wide and 17.5 % too tall for its
length; its height was fitted in two steps, the tyres' scale up to the wheel arches' tops and a stronger one above, so
that tyres of the real size fit the arches; the windows' lower line stands 0.91 m above the road, 5 cm above the
catalogue's side view's about 0.86 m. It is 5,032 mm long; the overhangs, 1,151 mm front and 1,133 mm rear, keep the
model's own share (Pontiac's are not read). Its tyres are 225/70R15, drawn at 0.696 m across and 0.225 m wide, and its
four wheels are spun at that size: centres (±0.7785, 0.348, 1.374) m front and (±0.762, 0.348, −1.374) m rear,
Pontiac's 1,557 and 1,524 mm tracks, radius 0.348 and width 0.225; the rims are 0.235, the model's wheels' outer edge
measured (the model draws them larger than the real 15 in, not corrected). Measured on the model, the tyres are 0.696
to 0.699 m across and their lowest points stand 0.0 to 0.1 mm above the road (the stage auditor's).

Its eight liveries are eight of the nine colors Pontiac's 1979 catalogues (primary sources) offer on the Trans Am, by
their catalogue names; 51 Sundance Yellow is left out, eight colors being the limit (the stage auditor's choice). The
gold is the same in each (K). The base colors but the red's are the stage auditor's estimates, from the catalogue's
color samples:

| Palette           | Name            | Body          | Gold         |
| ----------------- | --------------- | ------------- | ------------ |
| `mayan-red`       | MAYAN RED       | 200, 20, 26   | 214, 164, 44 |
| `starlight-black` | STARLIGHT BLACK | 26, 26, 28    | 214, 164, 44 |
| `cameo-white`     | CAMEO WHITE     | 236, 234, 224 | 214, 164, 44 |
| `platinum`        | PLATINUM        | 168, 172, 176 | 214, 164, 44 |
| `atlantis-blue`   | ATLANTIS BLUE   | 30, 104, 140  | 214, 164, 44 |
| `nocturne-blue`   | NOCTURNE BLUE   | 20, 28, 54    | 214, 164, 44 |
| `solar-gold`      | SOLAR GOLD      | 200, 120, 30  | 214, 164, 44 |
| `heritage-brown`  | HERITAGE BROWN  | 64, 36, 28    | 214, 164, 44 |

The listing's default is `starlight-black` (K), not the key's first livery, as the 928 S4's `black` is; in black the
body's brightest step comes out near white, as the ramps are made. The model is K's
`pontiac-firebird-trans-am-1979.glb` (SHA-256 `d905ad5c…`), kept on K's branch
`codex/pontiac-firebird-trans-am-1979-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.348,
1.374).

## Sources

The stage auditor's reading (2026-12-01) of A to D above, not read for these PRs. No primary source for the height,
mass, axle loads, power, torque, the second to fourth ratios, Cd, frontal area or the exhaust was read. Not decided, for
K ([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates and secondary values above, the colors'
base colors, and the traffic it joins.
