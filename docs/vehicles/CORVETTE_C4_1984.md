# Chevrolet Corvette of 1984

`CORVETTE_C4_1984` is the 1984 US Corvette Base Coupe (1YY07), its debut year, with the L83 Cross-Fire V8 and the Doug
Nash 4+3 manual, of which the four base gears and fourth with overdrive are represented, the overdrive as a fifth gear
the driver chooses, `o` (K, 2026-12-02; in the car it does not engage at full throttle); it drives TURBO OUTRUN's racing
line. K had it made from K's model (K, 2026-12-01 and 2026-12-02): its pictures are baked from the model, and its
definition is set from Chevrolet's 1984 catalogue and the [road cars' conventions](README.md#road-cars); its selection
order is 41. The dimensions, colors and estimates are the stage auditor's, which K accepted.

The source column is the stage auditor's reading (2026-12-02), not read for the PR that wrote this page, of Chevrolet's
1984 Corvette dealer catalogue (**A**, a primary source,
[PDF](https://xr793.com/wp-content/uploads/2017/07/1984-Chevrolet-Corvette.pdf)) and of secondary sources (**B**,
CorvSport's 1984 specifications and others, [below](#evidence)) and, for the overdrive, of the Corvette Action Center's
[1984 specifications](https://www.corvetteactioncenter.com/specs/c4/1984/84specs.html) and Corvette Story's [1984
specifications](https://corvettestory.com/specs/1984-Corvette-specs-options.php) (**C**, secondary; an overdrive of 0.60
told of in forums is held to be another car's, and no shop manual was read).

| Item                  | Source (auditor's reading)                                       | Authored `CORVETTE_C4_1984`                                                                                | Class              |
| --------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------ |
| Length, width, height | 176.5 / 71.0 / 46.7 in (4,483 / 1,803 / 1,186 mm) (A, p. 17)     | 4.483 / 1.803 / 1.186 m                                                                                    | source             |
| Tracks, wheelbase     | 59.6 / 60.4 in (1,514 / 1,534 mm); 96.2 in (2,443 mm) (A, p. 17) | 1.514 / 1.534 m; axles 1.19707 / 1.24593 m (51:49, a 1989 car's figure, B; unchanged)                      | source, secondary  |
| Mass                  | 3,164 lb (1,435 kg) with the manual (A, p. 17)                   | **1,510 kg**: 1,435 + the 75 kg driver (was 1,445)                                                         | source, calculated |
| Inertias              | —                                                                | Box estimates 2,938 / 2,706 kg m² (were 2,812 / 2,589)                                                     | calculated         |
| Tires                 | P215/65R15 (A, p. 2)                                             | Radii **0.33 m**, half the nominal 660.5 mm (were 0.324); inertias 2.7225 / 2.9403 (25r², 27r², unrounded) | source, estimate   |
| Brakes                | —                                                                | 1,510 × 11.5 m/s², 65:35, × 0.33 m, to 25 N m: 3,725 / 2,000 N m (were 3,500 / 1,875)                      | game design        |
| Final                 | 3.07 (A, p. 16)                                                  | 3.07                                                                                                       | source             |
| Power, torque         | 205 hp (A, p. 16); at 4,300 rpm, 290 lb-ft at 2,800 rpm (B)      | Points 3 and 4 unchanged: 393.187205 N m at 2,800, 339.485266 N m at 4,300                                 | source, secondary  |
| Redline               | —                                                                | **5,000 rpm** (was 5,200, which failed the curve's check): (1 − 0.82) × 4,300 / (5,000 − 4,300) = 1.11 ≥ 1 | estimate           |
| Curve's fifth point   | —                                                                | 278.377918 N m at 5,000 (0.82 of point 4's; was 261.640505 at 5,200)                                       | estimate           |
| Transmission          | 2.88 / 1.91 / 1.33 / 1.00 (B); fourth with overdrive 0.67 (C)    | The base four and **0.67**, a fifth gear shown `o`; second's and third's overdrives not represented        | secondary          |
| Idle, CG, drag        | —                                                                | 700 rpm, 0.46 m, 0.410375 kg/m, unchanged; their sources not established                                   | estimate           |
| Sound                 | —                                                                | Unchanged                                                                                                  | —                  |

Its reach, half the diagonal of its length and width, is 2.42 m, under the 4 m limit.

## Identity

| Identity              |                                                                  |
| --------------------- | ---------------------------------------------------------------- |
| Chosen specification  | 1984 MY US Base Coupe, 1YY07                                     |
| Engine / transmission | L83 5733 cc Cross-Fire V8; Doug Nash 4+3                         |
| Appearance anchor     | Red, K's model; four round rear lamps, no high-mounted stop lamp |

## On the flat

The [validation run](validation/road-cars/README.md), the existing solver on the
flat, dry, windless straight with the automatic shifts, not compared with the real car's figures and not tuned:

| Measure                      | Measured                                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 0–100 km/h, 0–200 km/h       | 6.73 s, 29.00 s, unchanged by the fifth gear                                                                                  |
| Speed after 240 s            | 236.5 km/h in `o` at 3,935 rpm, below the redline and off the fuel cut (209.5 km/h in fourth on the fuel cut with four gears) |
| Redline speeds, first to `o` | 70, 106, 152, 203, 302 km/h                                                                                                   |
| Shifts                       | 70, 106, 152 and 203 km/h, at 4.0, 7.4, 14.6 and 30.4 s; fourth to `o` from 5,037 to 3,375 rpm                                |
| Braking from 100 km/h        | 2.50 s, 35.2 m                                                                                                                |

It launches, shifts through its five gears and restarts from rest (111 km/h 8 s after stopping). In `o` its top speed is
set by its power against drag, not by the redline.

## Values

The C4 has the four base ratios of the 4+3 gearbox and, above them, fourth gear with overdrive (0.67) as a fifth gear
the driver chooses, shown 1–4 and `o` by its listing's gear names. In the car the computer engages the overdrive when
cruising and never at full throttle; a gear the driver chooses is a game's choice (K, 2026-12-02). The overdrives of
second and third (1.28, 0.89), which lie between the base gears, are not represented.

The 1984 C4 substitutes a production-volume choice for an arcade appearance that may be 1986 or later; it drives TURBO
OUTRUN's racing line in the 1989 C4's place (C4R-1, K 2026-12-01). Its sound routes 1-8-4-3-6-5-7-2 by odd/even banks;
its valve's opening and diameter are estimates.

## Pictures

Its set, `corvette-c4-1984`, is baked from K's model of the 1984 US Corvette coupe, in place of the provisional set
drawn by shape authoring, by the [Econoline E-150's recipe](FORD_ECONOLINE_E_150_1983.md#pictures) with only the
vehicle, model, wheels and liveries replaced (the stage auditor's): the same one key color, the body's red (200, 20, 26)
within 8, the same light, reflections, glare, glass key, ramps (seven paint steps, three glass steps and four greys),
spacing (0.004 m), 64 directions and brake lamp colors. The brake lamp is the red lens inside the silver ring of each of
the four round rear lamps. The garbled lettering on the rear plate and above it was removed and painted body colour, its
surface smoothed, though a faint trace shows at a slant; the readable "CORVETTE" on the front plate stays. The windows
are as K's model has them: made one surface each, the doors' glass would have moved up to 60 mm. The magenta (255, 0, 255) is the brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.2215 and −1.2215, the catalogue's 2,443 mm wheelbase). K's model was 4.3 % wide and 11.7 % tall for its
length: its width is scaled by 0.959 and its height by 0.895, one step being enough (the arches stand 15 mm above the
true-size tyres). It is 4,483 mm long, the overhangs, 990 mm front and 1,050 mm rear, keeping the model's own share (the
catalogue gives none), 1,803 mm across the body and 1,882 mm across the mirrors, and 1,186 mm high. Its tyres are
P215/65R15, drawn at their nominal size (0.6605 m across, 0.215 m wide), and its four wheels are spun at that size:
centres (±0.757, 0.33, 1.2215) m front and (±0.767, 0.33, −1.2215) m rear, the catalogue's 1,514 and 1,534 mm tracks,
radius 0.33 and width 0.215; the rims are 0.22, the bright part of the model's wheel measured to its outer edge.

Its eight liveries are the catalogue's ten exterior colors (page 21) but its two bronzes, the catalogue's "16 – Silver
(Metallic)" written SILVER METALLIC. Their base colors are estimates: RED is the model's key, WHITE and BLACK the stage
auditor's, and the other five the medians of the catalogue's printed chips read at 300 dpi:

| Palette                | Name                 | Base color    |
| ---------------------- | -------------------- | ------------- |
| `red`                  | RED                  | 200, 20, 26   |
| `white`                | WHITE                | 236, 236, 232 |
| `black`                | BLACK                | 26, 26, 28    |
| `silver-metallic`      | SILVER METALLIC      | 219, 215, 213 |
| `gray-metallic`        | GRAY METALLIC        | 114, 104, 96  |
| `light-blue-metallic`  | LIGHT BLUE METALLIC  | 178, 185, 204 |
| `medium-blue-metallic` | MEDIUM BLUE METALLIC | 85, 90, 104   |
| `gold-metallic`        | GOLD METALLIC        | 232, 198, 128 |

The listing's default is `red`, the model's red (the catalogue's 70 – Red), the key's and the recipe's first livery, so
SELECT VEHICLE opens on RED as 1/8. The model is K's `corvette-c4-1984.glb` (SHA-256 `1b4ace19…`), kept on K's branch
`codex/corvette-c4-1984-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.33, 1.2215).

## Sources

Its pictures are baked from K's model in eight colors of the catalogue's page 21, RED the default. The overhangs (0.990
and 1.050 m) are the model's own share, A giving none (a secondary source gives 40.5 and 39.7 in, 1.029 and 1.008 m).
Not decided, for K ([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates and secondary values
above and the colors' base colors.

## Evidence

Read on 2026-10-23 but where an item says otherwise. Its source record is the [numeric ledger](CORVETTE_C4_1984.csv):
for each numerical mechanics and sound input but the exhaust's diameter and tubes
([Audio](../specifications/audio.md#observations-and-engine-sounds)), its classification, source and basis.

- **CorvSport 1984 specifications**, [1984 C4](https://www.corvsport.com/1984-corvette-specifications/).
  Secondary source for L83 205 SAE hp at 4300, 290 lb-ft at 2800, 9:1, manual axle 3.07,
  255/50 VR16 tires, 96.2 in wheelbase and approximately 3020 lb curb mass. The dimensions, mass, tyres and axle now
  rest on Chevrolet's 1984 catalogue (the table above); the power's and
  torque's engine speeds and the torque on this source. Its narrative description of
  overdrive is incomplete; [C4 history](<https://en.wikipedia.org/wiki/Chevrolet_Corvette_(C4)>) distinguishes
  the four-speed gearbox plus overdrive on the upper three gears. Exact adopted base ratios remain provisional.
