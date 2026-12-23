# Mazda RX-7 Turbo II of 1987

K takes TOP SPEED's car for the Mazda RX-7 Turbo II of 1987 (K, 2026-11-19); nothing here claims the original says so.
`RX_7_TURBO_II_1987` is the 1987 model year's FC Series 4 Turbo II as sold in the US: left-hand drive, the 13B
two-rotor engine with an intercooled single turbocharger, a five-speed manual and rear drive. Its listing selects the
5MT, the hood scoop and the 16-inch wheels; its engine is shown as `R2T`, a two-rotor turbo. FREE PLAY's classes offer
it through catalog membership, as every vehicle, and TOP SPEED's series runs it as the player's car, alone (K,
2026-11-27). Its numbers follow the [road cars' conventions](README.md#road-cars).

The source column has two kinds of reading, both the stage auditor's on 2026-11-19, none made for the PRs that wrote
this page. Rows of class **source (T)** were read by the auditor in K's copy of Mazda's Turbo II training material
(`S4T2training.pdf`, 75 pages, not in the repository), on the pages given. Rows of class **source** are the auditor's
reading of the other pages listed [below](#sources), not read for these PRs. K's decisions are the width, the US mass
and length, and the power and torque anchors.

| Item                  | Source (auditor's reading)                                                                                         | Authored `RX_7_TURBO_II_1987`                                                            | Class                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ----------------------- |
| Length, width, height | 168.9 / 66.5 / 49.8 in (US); width 1,690 mm in other sources                                                       | **4.29 / 1.695 / 1.265 m**; the width is K's                                             | source, K               |
| Wheelbase             | 2,430 mm, 95.7 in (two sources agree)                                                                              | Axles **1.215 / 1.215 m** from the CG: 50:50 (a press description, not a primary source) | source, estimate        |
| Tracks                | 1,450 / 1,440 mm (two sources agree)                                                                               | 1.45 / 1.44 m                                                                            | source                  |
| Mass                  | 2,845 lb (1,290 kg) US Turbo curb; 2,851 lb elsewhere                                                              | **1,365 kg**: 1,290 + the 75 kg driver                                                   | source, calculated      |
| Engine                | 13B, two rotors, 2 × 654 cc; 8.5:1 (9.4 without turbo); 4 intake ports (6); idle 750 ± 25 rpm (pp. 1, 4B-3, 4B-45) | 1,308 cc, `cycle` 2 (below), 8.5, idle 750                                               | source (T)              |
| Power, torque         | 182 hp SAE net at 6,500 rpm; 183 lb-ft at 3,500 rpm (K's anchors)                                                  | Point 2: 248.114684 N m at 3,500; point 3: 199.385493 N m at 6,500 (135.7 kW)            | K, calculated           |
| Curve's other points  | —                                                                                                                  | 110 N m at 750, 180 at 2,000, 180 at 7,000 (power stays greatest at 6,500)               | estimate                |
| Redline               | —                                                                                                                  | **7,000 rpm**, the tachometer's red (K, 2026-11-20)                                      | game design             |
| Transmission          | 3.483, 2.015, 1.391, 1.000, 0.762; final 4.100, clutch-type LSD (two sources)                                      | As the source; the LSD is not represented                                                | source                  |
| Tires                 | 205/55VR16 on 16 × 7J, 632 mm outside diameter                                                                     | Radii 0.316 m; inertias `25r²` / `27r²` = 2.496 / 2.696 kg m²; the default tire          | source, calculated      |
| Drag                  | Cd 0.31 at launch (press); 0.29 is the aero package's and is not adopted                                           | `q = 0.5 × 1.225 × 0.31 × 1.79 m²` = **0.34 kg/m**; the frontal area is an estimate      | source, estimate        |
| CG height             | —                                                                                                                  | 0.48 m                                                                                   | estimate                |
| Inertias              | —                                                                                                                  | Box estimates **2,420 / 2,275 kg m²**                                                    | calculated              |
| Brakes                | —                                                                                                                  | 1,365 × 11.5 m/s², 65:35, × 0.316 m, to 25 N m: **3,225 / 1,725 N m**                    | game design             |
| Suspension            | —                                                                                                                  | 1.5 Hz, 0.4, 0.3 m                                                                       | game design             |
| Exhaust port          | Opens 75° BBDC, closes 48° ATDC (p. 1)                                                                             | `valve.open` 0.95 (below)                                                                | source (T), game design |

## In the current model

- K adopted this representation, the redline and the eight paints (K, 2026-11-20): no engine kind is added.
- An engine's `cycle` is 2 or 4, and friction is FMEP × displacement over 2π × the cycle's revolutions ([Vehicle
  physics](../specifications/vehicle-physics.md)). The 13B's two rotors burn twice in each output-shaft revolution and
  together discharge 1,308 cc in it, the same as a 1,308 cc two-stroke, so it is written as `cycle` 2; no third cycle is
  added.
- The sound fires twice in one revolution (`cycleRevolutions` 1, `firingPhases` [0, 0.5]), the interval of a
  four-stroke four; a rotor's three chambers firing over three revolutions are not represented. Each rotor's port is
  open 75 + 270 + 48 = 393 output-shaft degrees, more than the revolution, so `valve.open` is 0.95, near the format's
  limit below 1.
- Boost onset and lag, the LSD and the clutch are not represented, as for the other cars. The training material gives
  the greatest boost as 340 mmHg (13.4 inHg, about 45 kPa or 6.6 psi; p. 4B-45); it is not used. The training material
  gives neither the rev limit nor the redline.
- The twin-scroll turbine's switch (only the primary passage below 2,700 rpm, both above; p. 4B-17), the wastegate
  built into the turbocharger and the air-cooled intercooler under the hood scoop (pp. 4B-18, 4B-45) are not
  represented; the torque curve's point at 2,000 rpm (180 N m) stays an estimate.
- Its pictures are baked from K's model in eight 1987 paints ([Pictures](#pictures)); the
  model's wheelbase is 2,393 mm against the 2,430 mm its driving uses, a difference K allowed.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not tuned to the real
figures:

| Measure                        | Real car                                          | Measured                                                |
| ------------------------------ | ------------------------------------------------- | ------------------------------------------------------- |
| 0–60 mph                       | 6.7 s (claimed); 7.2 s (a period television test) | 6.13 s (100 km/h in 6.50 s)                             |
| Quarter mile                   | 15.2 to 15.3 s, about 91 mph                      | 14.80 s, 95.3 mph                                       |
| Top speed                      | 230 km/h (claimed)                                | 246 km/h in fifth at 6,490 rpm, held by drag            |
| Redline speeds, first to fifth | —                                                 | 58, 101, 146, 203, 267 km/h                             |
| Shifts                         | —                                                 | 59, 101, 146 and 203 km/h, at 2.9, 6.6, 13.2 and 30.3 s |
| Braking from 100 km/h          | —                                                 | 2.48 s, 35.1 m                                          |

It launches, shifts through all five gears and restarts from rest (112 km/h 8 s after stopping). It is quicker than
the real car's tests and its top speed is above the claim; the numbers are left as derived, not tuned to them.

## Pictures

Its set, `rx-7-turbo-ii-1987`, is baked from K's model by the [Testarossa's recipe](TESTAROSSA.md#pictures)
(K, 2026-11-19): the same steps (seven reds, three glass steps and four greys), light, reflections, glare, spacing, 64
directions and brake lamp colors, none moved for this car. What differs is the model's: the body's red (243, 7, 20) is
its one paint, within 8; the glass is (10, 10, 12), within 4 and of roughness below 0.5, while its other black parts
(trim, tyres, mirrors, underside) keep their own colors and are greys; the magenta (255, 0, 255) is the brake lamp, the
tail lamps' upper row, which K painted, the lower row (amber, white, red) as the model came. The model holds its
roughness, 0.10 on the red, the glass and the brake lamp and 0.90 on the other dark parts, and its occlusion, made as
the Testarossa model's. Its four wheels are spun as the model's `extras` give them: centres (±0.725, 0.316, 1.1964) m
front and (±0.72, 0.316, −1.1964) m rear, radius 0.316, width 0.205 (205/55 VR 16); the rims are 0.72 of the radius,
0.2275. The model was scaled along each axis to the car's length, width and height, so its wheelbase is 2,393 mm
against the car's 2,430 mm, which its driving uses (K allowed the difference, 2026-11-19).

Its eight liveries are Mazda's paints for the 1987 model year (K, 2026-11-20); the glass, the greys and the lamp are
every livery's. The first, the model's own and the default, is Sunrise Red; the eight base colors are K's
(2026-11-20). Whether all eight were offered on the Turbo II is not checked:

| Palette           | Name                    | Code | Base color    |
| ----------------- | ----------------------- | ---- | ------------- |
| `sunrise-red`     | SUNRISE RED             | RH   | 243, 7, 20    |
| `noble-white`     | NOBLE WHITE             | WY   | 238, 238, 232 |
| `brilliant-black` | BRILLIANT BLACK         | PZ   | 20, 20, 22    |
| `tornado-silver`  | TORNADO SILVER METALLIC | K8   | 150, 156, 162 |
| `arctic-silver`   | ARCTIC SILVER METALLIC  | J5   | 198, 202, 206 |
| `sapphire-blue`   | SAPPHIRE BLUE METALLIC  | 5A   | 28, 44, 96    |
| `royal-maroon`    | ROYAL MAROON METALLIC   | 3A   | 88, 20, 36    |
| `satin-gold`      | SATIN GOLD METALLIC     | 1A   | 176, 152, 104 |

The model is K's `mazda-rx7-turbo2-1987.glb` (SHA-256 `58939096…`), kept on K's branch
`codex/rx7-turbo2-1987-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.316, 1.1964).

## Sources

[Mazda's Turbo II training material](http://foxed.ca/rx7manual/manuals/S4T2training.pdf): K's copy, 75 pages, read
by the stage auditor (2026-11-19) on the pages cited above; it is not in the repository. It gives no power, torque or
torque curve, redline or rev limit, gear ratios, mass, dimensions, tires, or port areas.

The stage auditor's other starting points (2026-11-19), not read for these PRs: [1987 North American
specifications](https://www.automobile-catalog.com/car/1987/1639295/mazda_rx-7_turbo_ii.html), [a transcription of the
US specifications and ratios](https://www.rotarycarclub.com/rotary_forum/showthread.php?p=44127), [the launch drag
coefficient](https://features.csmonitor.com/1985/1107/hmazda.html) and [1987 Mazda paint
codes](https://paintref.com/cgi-bin/colorcodedisplay.cgi?manuf=Mazda&model=&year=1987).
