# Mercedes-Benz 240D of 1977

K takes a W123 for the traffic, the Mercedes-Benz 240D of 1977 (K, 2026-11-30), the US car of the first US model year
with its large bumpers and round lamps, placed as the 325i Convertible of 1987 is, one US car in both OUT RUN's
(European) traffic and TOP SPEED's (American), added to the others; nothing here claims either original says so.
`MERCEDES_BENZ_240D_1977` is the 240D (W 123 D 24) with the OM 616 2,404 cc indirect-injection diesel inline four and
the four-speed manual, driven by its rear wheels. Its listing selects the US car, the 2.4L diesel and the 4MT; its
engine is shown as `I4`, its identifier as `W123`, its name as `240D`. FREE PLAY's classes offer it through catalog
membership, as every vehicle. Its numbers follow the [road cars' conventions](README.md#road-cars); the estimates among
them add no formula or rule and no exception for this car.

The source column is the stage auditor's reading (2026-11-30), not read for the PR that wrote this page, of:

- **A**, Mercedes-Benz Classic's archive, "240 D (W 123 D 24) 1976 - 1985", the maker's values, mostly European, with no
  word of the US car's differences
  ([mercedes-benz-publicarchive.com](https://mercedes-benz-publicarchive.com/marsClassic/en/instance/ko/240-D--W-123-D-24-1976---1985.xhtml?oid=5094));
- **B**, Hagerty's and automobile-catalog's 1977 240D (North America), **secondary** sources
  ([hagerty.com](https://www.hagerty.com/valuation-tools/mercedes~benz/240d/1977/1977-mercedes~benz-240d),
  [automobile-catalog.com](https://www.automobile-catalog.com/car/1977/1473950/mercedes-benz_240_d_automatic.html));
- **C**, a forum's quotation of the workshop manual for the OM 615/616/617's idle (700 to 800 rpm) and no-load maximum
  (4,900 to 5,200 rpm), a **secondary** source
  ([peachparts.com](https://www.peachparts.com/shopforum/diesel-discussion/305016-diy-adjust-base-idle-om615-616-617-a.html));
- **D**, paint sellers' lists of 1977 Mercedes-Benz colors, **secondary**
  ([paintscratch.com](https://www.paintscratch.com/touch_up_paint/Mercedes-Benz/1977-Mercedes-Benz-All-Models.html)).

No US catalogue of 1977 was read (its dimensions, weight, power, manual ratios or colors).

| Item                  | Source (auditor's reading)                                                                        | Authored `MERCEDES_BENZ_240D_1977`                                                                            | Class              |
| --------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------ |
| Length, width, height | 4,849 mm (190.9 in) with the US bumpers (B; A gives Europe's 4,725 mm); 1,786 / 1,438 mm (A, B)   | 4.849 / 1.786 / 1.438 m                                                                                       | secondary, source  |
| Tracks, wheelbase     | 1,488 / 1,446 mm; 2,795 mm (A)                                                                    | 1.488 / 1.446 m; 2.795 m                                                                                      | source             |
| Mass                  | 1,395 kg DIN empty (A, European, without the US bumpers); 3,080 lb (1,397 kg) shipping (B)        | **1,470 kg**: 1,395 + the 75 kg driver                                                                        | source, calculated |
| Axles                 | —                                                                                                 | **1.3137 / 1.4813 m** from the CG: a rear share of 0.47 (no axle loads were read)                             | estimate           |
| Engine                | OM 616, 91.0 × 92.4 mm, 2,404 cc (2,399 cc from 8/1978), 21.5:1 (A)                               | 2,404 cc, `cycle` 4, 21.5                                                                                     | source             |
| Power, torque         | 48 kW (65 PS) at 4,200, 137 N m at 2,400 (A, K's choice); US 62 hp SAE net at 4,000, 97 lb-ft (B) | Point 3: 137 N m at 2,400; point 4: 109.134818 N m at 4,200 (48 kW)                                           | source, K          |
| Curve's other points  | —                                                                                                 | 79.46 at 750 and 116.45 at 1,575 (0.58 and 0.85 of point 3's), 89.490551 at 4,900 (0.82 of 4's)               | estimate           |
| Idle, redline         | Idle 700 to 800 rpm; no-load maximum 4,900 to 5,200 rpm (C)                                       | **750 rpm**; **4,900 rpm**, the check holds ((1 − 0.82) × 4,200 / (4,900 − 4,200) = 1.08 ≥ 1; 4,956 or below) | secondary          |
| Transmission          | 3.90 / 2.30 / 1.41 / 1.00, the four-speed manual to 9/1980; final 3.69 (A)                        | As A, shifted by the existing automatic shifts; whether the US manual had these ratios was not checked        | source             |
| Tires                 | 175 SR 14 on 5½J × 14 (A); top speed 138 km/h (A)                                                 | Radii **0.321 m**, half the nominal 643 mm (as 82-series; 137.7 km/h at 4,200 rpm in fourth); 2.576 / 2.782   | source, estimate   |
| Drag                  | —                                                                                                 | `q = 0.5 × 1.225 × 0.44 × 2.05 m²` = **0.5525 kg/m**; Cd and the frontal area are estimates                   | estimate           |
| CG height             | —                                                                                                 | **0.55 m**                                                                                                    | estimate           |
| Inertias              | —                                                                                                 | Box estimates 3,271 / 3,134 kg m²                                                                             | calculated         |
| Brakes                | —                                                                                                 | 1,470 × 11.5 m/s², 65:35, × 0.321 m, to 25 N m: 3,525 / 1,900 N m                                             | game design        |
| Suspension            | —                                                                                                 | 1.5 Hz, 0.4, 0.3 m                                                                                            | game design        |
| Valves, firing        | —                                                                                                 | **`valve` 0.034 m, `open` 0.3194** (the Morris 850's opening); `firingPhases` by quarters                     | estimate           |
| `exhaust.diameter`    | —                                                                                                 | **0.045 m**                                                                                                   | estimate           |
| `exhaust.tubes`       | —                                                                                                 | Four branches of **0.25 m** to junction 0; one pipe of **4.0 m** to the open under the rear bumper            | estimate           |

Its reach, half the diagonal of its length and width, is 2.58 m, under the 4 m limit.

## In the current model

- Its four forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.321 m, is the tyre's nominal half
  diameter, and its pictures draw 0.3213 m.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](../specifications/audio.md#observations-and-engine-sounds)): every exhaust value an estimate, the silencers
  counted in the 4.0 m pipe. Nothing of a diesel's own sound is made (as the Cargo CF6000's). The loudness measurement
  runs it to −44.6 LUFS, not heard.
- Its pictures are baked from K's model in eight Mercedes-Benz colors, SIGNAL RED the default, at a spacing of 0.004 m.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                         | Measured                                             |
| ------------------------------- | ---------------------------------------------------- |
| 0–100 km/h                      | 20.8 s (60 mph in 19.2 s); 200 km/h not reached      |
| 0–400 m, 0–1,000 m              | 21.6 s, 40.4 s (between 1 s samples)                 |
| Speed after 240 s               | 143.2 km/h in fourth at 4,383 rpm, below the redline |
| Redline speeds, first to fourth | 41, 70, 114, 161 km/h                                |
| Shifts                          | 41, 70 and 114 km/h, at 4.2, 9.8 and 29.2 s          |
| Braking from 100 km/h           | 2.53 s, 35.7 m                                       |

It launches, shifts through all four gears and restarts from rest (62 km/h 8 s after stopping). A gives 138 km/h at the
top.

## Pictures

Its set, `mercedes-benz-240d-1977`, is baked from K's model of the W123 240D as sold in the United States in 1977, with
its large bumpers and round lamps, by the [Econoline E-150's recipe](FORD_ECONOLINE_E_150_1983.md#pictures) (the stage
auditor's): the same one key color, the body's red (200, 20, 26) within 8, the same light, reflections, glare, glass
key, ramps (seven paint steps, three glass steps and four greys), spacing (0.004 m), 64 directions and brake lamp
colors, none moved for this car. K (2026-11-30) asked for the moulding running straight along each side to be body
colour, and for the emblems, the star and the garbled lettering on the boot lid, to stay. The star on the bonnet was
reddish as it came and shows the same pale red on every color; the moulding's ridge stays, only its color changed; the
rear lamps' outer ends are amber on the left and reddish on the right, as the model came. The bumpers, grille, wheels
and bright parts fall in the greys. The magenta (255, 0, 255) is the brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.3975 and −1.3975, the 2,795 mm wheelbase). K's model was 1.1 % narrow and 3.1 % tall for its length: its
width is scaled by 1.011 and its height by 0.969. It is 4,849 mm long with the US bumpers, the overhangs, 824 mm front
and 1,230 mm rear, keeping the model's own share (the sources give none), 1,786 mm across the body and 1,866 mm across
its two mirrors, and 1,438 mm high. Its tyres are 175 SR 14, drawn at their nominal size (0.643 m across, as an 82
series, an estimate; 0.175 m wide), and its four wheels are spun at that size: centres (±0.744, 0.3213, 1.3975) m front
and (±0.723, 0.3213, −1.3975) m rear, the 1,488 and 1,446 mm tracks, radius 0.3213 and width 0.175; the rims are 0.233,
the model's edge between wheel and tyre measured (0.232–0.234 m). Measured on the model, the tyres are 0.643 m across
and their lowest points stand 0.2 to 1.0 mm above the road (the stage auditor's).

Its eight liveries take the names and codes of a paint seller's list of 1977 Mercedes-Benz colors (paintscratch.com, a
secondary source; 568, 737, 623, 606, 735, 504, 867 and 040); ASTRAL SILVER is the list's Astro Silver Metallic,
Astralsilber in German. Whether the 1977 US 240D was offered in them was not checked; no US color list was read. The
base colors but the key's red are the stage auditor's, provisional, not measured from paint samples:

| Palette           | Name            | Base color    |
| ----------------- | --------------- | ------------- |
| `signal-red`      | SIGNAL RED      | 200, 20, 26   |
| `classic-white`   | CLASSIC WHITE   | 236, 234, 224 |
| `light-ivory`     | LIGHT IVORY     | 226, 214, 176 |
| `maple-yellow`    | MAPLE YELLOW    | 214, 170, 60  |
| `astral-silver`   | ASTRAL SILVER   | 168, 172, 176 |
| `english-red`     | ENGLISH RED     | 150, 52, 44   |
| `caledonia-green` | CALEDONIA GREEN | 70, 104, 84   |
| `black`           | BLACK           | 26, 26, 28    |

The listing's default is `signal-red`, the model's red, the key's and the recipe's first livery, so SELECT VEHICLE opens
on SIGNAL RED as 1/8. The model is K's `mercedes-benz-240d-1977.glb` (SHA-256 `832aa76f…`), kept on K's branch
`codex/mercedes-benz-240d-1977-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.3213,
1.3975).

## Sources

The stage auditor's reading (2026-11-30) of A, B, C and D above, not read for these PRs. No US catalogue of 1977, axle
loads, Cd, frontal area, drawing of the exhaust or workshop data was read. Not decided, for K
([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates and the secondary
values above, and the colors.
