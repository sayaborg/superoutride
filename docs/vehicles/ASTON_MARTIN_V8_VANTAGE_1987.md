# Aston Martin V8 Vantage of 1987

K takes the Aston Martin V8 Vantage of 1987, the X-Pack, for CANNONBALL in TOP SPEED in the Jaguar XJ-S's place (K,
2026-12-02 and 2026-12-03); nothing here claims an original says so. CANNONBALL in TOP SPEED is not made, and no series
runs it yet. `ASTON_MARTIN_V8_VANTAGE_1987` is the 1987 V8 Vantage saloon with the X-Pack engine (V580X, 5,340 cc, four
Weber 48 IDF carburettors, 410 bhp), the ZF five-speed manual and the 3.54 final, on 255/50VR16 tyres, driven by its
rear wheels. Its listing selects the X-Pack 5.3 L, the 5MT and the 3.54 axle; its engine is shown as `V8`, its
identifier as `V8 Vantage` and its name as `V8 VANTAGE`. FREE PLAY's classes offer it through catalog membership, as
every vehicle. Its numbers follow the [road cars' conventions](README.md#road-cars); the
estimates among them add no formula or rule and no exception for this car. Its selection order is 66.

The source column is the stage auditor's reading (2026-12-03), not read for the PR that wrote this page, of:

- **A**, Aston Martin Lagonda's 1980 catalogue, its technical page, a primary source; the X-Pack has the same body
  ([astonmartins.com](https://astonmartins.com/wp-content/uploads/2013/02/aston-martin-1980-brochure.pdf));
- **B**, astonmartins.com's record of the X-Pack, a **secondary** source
  ([astonmartins.com](https://astonmartins.com/?p=1293));
- **C**, Aston Martin's page of its past cars, "AMV8" (the saloon);
- **D**, an owners' forum, a **secondary** source.

| Item                 | Source (auditor's reading)                                                                   | Authored `ASTON_MARTIN_V8_VANTAGE_1987`                                                           | Class               |
| -------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------- |
| Length, height       | 466.7 / 132.7 cm; wheelbase 261 cm (A)                                                       | 4.667 / 1.327 m; 2.61 m                                                                           | source              |
| Width, tracks        | 1,892 mm over the flared arches; 1,554 / 1,586 mm (B)                                        | 1.892 m; 1.554 / 1.586 m                                                                          | secondary           |
| Mass                 | 1,818 kg (C, B)                                                                              | **1,893 kg**: 1,818 + the 75 kg driver                                                            | source, calculated  |
| Axles                | —                                                                                            | **1.2528 / 1.3572 m** from the CG: 52 % front                                                     | estimate            |
| Engine               | 100 × 85 mm, 5,340 cc (A); 10.2:1 (B, the X-Pack)                                            | 5,340 cc, `cycle` 4, 10.2; idle **800**                                                           | source, secondary   |
| Power, torque        | 410 bhp at 6,000 rpm, 395 lb-ft (535.5 N m) at 5,100 rpm (B; elsewhere 403 bhp, ADAC 375 PS) | Point 3: 535.54809 N m at 5,100; point 4: 486.595465 N m at 6,000 (410 bhp)                       | secondary           |
| Curve's other points | —                                                                                            | 310.62 at 800 and 455.22 at 2,950 (0.58 and 0.85 of point 3's), 399.008281 at 6,500 (0.82 of 4's) | estimate            |
| Redline              | —                                                                                            | **6,500 rpm**; the check holds ((1 − 0.82) × 6,000 / (6,500 − 6,000) = 2.16 ≥ 1)                  | estimate            |
| Transmission         | ZF five-speed: 2.90 / 1.78 / 1.22 / 1.00 / 0.845; final 3.54 (A)                             | The five ratios and the final, shifted by the existing automatic shifts                           | source              |
| Tires                | 255/50VR16 (B)                                                                               | Radii **0.3307 m**, half the nominal 661.4 mm; inertias 2.734 / 2.953                             | secondary, estimate |
| Drag                 | Cd 0.36 (B)                                                                                  | `q = 0.5 × 1.225 × 0.36 × (1.892 × 1.327 × 0.85)` = **0.471 kg/m**; the frontal area an estimate  | secondary, estimate |
| CG height            | —                                                                                            | **0.50 m**                                                                                        | estimate            |
| Inertias             | —                                                                                            | Box estimates 4,001 / 3,714 kg m²                                                                 | calculated          |
| Brakes               | —                                                                                            | 1,893 × 11.5 m/s², 65:35, × 0.3307 m, to 25 N m: 4,675 / 2,525 N m                                | game design         |
| Suspension           | —                                                                                            | 1.5 Hz, 0.4, 0.3 m                                                                                | game design         |
| Valves, firing       | 1-5-4-2-6-3-7-8, a two-plane 90° V8, one exhaust valve a cylinder (D)                        | `valve` **0.041 m**, `open` **0.4**; `firingPhases` by eighths                                    | secondary, estimate |
| `exhaust.diameter`   | —                                                                                            | **0.045 m**                                                                                       | estimate            |
| `exhaust.tubes`      | Two tail pipes, one a side (K's model)                                                       | Each bank's manifold, end tubes 0.40 m and middle 0.30 m; from each one tube of **5.6 m**         | estimate            |

Its reach, half the diagonal of its length and width, is 2.52 m, under the 4 m limit.

## In the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.3307 m, is the tyre's nominal half
  diameter.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](../specifications/audio.md#observations-and-engine-sounds)): each bank to its own tail pipe, the two runs
  kept apart, the silencers counted in each tube's length as the Beetle's (K); D's firing order gives each bank its
  uneven run of pulses, and every size and length is an estimate. The loudness measurement runs it to −42.1 LUFS, not
  heard.
- Its pictures are baked from K's model in four Aston Martin colors, SUFFOLK RED the default, at a spacing of 0.004 m.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                                               |
| ------------------------------ | ---------------------------------------------------------------------- |
| 0–100 km/h                     | 4.90 s (60 mph in 4.67 s); 0–200 km/h 16.37 s                          |
| 0–400 m, 0–1,000 m             | 13.1 s, 23.4 s                                                         |
| Speed after 240 s              | 275.4 km/h in fifth at 6,662 rpm, past the redline, below the fuel cut |
| Redline speeds, first to fifth | 79, 129, 188, 229, 271 km/h                                            |
| Shifts                         | 79, 129, 188 and 229 km/h, at 3.5, 7.1, 14.3 and 23.1 s                |
| Braking from 100 km/h          | 2.52 s, 35.5 m                                                         |

It launches, shifts through all five gears and restarts from rest (137 km/h 8 s after stopping). In fifth it passes
the 6,500 rpm redline at 271 km/h and settles at 6,662 rpm, below the existing fuel cut (1.05 × the redline, 6,825
rpm), where its power meets its drag. No shift rule or value was changed for it.

## Pictures

Its set, `aston-martin-v8-vantage-1987`, is baked from K's model of the 1987 Aston Martin V8 Vantage, the X-Pack saloon,
by the [Econoline E-150's recipe](FORD_ECONOLINE_E_150_1983.md#pictures) with only the vehicle, model, wheels and
liveries replaced (the stage auditor's): the same one key color, the body's red (200, 20, 26) within 8, the same light,
reflections, glare, glass key, ramps (seven paint steps, three glass steps and four greys), spacing (0.004 m), 64
directions and brake lamp colors. The brake lamp is the tail lamps' red lens outside the amber, its dividers included;
the red lamps under the bumper (the rear fog lamps) and the black valance about them are as the model came. The VANTAGE
on the boot lid is painted body colour and its raised plate smoothed, and the lettering on the front fenders' strakes is
made the strakes' silver and smoothed (K); the winged badges on the bonnet and the boot lid are as the model came. The
glass is every dark part within the windows' outlines (K's texture drew the interior behind them), each pane's surface
evened (moved by 3.9 mm at most, in the rear window); the bright trim stays (K). The magenta (255, 0, 255) is the brake
lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.305 and −1.305, the catalogue's 2,610 mm wheelbase). For its length, K's model's width is scaled by
0.9614 and its height by 0.9505, and the part between the axles shortened by 0.9785 (the model's wheelbase was 2.642 m).
Its four wheels' toe and camber are set to 0 (K's model had the front wheels toed out 2.4° and 6.5°, the rear toed in
1.1° and 1.4°, and cambers of −1.2° to −2.4°); the front wheels are joined to the arches' black liners, whose parts
along the tyres moved with them. It is 4,667 mm long, the overhangs, 931 mm front and 1,126 mm rear, keeping the model's
own share (the sources give none), 1,892 mm across the flared arches, the mirrors within it, and 1,327 mm high. Its
tyres are 255/50VR16, drawn at their nominal size (0.6614 m across, 0.255 m wide), and its four wheels are spun at that
size: centres (±0.777, 0.3302 and 0.3299, 1.305) m front and (±0.793, 0.3301, −1.305) m rear, the 1,554 and 1,586 mm
tracks, radius 0.3307 and width 0.255; the rims are 0.221, the 16 in rims' flanges' outer edge in the model.

Its four liveries are Aston Martin colors by their names in secondary sources (paint sellers' lists, carross.eu and
chipfixx.ca, astonmartins.com and classicdriver's listings). The base colors but the key's red are the stage auditor's,
provisional, not measured from paint samples:

| Palette           | Name            | Base color    |
| ----------------- | --------------- | ------------- |
| `suffolk-red`     | SUFFOLK RED     | 200, 20, 26   |
| `chichester-blue` | CHICHESTER BLUE | 50, 72, 116   |
| `cumberland-grey` | CUMBERLAND GREY | 74, 78, 84    |
| `dover-white`     | DOVER WHITE     | 236, 234, 224 |

The listing's default is `suffolk-red`, the model's red, the key's and the recipe's first livery, so SELECT VEHICLE
opens on SUFFOLK RED as 1/4. The model is K's `aston-martin-v8-vantage-1987.glb` (SHA-256 `2a178a47…`), kept on K's
branch `codex/aston-martin-v8-vantage-1987-glb-source`, never on main; it has no wheel nodes, and its front hub is (0,
0.3301, 1.305), between the two front hubs' heights.

## Sources

The stage auditor's reading (2026-12-03) of A to D above, not read for these PRs. The power is a secondary source's,
the sources disagreeing (403 bhp; ADAC's 375 PS). No axle load, idle or redline speed, camshaft timing, valve size or
exhaust drawing was read. Not decided, for K ([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the
estimates and secondary values above, the three colors' base colors but the key's, and the colors' names, from
secondary sources.
