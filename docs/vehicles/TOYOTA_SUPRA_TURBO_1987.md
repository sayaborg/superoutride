# Toyota Supra Turbo of 1987

K takes the Toyota Supra Turbo of 1987 for TOP SPEED's traffic (K, 2026-11-30 to 2026-12-01), beside the RX-7 and the Z
as SUPER OUTRIDE's Japanese sports cars, added to the others; nothing here claims the original says so.
`TOYOTA_SUPRA_TURBO_1987` is the US A70 Supra Turbo of 1987 with the fixed roof, the 7M-GTE 3.0 L turbocharged in-line
six and the R154 five-speed manual, driven by its rear wheels. Its listing selects the 7M-GTE 3.0 L, the 5MT and the
3.91 axle; its engine is shown as `I6T`, its identifier as `Supra Turbo` and its name as `SUPRA`. FREE PLAY's classes
offer it through catalog membership, as every vehicle. Its numbers follow the [road cars'
conventions](README.md#road-cars); the estimates among them add no formula or rule and no exception for this car. K left
the rest to the stage auditor (2026-12-01).

The source column is the stage auditor's reading (2026-12-01), not read for the PR that wrote this page, of:

- **A**, Toyota's 1987 US Supra catalogue (© 1986 Toyota Motor Sales, U.S.A.), its DATA page, a primary source, read by
  another stage auditor; the page is a picture
  ([PDF](https://xr793.com/wp-content/uploads/2024/12/1987-Toyota-Supra.pdf));
- **B**, Toyota's announcement of 1986-02-06 of the Japanese 7M-GTEU, a primary source
  ([global.toyota](https://global.toyota/en/detail/7776580));
- **C**, Toyota's workshop manual of the 1990 car (the 1987 car's not read);
- **D**, forum and parts sellers' pages, **secondary** sources.

| Item                  | Source (auditor's reading)                                                        | Authored `TOYOTA_SUPRA_TURBO_1987`                                                                               | Class               |
| --------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------- |
| Length, width, height | 181.9 / 68.7 / 51.6 in (4,620 / 1,745 / 1,311 mm) (A)                             | 4.62 / 1.745 / 1.311 m                                                                                           | source              |
| Tracks, wheelbase     | 58.5 / 58.5 in (1,486 mm); 102.2 in (2,596 mm) (A)                                | 1.486 / 1.486 m; 2.596 m                                                                                         | source              |
| Mass                  | 3,529 lb (1,601 kg) with the 5MT (A)                                              | **1,676 kg**: 1,601 + the 75 kg driver                                                                           | source, calculated  |
| Axles                 | —                                                                                 | **1.2201 / 1.3759 m** from the CG: a rear share of 0.47 (no axle loads were read)                                | estimate            |
| Engine                | 7M-GTE, 83.0 × 91.0 mm, 2,954 cc, 8.4:1 (B, the Japanese 7M-GTEU)                 | 2,954 cc, `cycle` 4, 8.4; idle **650** (C, the 1990 car's)                                                       | source, estimate    |
| Power, torque         | 230 hp SAE net at 5,600 rpm, 246 lb-ft at 4,000 rpm (A)                           | Point 3: 333.531215 N m at 4,000; point 4: 292.465915 N m at 5,600 (230 hp)                                      | source              |
| Curve's other points  | —                                                                                 | 193.45 at 650 and 283.5 at 2,325 (0.58 and 0.85 of point 3's), 239.82205 at 6,500 (0.82 of 4's)                  | estimate            |
| Redline               | 6,500 rpm (D)                                                                     | **6,500 rpm**; the check holds ((1 − 0.82) × 5,600 / (6,500 − 5,600) = 1.12 ≥ 1)                                 | secondary           |
| Transmission          | R154: 3.251 / 1.955 / 1.310 / 1.000 / 0.753; final 3.909, 3.727 from mid-1988 (D) | As D, shifted by the existing automatic shifts                                                                   | secondary           |
| Tires                 | 225/50VR16 (A)                                                                    | Radii **0.3157 m**, half the nominal 631.4 mm; inertias 2.492 / 2.691                                            | source, estimate    |
| Drag                  | Cd 0.33 (A)                                                                       | `q = 0.5 × 1.225 × 0.33 × (1.745 × 1.311 × 0.85)` = **0.393 kg/m**; the frontal area an estimate                 | source, estimate    |
| CG height             | —                                                                                 | **0.50 m**                                                                                                       | estimate            |
| Inertias              | —                                                                                 | Box estimates 3,406 / 3,221 kg m²                                                                                | calculated          |
| Brakes                | —                                                                                 | 1,676 × 11.5 m/s², 65:35, × 0.3157 m, to 25 N m: 3,950 / 2,125 N m                                               | game design         |
| Suspension            | —                                                                                 | 1.5 Hz, 0.4, 0.3 m                                                                                               | game design         |
| Valves, firing        | 1-5-3-6-2-4; two exhaust valves a cylinder of 27.5 mm (D, parts sellers')         | `valve` **0.0389 m**, their combined area (27.5 × √2, as the 959's), `open` **0.3333**; `firingPhases` by sixths | secondary, estimate |
| `exhaust.diameter`    | —                                                                                 | **0.044 m**, the valve × 1.14                                                                                    | estimate            |
| `exhaust.tubes`       | Dual chrome tips (A)                                                              | A log manifold to the turbocharger (0.25, 0.16, 0.07 m); one tube of **4.9 m**; two tail pipes of **0.25 m**     | estimate            |

Its reach, half the diagonal of its length and width, is 2.47 m, under the 4 m limit.

## In the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire. Its
  turbocharger is in its torque curve alone; no turbine or boost is in its sound or its powertrain.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.3157 m, is the tyre's nominal half
  diameter.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](../specifications/audio.md#observations-and-engine-sounds)): the manifold, the pipe and the two tail pipes
  are estimates, the silencer counted in the pipe's length as the 300ZX's. The loudness measurement runs it to −42.7
  LUFS, not heard.
- Its pictures are baked from K's model in seven catalogue colors, RED PEARL the default, at a spacing of 0.004 m.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                                |
| ------------------------------ | ------------------------------------------------------- |
| 0–100 km/h                     | 6.35 s (60 mph in 6.0 s); 0–200 km/h 26.7 s             |
| 0–400 m, 0–1,000 m             | 14.6 s, 26.6 s (between 1 s samples)                    |
| Speed after 240 s              | 250.8 km/h in fifth at 6,244 rpm, below the redline     |
| Redline speeds, first to fifth | 61, 101, 151, 198, 263 km/h                             |
| Shifts                         | 61, 101, 151 and 198 km/h, at 3.1, 6.5, 13.6 and 25.8 s |
| Braking from 100 km/h          | 2.55 s, 35.9 m                                          |

It launches, shifts through all five gears and restarts from rest (114 km/h 8 s after stopping).

## Pictures

Its set, `toyota-supra-turbo-1987`, is baked from K's model of the 1987 US Toyota Supra Turbo (A70) with the fixed roof,
by the [Econoline E-150's recipe](FORD_ECONOLINE_E_150_1983.md#pictures) with only the vehicle, model, wheels and
liveries replaced (the stage auditor's): the same one key color, the body's red (200, 20, 26) within 8, the same light,
reflections, glare, glass key, ramps (seven paint steps, three glass steps and four greys), spacing (0.004 m), 64
directions and brake lamp colors. K (2026-12-01) asked for the brake lamp to be the tail lamps' red outside their
upright dividers alone (0.455 m from the centreline); the red inside them is as the model came. The wing's central lamp
is a brake lamp too (the stage auditor's choice). The glass is six panes, the windscreen, the hatch, the two doors' and
the two beside the hatch, each ringed in matte black. The garbled lettering, the front lamps, the mirrors' glass, the
wheels and the two tail pipes on the left are as the model came. The magenta (255, 0, 255) is the brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.298 and −1.298, Toyota's 2,596 mm wheelbase). K's model was 3.6 % wide and 4.6 % tall for its length:
its width is scaled by 0.964 and its height by 0.954. It is 4,620 mm long, the overhangs, 954 mm front and 1,070 mm
rear, keeping the model's own share (the catalogue gives none), 1,745 mm across the body and 1,858 mm across the
mirrors, and 1,311 mm high. Its tyres are 225/50VR16, drawn at their nominal size (0.6314 m across, 0.225 m wide), and
its four wheels are spun at that size: centres (±0.743, 0.3157, ±1.298) m, Toyota's 1,486 mm tracks, radius 0.3157 and
width 0.225; the rims are 0.24, the bright part of the model's wheel measured to its outer edge.

Its seven liveries are the catalogue's colors for the Turbo but its two two-tones, by the names another stage auditor
read from the catalogue's color table; whether the catalogue writes METALLIC as here was not checked, and K has not seen
them. The base colors but the key's red are the stage auditor's, provisional, not measured from paint samples:

| Palette               | Name                | Base color    |
| --------------------- | ------------------- | ------------- |
| `red-pearl`           | RED PEARL           | 200, 20, 26   |
| `white-pearl`         | WHITE PEARL         | 238, 236, 228 |
| `dark-blue-pearl`     | DARK BLUE PEARL     | 22, 32, 72    |
| `amethyst-metallic`   | AMETHYST METALLIC   | 96, 62, 98    |
| `brown-metallic`      | BROWN METALLIC      | 92, 64, 48    |
| `light-blue-metallic` | LIGHT BLUE METALLIC | 150, 180, 208 |
| `black-metallic`      | BLACK METALLIC      | 28, 28, 32    |

The listing's default is `red-pearl`, the model's red, the key's and the recipe's first livery, so SELECT VEHICLE opens
on RED PEARL as 1/7. The model is K's `toyota-supra-turbo-1987.glb` (SHA-256 `21ba6b6e…`), kept on K's branch
`codex/toyota-supra-turbo-1987-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.3157,
1.298).

## Sources

The stage auditor's reading (2026-12-01) of A to D above, not read for these PRs; A's DATA page is a picture this
stage's auditor could not read. No 1987 workshop manual, cam figure, axle load, frontal area or exhaust drawing was
read. Not decided, for K ([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates and the secondary
values above, the six colors' base colors and the colors' names' spelling.
