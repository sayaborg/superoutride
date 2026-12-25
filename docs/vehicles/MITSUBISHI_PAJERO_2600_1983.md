# Mitsubishi Pajero 2600 of 1983

K adds the Mitsubishi Pajero of 1983 for BIG RUN (K, 2026-12-26), the road car in its European specification, as the 959
and the 205 Turbo 16 are road cars; nothing here claims the original says so. `MITSUBISHI_PAJERO_2600_1983` is the
short-wheelbase, three-door metal top (L042G, left-hand drive): the 4G54 2.6 L petrol in-line four with one carburettor,
a five-speed manual and part-time four-wheel drive. Its engine is shown as `I4`, its identifier as `L042G` and its name
as `Pajero 2600`. No series names it yet; FREE PLAY's classes offer it through catalog membership, as every vehicle. Its
numbers follow the [road cars' conventions](README.md#road-cars); the estimates among them add no formula or rule and no
exception for this car. Its selection order is 68.

The sources, read 2026-12-25 as text recognized from scans and not as the pages' pictures, are:

- **K**, K's specification of the model (2026-12-26), which names A, B and the Swiss type approval as its sources;
- **A**, Mitsubishi's Pajero brochure in Dutch of 1983, a primary source
  ([jdmfsm.info](https://jdmfsm.info/Auto/Japan/Mitsubishi/--General--/Pajero/Ads/1983%20Pajero%20Dutch.pdf));
- **B**, the Colt Car Company's Shogun brochure of 1983, a primary source
  ([jdmfsm.info](https://jdmfsm.info/Auto/Japan/Mitsubishi/--General--/Pajero/Ads/1983%20Colt%20Shogun%20Engalnd.pdf));
- **C**, Mitsubishi's Montero brochure of 1983 for the United States, a primary source
  ([jdmfsm.info](https://jdmfsm.info/Auto/Japan/Mitsubishi/--General--/Pajero/Ads/1983%20Montero%20USA.pdf));
- **D**, Mitsubishi's Pajero brochure of 1987 for Switzerland, a primary source of the later car
  ([jdmfsm.info](https://jdmfsm.info/Auto/Japan/Mitsubishi/--General--/Pajero/Ads/1987%20Pajero%20Europe.pdf));
- **E**, the FIA's homologation form T-1012 of the later L042G, valid from 1989, a primary source
  ([historicdb.fia.com](https://historicdb.fia.com/sites/default/files/car_attachment/1479124802/homologation_form_number_1012_group_t1.pdf)).

| Item                  | Source                                                                            | Authored `MITSUBISHI_PAJERO_2600_1983`                                                                 | Class              |
| --------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------ |
| Length, width, height | 3,935 mm, 3,870 without the spare wheel; 1,680; 1,845 mm (K)                      | **3.87** / 1.68 / 1.845 m: K's model has no spare wheel at the rear                                    | source             |
| Tracks, wheelbase     | 1,400 / 1,375 mm; 2,350 mm (K; B and E agreeing on the wheelbase)                 | 1.4 / 1.375 m; 2.35 m                                                                                  | source             |
| Mass                  | 1,415 kg (K; the heavier of B's two bodies)                                       | **1,490 kg**: 1,415 + the 75 kg driver; the spare wheel, aboard, stays in it                           | source, calculated |
| Axles                 | —                                                                                 | **1.0575 / 1.2925 m** from the CG: a rear share of 0.45 (no axle loads were read)                      | estimate           |
| Engine                | 91.1 × 98.0 mm, 2,555 cc, 8.2:1 (K; E agreeing on the size)                       | 2,555 cc, `cycle` 4, 8.2; idle **750**                                                                 | source, estimate   |
| Power, torque         | 76 kW (103 PS DIN) at 4,500 rpm; 192 N m at 2,500 rpm (A)                         | Point 3: 192 N m at 2,500; point 4: 161.277009 N m at 4,500 (76 kW)                                    | source             |
| Curve's other points  | —                                                                                 | 111.36 at 750 and 163.2 at 1,625 (0.58 and 0.85 of point 3's), 132.247147 at 5,000 (0.82 of 4's)       | estimate           |
| Redline               | —                                                                                 | **5,000 rpm**, 500 over the power's; the check holds ((1 − 0.82) × 4,500 / (5,000 − 4,500) = 1.62 ≥ 1) | estimate           |
| Gears                 | 3.740 / 2.136 / 1.360 / 1.000 / 0.856; the transfer box's high range 1.000 (A, B) | As A                                                                                                   | source             |
| Final drive           | 4.625 on the American car of the same year (C); 4.875 on the later car (D, E)     | **4.625**                                                                                              | source, estimate   |
| Four-wheel drive      | Part-time, without a center differential (K)                                      | Front drive **0.5**, fixed: the four-wheel high range, engaged                                         | source, estimate   |
| Tires                 | 215 SR 15 (A); 724 mm across (K, of UNECE Regulation 30)                          | Radii **0.362 m**, the nominal; inertias 3.276 / 3.538                                                 | source, estimate   |
| Drag                  | —                                                                                 | `q = 0.5 × 1.225 × 0.55 × (1.68 × 1.845 × 0.85)` = **0.8876 kg/m**; Cd and the frontal area estimates  | estimate           |
| CG height             | —                                                                                 | **0.70 m**, the F-150's                                                                                | estimate           |
| Inertias              | —                                                                                 | Box estimates 2,210 / 2,282 kg m²                                                                      | calculated         |
| Brakes                | —                                                                                 | 1,490 × 11.5 m/s², 65:35, × 0.362 m, to 25 N m: 4,025 / 2,175 N m                                      | game design        |
| Suspension            | —                                                                                 | 1.5 Hz, 0.4, 0.3 m                                                                                     | game design        |
| Valves, firing        | One exhaust valve a cylinder of 38 mm (E)                                         | `valve` 0.038 m; `open` **0.35**, the 300ZX Turbo's; 1-3-4-2                                           | source, estimate   |
| `exhaust.diameter`    | —                                                                                 | **0.0433 m**, the valve × 1.14, as the Supra's                                                         | estimate           |
| `exhaust.tubes`       | —                                                                                 | Branches of 0.40 (1, 4) and 0.30 m (3, 2) to one junction; one pipe of **3.5 m**                       | estimate           |

**Final drive.** No European document of 1983 read gives it. 4.875 comes in D and E with another gearbox, whose first
gear is 3.97. The gears of 1983 have a first of 3.740, and the one axle read of that year, C's, is 4.625; E lists 4.625
too, as an alternative, and Mitsubishi's service manual of 1989 gives it for the L042G
([jdmfsm.info](https://jdmfsm.info/Auto/Japan/Mitsubishi/Pajero/L040%20Pajero%20Montero%20Shogun%20%281984-1989%29/1989%20Pajero%20Montero%20L040%20Service%20Manual/Intro-specs.pdf)).

Its reach, half the diagonal of its length and width, is 2.11 m, under the 4 m limit.

## In the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire. The
  transfer box's low range is not represented.
- It is always in four-wheel drive, being a car for the desert, where the SJ 410 and the Wrangler, cars of the paved
  road's traffic, drive their rear wheels. The two axles share the torque equally; a locked transfer box's own split,
  which follows each axle's grip, is not represented.
- Its driving and K's model keep the same tyre size: the rolling radius, 0.362 m, is the tyre's nominal half diameter.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](../specifications/audio.md#observations-and-engine-sounds)). The loudness measurement runs it to −37.9 LUFS,
  not heard.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts. It was not tuned to the one figure the
sources give, a top speed of 140 km/h (K, D):

| Measure                        | Measured                                                       |
| ------------------------------ | -------------------------------------------------------------- |
| 0–100 km/h                     | 13.4 s; 200 km/h not reached                                   |
| 0–400 m, 0–1,000 m             | 18.9 s, 35.9 s (between 1 s samples)                           |
| Speed after 240 s              | 143.2 km/h in fourth at 4,867 rpm, below the redline; no fifth |
| Redline speeds, first to fifth | 39, 69, 108, 148, 172 km/h                                     |
| Shifts                         | 40, 69 and 109 km/h, at 2.7, 6.4 and 16.3 s                    |
| Braking from 100 km/h          | 2.75 s, 38.9 m                                                 |

It launches, shifts through four of its five gears and settles in fourth under the existing automatic-shift rule, as the
Wrangler does.

## Pictures

Its set, `mitsubishi-pajero-2600-1983`, is to be baked from K's model. In that model's axes (+x to the left, +y up, +z
forward, the origin on the road halfway between the axles) the wheels' centres are (±0.7, 0.362, 1.175) m front and
(±0.6875, 0.362, −1.175) m rear, their radius 0.362 and width 0.218, and the overhangs 685 mm front and 835 mm rear. The
model has no spare wheel or carrier, wipers or fuel flap (K).

The model has one key color, A, the body. K has not chosen the colors; one livery stands until then, named after the
white of C, its value provisional and not measured from a paint sample:

| Palette       | Name        | A, the body   |
| ------------- | ----------- | ------------- |
| `polar-white` | POLAR WHITE | 236, 236, 232 |

## Not read

No axle loads, idle speed, redline, Cd, frontal area, valve timing or exhaust drawing was read, and no acceleration test
of the car. For K ([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates above, the colors, and the
series it joins.
