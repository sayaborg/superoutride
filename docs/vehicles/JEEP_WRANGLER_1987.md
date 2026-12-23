# Jeep Wrangler of 1987

K takes the Jeep Wrangler YJ of 1987, its first year, for the Jeep of three series' traffic (K, 2026-11-30): TOP SPEED's
four-wheel drive, added there; TURBO OUTRUN's Jeep and ENDURO RACER's, in place of the 1995 Wrangler S YJ, the
hand-drawn provisional car this one replaces; nothing here claims the originals say so. `JEEP_WRANGLER_1987` is the
standard car: the AMC 2.5 L four, the Aisin M-5 five-speed manual and P215/75R15 tyres, with a bikini top over the front
seats alone, the rear open, its driver kept and no spare tyre on the rear (K). It is driven by its rear wheels: the
part-time four-wheel drive's front axle is not represented, the paved road's two-wheel drive alone. Its listing selects
the US car, the 2.5L / 5MT and the bikini top; its engine is shown as `I4`, its identifier and name as `YJ`. FREE PLAY's
classes offer it through catalog membership, as every vehicle. Its numbers follow the [road cars'
conventions](README.md#road-cars); the estimates among them add no formula or rule and no exception for this car.

The source column is the stage auditor's reading (2026-11-30), not read for the PR that wrote this page, of:

- **A**, AMC's 1987 Jeep Wrangler press kit (13 May 1986), "TECHNICAL SPECIFICATIONS 1987 WRANGLER", a primary source
  read from its page's picture
  ([page](https://images-stag.jazelc.com/uploads/theautopian-m2en/scan0006-Large-790x1024.jpeg),
  [kit](https://images-stag.jazelc.com/uploads/theautopian-m2en/1987JeepPressKit.pdf));
- **B**, the same kit's "1987 JEEP WRANGLER HORSEPOWER, TORQUE AND ESTIMATED FUEL ECONOMY RATINGS", a primary source
  ([page](https://images-stag.jazelc.com/uploads/theautopian-m2en/scan0007-Large-790x1024.jpeg));
- **C**, paint charts of 1987 AMC and Jeep colors, **secondary**
  ([uniquecarsandparts.com.au](https://uniquecarsandparts.com.au/colour_swatch_amc_1987A),
  [paintscratch.com](https://www.paintscratch.com/touch_up_paint/Jeep/1987.html)).

| Item                 | Source (auditor's reading)                                                                      | Authored `JEEP_WRANGLER_1987`                                                                               | Class              |
| -------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------ |
| Length               | 3,862 mm with the spare tyre, overhangs 607 mm front and 882 mm rear to the spare (A)           | **3.808 m**: 607 mm + the wheelbase + 828 mm, the model's rear without a spare (K) at the width's scale     | source, estimate   |
| Width, height        | 1,676 mm (A); 1,744 mm open body, 1,828 mm with the soft top (A)                                | 1.676 m; **1.744 m**, the bikini top laid at the open body's height, on the screen's frame and the roll bar | source, estimate   |
| Tracks, wheelbase    | 1,473 / 1,473 mm; 2,373 mm (A)                                                                  | 1.473 / 1.473 m; 2.373 m                                                                                    | source             |
| Mass                 | 1,301 kg (2,868 lb) empty, the four (A)                                                         | **1,376 kg**: 1,301 + the 75 kg driver                                                                      | source, calculated |
| Axles                | —                                                                                               | **1.1153 / 1.2577 m** from the CG: a rear share of 0.47, the 1995 Wrangler's (no axle loads were read)      | estimate           |
| Engine               | AMC 2.5 L four, OHV, 98.4 × 81.0 mm, 2,466 cc, 9.2:1 (A)                                        | 2,466 cc, `cycle` 4, 9.2; idle **750** (no source)                                                          | source, estimate   |
| Power, torque        | 117 hp at 5,000 rpm, 135 lb-ft at 3,500 rpm (B)                                                 | Point 3: 183.035423 N m at 3,500; point 4: 166.629276 N m at 5,000 (117 hp)                                 | source             |
| Curve's other points | —                                                                                               | 106.16 at 750 and 155.58 at 2,125 (0.58 and 0.85 of point 3's), 136.636006 at 5,500 (0.82 of 4's)           | estimate           |
| Redline              | —                                                                                               | **5,500 rpm**, the 1995 Wrangler's; the check holds ((1 − 0.82) × 5,000 / (5,500 − 5,000) = 1.8 ≥ 1)        | estimate           |
| Transmission         | Aisin M-5: 3.93 / 2.33 / 1.45 / 1.00 / 0.84; axle 4.11, the four's only; transfer high 1.00 (A) | As A, shifted by the existing automatic shifts                                                              | source             |
| Drive                | Part-time four-wheel drive, the front axle disconnected (A)                                     | `frontDriveTorqueFraction` 0, two-wheel drive alone                                                         | source, estimate   |
| Tires                | P215/75R15 on 15 × 7.0JJ (A)                                                                    | Radii **0.352 m**, half the nominal 703.5 mm; inertias 3.098 / 3.345                                        | source, estimate   |
| Drag                 | —                                                                                               | **0.735 kg/m**, the 1995 Wrangler's; no Cd or frontal area was read                                         | estimate           |
| CG height            | —                                                                                               | **0.67 m**, the 1995 Wrangler's                                                                             | estimate           |
| Inertias             | —                                                                                               | Box estimates 1,985 / 2,012 kg m² (on 3.808 m)                                                              | calculated         |
| Brakes               | —                                                                                               | 1,376 × 11.5 m/s², 65:35, × 0.352 m, to 25 N m: 3,625 / 1,950 N m                                           | game design        |
| Suspension           | Spring rates and travel (A, not used)                                                           | 1.5 Hz, 0.4, 0.3 m                                                                                          | game design        |
| Exhaust              | —                                                                                               | the 1995 Wrangler's, value for value (the same AMC 2.5 L family); nothing read for the 1987 car             | estimate           |

Its reach, half the diagonal of its length and width, is 2.08 m, under the 4 m limit.

## In the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire. The
  transfer box's high range (1.00) changes nothing; its low range and the front drive are not represented.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.352 m, is the tyre's nominal half
  diameter, and its pictures draw 0.35175 m.
- Its engine sound is the 1995 Wrangler's exhaust, value for value, its sources in its own note
  ([Audio](../specifications/audio.md#observations-and-engine-sounds)); that note points to the first-written exhaust
  kept in `sayaborg/callcutter`. The loudness measurement runs it to −43.5 LUFS (the 1995 Wrangler's was −43.4), not
  heard.
- Its pictures are baked from K's model in eight colors, COLORADO RED the default, at a spacing of 0.004 m. Its driver
  is the first person seen in the traffic.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                                       |
| ------------------------------ | -------------------------------------------------------------- |
| 0–100 km/h                     | 11.2 s (60 mph in 10.5 s); 200 km/h not reached                |
| 0–400 m, 0–1,000 m             | 17.8 s, 33.6 s (between 1 s samples)                           |
| Speed after 240 s              | 163.1 km/h in fourth at 5,084 rpm, below the redline; no fifth |
| Redline speeds, first to fifth | 45, 76, 122, 178, 211 km/h                                     |
| Shifts                         | 45, 76 and 122 km/h, at 3.0, 6.5 and 17.3 s                    |
| Braking from 100 km/h          | 2.62 s, 37.3 m                                                 |

It launches, shifts through four of its five gears and restarts from rest (84 km/h 8 s after stopping); as
the 1995 Wrangler, it settles in fourth under the existing automatic-shift rule. The 1995 Wrangler, measured the same
way, reached 100 km/h in 11.0 s and 163.4 km/h after 240 s.

## Pictures

Its set, `jeep-wrangler-1987`, is baked from K's model of the Jeep Wrangler YJ of 1987 with a bikini top, by the
[Econoline E-150's recipe](FORD_ECONOLINE_E_150_1983.md#pictures) (the stage auditor's): the same one key color, the
body's red (200, 20, 26) within 8, the same light, reflections, glare, glass key, ramps (seven paint steps, three glass
steps and four greys), spacing (0.004 m), 64 directions and brake lamp colors, none moved for this car. K (2026-11-30)
kept the model's driver and left it without a spare tyre on the rear. The bikini top, the roll bar, the flares, the
bumpers and the mirrors are matte black; the driver and the seats are not the key's color and show greyish on every
livery. The only glass is the windscreen's front face; the faces behind it, seen from the rear, are matte black. The
magenta (255, 0, 255) is the brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.1865 and −1.1865, the 2,373 mm wheelbase). K's model had a wheelbase 4.6 % short for its width: the
axles are moved apart and the part ahead of the front tyres shortened by about 4 cm, so that the front bumper is about 4
cm thinner than the model's, to AMC's 607 mm front overhang. It is 3,808 mm long without a spare (AMC's 3,862 mm is to
the spare), its rear the model's shape at the width's scale (828 mm behind the rear axle), 1,676 mm across the flares
and 2,107 mm across the mirrors, and its bikini top is laid at the open body's 1,744 mm. Its tyres are P215/75R15, drawn
at their nominal size (0.7035 m across, 0.215 m wide), and its four wheels are spun at that size: centres (±0.7365,
0.35175, ±1.1865) m, AMC's 1,473 mm tracks, radius 0.35175 and width 0.215; the rims are 0.202, the model's edge between
wheel and tyre measured (0.200–0.205 m). At these nominal values each tyre's outer face stands about 6 mm outside its
flare. Measured on the model, the tyres are 0.704 m across and their lowest points stand 0.1 to 0.6 mm above the road
(the stage auditor's).

Its eight liveries take the names and codes of paint charts of 1987 AMC and Jeep colors (uniquecarsandparts.com.au,
paintscratch.com, secondary sources; BE, 9B, AB, 2B, AJ, 3D, 4M and P1); whether the 1987 Wrangler was offered in them
was not checked (AMC's kit says only that metallic paints were offered), and K has not seen them. The base colors but
the key's red are the stage auditor's, provisional, not measured from paint samples:

| Palette                | Name                 | Base color    |
| ---------------------- | -------------------- | ------------- |
| `colorado-red`         | COLORADO RED         | 200, 20, 26   |
| `olympic-white`        | OLYMPIC WHITE        | 238, 236, 228 |
| `beige`                | BEIGE                | 206, 184, 146 |
| `sun-yellow`           | SUN YELLOW           | 236, 196, 40  |
| `medium-blue-metallic` | MEDIUM BLUE METALLIC | 58, 92, 150   |
| `sterling-metallic`    | STERLING METALLIC    | 170, 174, 178 |
| `charcoal-metallic`    | CHARCOAL METALLIC    | 72, 74, 78    |
| `classic-black`        | CLASSIC BLACK        | 26, 26, 28    |

The listing's default is `colorado-red`, the model's red, the key's and the recipe's first livery, so SELECT VEHICLE
opens on COLORADO RED as 1/8. The model is K's `jeep-wrangler-1987.glb` (SHA-256 `84aff113…`), kept on K's branch
`codex/jeep-wrangler-1987-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.35175, 1.1865).

## Sources

The stage auditor's reading (2026-11-30) of A, B and C above, not read for these PRs. No axle loads, Cd, frontal area,
idle, redline or exhaust of the 1987 car was read. Not decided, for K
([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates above, the exhaust taken from the
1995 car, and the colors.
