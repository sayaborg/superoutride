# Nissan 300ZX Turbo of 1987

K takes the Nissan 300ZX Turbo, the two-seater (K, 2026-11-30 and 12-01), of 1987, the late type (K,
2026-12-24): for TOP SPEED's traffic, and its police car beside it; nothing here claims an original says so.
`NISSAN_300ZX_TURBO_1987` is the 1987 US 300ZX Turbo (Z31, Nissan's `KHL-JTU`): the car for the US but California, with
the T-bar roof (the only roof the manual lists for that year's Turbo), two seats, GL trim, the VG30ET V6 with one
turbocharger and the five-speed manual. Its listing selects the VG30ET, the 5MT and the 3.545 axle; its engine is shown
as `V6T`, its name as `300ZX Turbo`. FREE PLAY's classes offer it through catalog membership, as every vehicle. Its
numbers follow the [road cars' conventions](README.md#road-cars); the estimates among them add no formula or rule and no
exception for this car. Its selection order is 52.

The late type is the restyled body of the 1987 model year, and the car is that model as its service manual gives it (K,
2026-12-24). From April 1987 Nissan changed the US Turbo within the model year, to a limited-slip differential with a 3.700 axle
and a revised engine (**S**, xenonzcar.com); the manual lists neither, and they are not taken.

The source column is Nissan's 1987 300ZX service manual, read for this page (2026-12-24; the copy at
[xenonzcar.com](https://www.xenonzcar.com/z31/FSM/1987/GI.pdf), by its page codes), and secondary sources (**S**).

| Item                  | Source                                                                                                                                                | Authored `NISSAN_300ZX_TURBO_1987`                                                                        | Class            |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------- |
| Model                 | `KHL-JTU`: T-bar roof, US except California, 2-seater, GL, VG30ET, FS5R30A, R200 (GI-8)                                                               | The same car                                                                                              | source           |
| Length, width, height | 4,405 / 1,725 / 1,295 mm, 2-seater (GI-12; its overhangs, 945 / 1,070 mm, are still the shorter 1986 body's)                                          | 4.405 / 1.725 / 1.295 m                                                                                   | source           |
| Tracks, wheelbase     | 1,435 / 1,455 mm, the Turbo's; 2,320 mm (GI-12)                                                                                                       | 1.435 / 1.455 m; 2.32 m                                                                                   | source           |
| Mass                  | Not in the manual. About 3,050 lb (1,383 kg) (**S**, TFLcar's 1986 car); 3,285 lb for 1985–1987 (**S**, encyCARpedia's 1985 car)                      | **1,458 kg**: 1,383 kg + the 75 kg driver                                                                 | source, estimate |
| Axles                 | —                                                                                                                                                     | **1.1136 / 1.2064 m** from the CG: a rear share of 0.48, the 2+2's                                        | estimate         |
| Engine                | 2,960 cc, 87 × 83 mm, 7.8:1 (EM-38); idle 700 rpm, VG30ET with M/T (MA-42)                                                                            | 2,960 cc, `cycle` 4, 7.8; idle 700                                                                        | source           |
| Power, torque         | 200 hp at 5,200, 227 lb-ft at 3,600 (**S**, xenonzcar.com's, 1984 to May 1987)                                                                        | Point 3: 307.770674 N m at 3,600; point 4: 273.881125 N m at 5,200                                        | source           |
| Curve's other points  | —                                                                                                                                                     | 178.506991 at 700 and 261.605073 at 2,150 (0.58 and 0.85 of point 3's), 224.582522 at 6,000 (0.82 of 4's) | estimate         |
| Redline               | —                                                                                                                                                     | **6,000 rpm**; the check holds ((1 − 0.82) × 5,200 / (6,000 − 5,200) = 1.17 ≥ 1)                          | estimate         |
| Transmission          | 3.325 / 2.077 / 1.360 / 1.000 / 0.760 (MT-54); axle 3.545 (PD-30)                                                                                     | The same five ratios and final, shifted by the existing automatic shifts                                  | source           |
| Tires                 | 225/50VR16 on 7-JJ wheels (GI-8)                                                                                                                      | Radii **0.3157 m**, half the nominal 631.4 mm; inertias `25r²` / `27r²` = 2.492 / 2.691                   | estimate         |
| Drag                  | —                                                                                                                                                     | 0.3418 kg/m, the 1984 car's                                                                               | estimate         |
| CG height             | —                                                                                                                                                     | 0.5 m, the 2+2's                                                                                          | estimate         |
| Inertias              | —                                                                                                                                                     | Box estimates 2,719 / 2,561 kg m²                                                                         | calculated       |
| Brakes                | —                                                                                                                                                     | 1,458 × 11.5 m/s², 65:35, × 0.3157 m, to 25 N m: 3,450 / 1,850 N m                                        | game design      |
| Suspension            | —                                                                                                                                                     | 1.5 Hz, 0.4, 0.3 m                                                                                        | game design      |
| Firing                | 1-2-3-4-5-6; the right bank 1-3-5, the left 2-4-6 (EM-38)                                                                                             | `firingPhases` by sixths; the right bank to junction 0, the left to junction 1                            | source           |
| `exhaust.valve`       | Head 35.0–35.2 mm; open from 62° BBDC to 10° ATDC (EM-38, EM-40)                                                                                      | 0.0351 m, `open` 0.35 (252 / 720)                                                                         | source           |
| `exhaust.diameter`    | —                                                                                                                                                     | **0.040 m**: the valve's 35.1 mm × 1.14                                                                   | estimate         |
| `exhaust.tubes`       | The turbocharger on the right bank's manifold, a pipe from the left's to it (**S**); one pipe through the converter to one muffler, no lengths (FE-6) | Each bank 0.30 / 0.19 / 0.08 m; the crossing pipe **0.6 m**; one tube of **4.45 m**; two tails of 0.25 m  | estimate         |

Its reach, half the diagonal of its length and width, is 2.37 m, under the 4 m limit.

## In the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its turbocharger is not
  represented apart from the published torque curve; its tire is the default tire.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](../specifications/audio.md#observations-and-engine-sounds)): the left bank's pipe crossing to the right's,
  where the turbocharger stands, one tube to the muffler, then two tails; the turbine is not modelled, and every length
  is an estimate. The loudness measurement runs it to −42.0 LUFS, not heard.
- Its pictures are still the 1984 car's, `nissan-300zx-turbo-1984`, baked from K's earlier model on P215/60R15 tyres in
  eight colors of 1984, REGATTA RED the default, until the 1987 model is baked
  ([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)).

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                               |
| ------------------------------ | ------------------------------------------------------ |
| 0–100 km/h, 0–200 km/h         | 6.45 s (60 mph in 6.1 s), 27.0 s                       |
| 0–400 m, 0–1,000 m             | 14.7 s, 26.7 s (between 1 s samples)                   |
| Speed after 240 s              | 250.9 km/h in fifth at 5,715 rpm, below the redline    |
| Redline speeds, first to fifth | 61, 97, 148, 201, 265 km/h                             |
| Shifts                         | 61, 97, 148 and 201 km/h, at 3.1, 6.1, 13.3 and 27.6 s |
| Braking from 100 km/h          | 2.53 s, 35.8 m                                         |

It launches, shifts through all five gears and restarts from rest (113 km/h 8 s after stopping).

## Pictures

The pictures the 300ZX Turbo of 1987 wears until its own model is baked. Their set, `nissan-300zx-turbo-1984`, is baked
from K's model of the 1984 US 300ZX Turbo (Z31, the two-seater, standard roof) by the recipe of the 300ZX 2+2 of 1984,
which it replaces, with only the vehicle, model and wheels replaced (the stage auditor's): the same two key colors, the
body's red (200, 20, 26) and the strip that joins the rear lamps (240, 20, 10), each within 8, the same ramps (six and
one paint steps, three glass steps, four greys), light, reflections, glare, glass key, spacing (0.004 m), 64 directions
and brake lamp colors, and the same eight liveries. The strip stays a red lens that does not light, (150, 14, 20) in
every livery; its lettering is painted out (K), as is the lettering on the side sills; the emblem at the rear's upper
left stays, though it cannot be read (K). The magenta (255, 0, 255) is the brake lamp: the red of the rear lamps' upper
row. The dark red bar under the spoiler and the lower lenses are as the model came.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.16 and −1.16, Nissan's 2,320 mm wheelbase). K's model was too wide for its length: its width is scaled
by 0.949 and its height by 0.997 against its length (the model's own note gives the width's scale as 0.954, the stage
auditor's slip; 0.949 is right, corrected in the branch's PR description, the branch not rewritten). It is 4,335 mm
long, 1,717 mm across the body (Nissan's 1,725 mm is with the side molding; the wheel arches' edges, the widest point,
came 4 mm inward when the tyres were moved) and 1,904 mm across the mirrors. Its tyres are P215/60R15 at 0.639 m across,
and its four wheels are spun at that size: centres (±0.7075, 0.3195, 1.16) m front and (±0.7175, 0.3195, −1.16) m rear,
Nissan's 1,415 and 1,435 mm tracks, radius 0.3195 and width 0.215; the rims are 0.225, the bright edge of the model's
wheels measured. Measured on the model, the tyres are round, of radius 0.319 to 0.3225 m (the stage auditor's).

Its eight liveries are the 300ZX 2+2's, Nissan's 1984 300ZX paint names by their codes (013, 002, 505, 210, 218, 106,
226 and 235), checked in refinish charts (paintref.com's 1984 300ZX) and a Z31 color list (xenonzcar.com), and all eight
in a refinish paint list for the 1984 cars (paintscratch.com, a secondary source); Nissan's US color catalogue was not
read. The base colors are the stage auditor's, provisional, not measured from paint samples:

| Palette                 | Name                  | Base color    |
| ----------------------- | --------------------- | ------------- |
| `regatta-red`           | REGATTA RED           | 200, 20, 26   |
| `mint-white`            | MINT WHITE            | 236, 238, 232 |
| `thunder-black`         | THUNDER BLACK         | 30, 30, 34    |
| `light-pewter-metallic` | LIGHT PEWTER METALLIC | 176, 172, 164 |
| `dark-pewter-metallic`  | DARK PEWTER METALLIC  | 98, 94, 90    |
| `blue-mist-metallic`    | BLUE MIST METALLIC    | 124, 152, 190 |
| `gold-mist-metallic`    | GOLD MIST METALLIC    | 176, 150, 96  |
| `dark-green-metallic`   | DARK GREEN METALLIC   | 30, 70, 56    |

The listing's default is `regatta-red`, the key's (K's model is grey). The model is K's
`nissan-300zx-turbo-1984.glb` (SHA-256 `30ed4919…`), kept on K's branch `codex/nissan-300zx-turbo-1984-glb-source`,
never on main; it has no wheel nodes, and its front hub is (0, 0.3195, 1.16).

## Sources

Read for the 1987 car (2026-12-24): Nissan's 1987 300ZX service manual (GI-8, GI-12, EM-38, EM-40, FE-6, MA-42,
MT-54, PD-30); [xenonzcar.com's engines](https://www.xenonzcar.com/z31/engines.html) for the power and torque, and its
[differentials](https://www.xenonzcar.com/z31/differentialinfo.php) and
[W-series](https://www.xenonzcar.com/z31/Wseriesmain.php) for the changes of April 1987;
[TFLcar](https://tflcar.com/2015/09/1986-nissan-300zx-turbo-father-of-godzilla-first-impression/) and
[encyCARpedia](https://www.encycarpedia.com/us/nissan/85-300zx-turbo-coupe) for the mass, which no source of Nissan's
gave. The axles' share, the CG height and the drag are estimates first made for the 300ZX 2+2 of 1984. Not decided, for
K ([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates and secondary values above.
