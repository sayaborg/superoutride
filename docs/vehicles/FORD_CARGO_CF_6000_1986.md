# Ford Cargo CF6000 of 1986

K takes a cab-over van truck for OUT RUN's and TURBO OUTRUN's traffic, the Ford Cargo CF6000 of 1986 (K, 2026-11-30);
nothing here claims either original says so. `FORD_CARGO_CF_6000_1986` is the 1986 US Cargo CF6000 on the 153 in
wheelbase, the shortest of the three, with Ford's 6.6 L turbocharged direct-injection diesel inline six, a five-speed
manual with a direct top and a single-speed 4.88 axle, and a 16 ft × 96 in Morgan dry van body, the F-700's of 1980
lengthened by 2 ft. Its listing selects the 6.6L turbo diesel, the 153 in / 5MT and the 16 ft van body; its engine is
shown as `I6`, its name as `Cargo CF6000`. FREE PLAY's classes offer it through catalog membership, as every vehicle.
Its numbers follow the [road cars' conventions](README.md#road-cars); the estimates among
them add no formula or rule and no exception for this truck.

The source column is the stage auditor's reading (2026-11-30) of Ford's 1986 Cargo catalogue (**C**,
[PDF](https://xr793.com/wp-content/uploads/2022/09/1986-Ford-Cargo-Trucks.pdf)), not read for the PR that wrote this
page. No CF6000 with a 16 ft body was found on record (a 20 ft one of 1986 and of 1988 were, in secondary sources), nor
whether Morgan sold a 16 ft × 96 in body in 1986; K took a real CF6000 with a real 16 ft body. A 20 ft or 18 ft body
would put the truck's reach, half the diagonal of its length and painted width, over the 4 m limit; this one's is 3.874
m.

| Item                  | Source (auditor's reading)                                                                            | Authored `FORD_CARGO_CF_6000_1986`                                                                                              | Class              |
| --------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Length, width, height | Wheelbase 153 in (3,886 mm); bumper to front axle 52.7 in (BBC 82.7 less 30) (C); the box an estimate | **7.306 / 2.581 / 3.414 m**, the model measured; the width its widest painted part, the cab (2.718 m with the mirrors)          | source, calculated |
| Tracks                | Front 80.4 in (2,042 mm) (C)                                                                          | 2.042 / 1.872 m: the front as C, the rear the model's paired wheels' centre                                                     | source, calculated |
| Mass                  | GVW 26,500 lb (C); no empty weight found                                                              | **5,425 kg**: the chassis, the box and the driver                                                                               | estimate           |
| Axles                 | —                                                                                                     | 2.0208 / 1.8654 m from the CG, the model measured                                                                               | estimate           |
| Engine                | 6.6 L (401 cu in) turbo diesel six, 4.4 × 4.4 in, 17.0:1, governed at 2,600 rpm (C)                   | 6,578 cc, `cycle` 4, 17.0; idle **700** and redline **2,850 rpm**, above the governor                                           | source, estimate   |
| Power, torque         | 165 bhp gross at 2,600, 388 lb-ft at 1,600, 49 states (C)                                             | Point 3: 526.057364 N m at 1,600; point 4: 451.903855 N m at 2,600 (165 bhp)                                                    | source             |
| Curve's other points  | —                                                                                                     | 305.113271 at 700 and 447.148759 at 1,150 (0.58 and 0.85 of point 3's), 370.561161 at 2,850 (0.82 of 4's)                       | estimate           |
| Transmission          | Five-speed manual, direct top; axle 4.88, the CF6000's standard (C); ratios not given                 | **6.99 / 4.09 / 2.24 / 1.47 / 1.00**, the F-700's (the Clark five-speed's not read); final 4.88                                 | estimate, source   |
| Tires                 | 10R22.5 (C)                                                                                           | Radii 0.488 m (1.019 m across, an estimate, less the F-150's share of squash); inertias `25r²` / `27r²` = 5.954 / 6.43          | source, estimate   |
| Drag                  | —                                                                                                     | `q = 0.5 × 1.225 × 0.8 × 6.25 m²` = **3.0625 kg/m**, the F-700's                                                                | estimate           |
| CG height             | —                                                                                                     | 1.25 m, the F-700's                                                                                                             | estimate           |
| Inertias              | —                                                                                                     | Box estimates 27,143 / 29,400 kg m²                                                                                             | calculated         |
| Brakes                | —                                                                                                     | 5,425 × 11.5 m/s², 65:35, × 0.488 m, to 25 N m: 19,800 / 10,650 N m                                                             | game design        |
| Suspension            | —                                                                                                     | 1.5 Hz, 0.4, 0.3 m                                                                                                              | game design        |
| Firing                | An inline six, 1-5-3-6-2-4                                                                            | `firingPhases` by sixths                                                                                                        | estimate           |
| `exhaust.valve`       | —                                                                                                     | **0.041 m**, `open` 0.3611 (260 / 720)                                                                                          | estimate           |
| `exhaust.diameter`    | —                                                                                                     | **0.047 m**: the valve × 1.14                                                                                                   | estimate           |
| `exhaust.tubes`       | No drawing read                                                                                       | A log manifold to the turbocharger at its middle, 0.34 / 0.21 / 0.07 m from a 137 mm bore spacing; one of **3.5 m** to the open | estimate           |

## In the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
  OUT RUN's traffic at 90 km/h runs it in fifth at about 2,390 rpm.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](../specifications/audio.md#observations-and-engine-sounds)): it sounds as a petrol inline six; the kernel has
  no form for a diesel's combustion or a turbine, and none is added. The loudness measurement runs it to −45.6 LUFS, not
  heard.
- Its pictures are baked from K's model in the F-700's eight colors, WHITE the default, the SUPER OUTRIDE logo in the
  keys' colors, at a spacing of 0.004 m.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not compared with the real
truck's figures and not tuned:

| Measure                        | Measured                                            |
| ------------------------------ | --------------------------------------------------- |
| 0–100 km/h                     | 41.0 s (60 mph in 35.6 s)                           |
| 0–400 m, 0–1,000 m             | 24.0 s, 46.6 s (between 1 s samples)                |
| Speed after 240 s              | 106.2 km/h in fifth at 2,825 rpm, below the redline |
| Redline speeds, first to fifth | 15, 26, 48, 73, 107 km/h                            |
| Shifts                         | 16, 26, 48 and 73 km/h, at 1.1, 2.2, 6.2 and 15.1 s |
| Braking from 100 km/h          | 2.55 s, 36.4 m                                      |

It launches, shifts through all five gears and restarts from rest (54 km/h 8 s after stopping).

## Pictures

Its set, `ford-cargo-cf-6000-1986`, is baked from K's model of the 1986 US Ford Cargo CF6000, a cab-over on the 153 in
wheelbase with a 16 ft × 96 in dry van body, by the [F-700's recipe](FORD_F_700_1980.md#pictures) (K, 2026-11-30): the
same light, reflections, glare, glass key, four key colors with their ramps (three steps of red, two of blue, one of
yellow and three of white, two glass steps and three greys), spacing (0.004 m), 64 directions, brake lamp colors and
eight liveries, none moved for this truck. The red (231, 10, 14) is the cab and the rear bumper; the blue (24, 40, 130)
and the yellow (245, 180, 20) are the SUPER OUTRIDE logo on the box's sides and the markers; the white (236, 236, 232)
is the box. The logo is painted in the keys, so a livery recolors it with the rest (K). The magenta (255, 0, 255) is the
brake lamp: the two lamps low on the box's rear (the stage auditor's choice; K may paint them).

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.9431 and −1.9431, Ford's 153 in wheelbase). It is 7,305.9 mm long, 3,413.6 mm high to the roof's corner
fittings (3,370 mm to the roof), 2,581 mm across its widest painted part, the cab, and 2,717.8 mm across the mirrors;
the front overhang is 1,338.6 mm. The box is 5,020 × 2,438 × 2,169 mm and stands 1,201 mm up, the F-700's box
lengthened by 2 ft (an estimate of its outer length). Its tyres are 10R22.5, round, the centres 0.5095 m up (1.019 m
across, an estimate), the lowest points −0.2 to +0.6 mm from the road. Its six wheels are spun: (1.0233, 0.5095,
1.9431) and (−1.0189, 0.5095, 1.9431) front, 0.3083 and 0.2972 wide; (0.7839, …) and (−0.7903, …) inner and (1.084, …)
and (−1.0851, …) outer at z −1.9431, 0.2843 and 0.2738 wide; radius 0.5095, the rims 0.3 (an estimate). Its front track
measures 2.0422 m and its rear duals' centres 1.8679 m.

Its eight colors are the F-700's, the same keys, names and base colors, `white` the model's own and the listing's
default. The model is K's `ford-cargo-cf-6000-1986.glb` (SHA-256 `dbd51a68…`), kept on K's branch
`codex/ford-cargo-cf-6000-1986-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.5095,
1.9431).

## Sources

The stage auditor's reading (2026-11-30), not read for these PRs: Ford's 1986 Cargo catalogue, secondary records of a
1986 and a 1988 CF6000 with 20 ft bodies, and Morgan's present dry van bodies. No Ford source for the gear ratios, the
empty weight or the exhaust, and no valve data, was read. Not decided, for K
([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates above.
