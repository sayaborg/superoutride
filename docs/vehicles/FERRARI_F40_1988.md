# Ferrari F40 of 1988

K takes TURBO OUTRUN's car for the Ferrari F40 of 1988, European specification (K, 2026-11-19); nothing here claims the
original says so. `FERRARI_F40_1988` is an ordinary European road car of 1988 without catalyst, with left-hand drive,
the fixed ride height and the five-speed manual; it mends the earlier 1990 entry rather than adding a second F40. Its
numbers follow the [road cars' conventions](README.md#road-cars).

The source column is the stage auditor's reading (2026-11-19 and 2026-11-20) of the pages listed [below](#sources); the
PRs that wrote this page could not reach them, so none is marked as read here: their class is `source (auditor)`. K's
decisions are the year and market, the 1,235 kg base and the European gearing; the auditor's choice is the nominal wheel
radii.

| Item                 | Source (auditor's reading)                                                                        | Authored `FERRARI_F40_1988`                                                           | Class               |
| -------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------- |
| Gears                | 36/13, 31/18, 27/22, 26/27, 23/30 (FIA form B-293's standard set)                                 | 2.769 / 1.722 / 1.227 / 0.963 / 0.767, unchanged                                      | source (auditor)    |
| Final reduction      | constant pair 28/21; European differential 30/11 (the US car's is 29/10)                          | `(30/11) × (28/21)` = **3.636363636**; overall 10.069 / 6.262 / 4.463 / 3.501 / 2.787 | source (auditor), K |
| Mass                 | 1,235 kg for the 1988 car (a specification table; a US/European list gives 2,717 lb); not primary | **1,310 kg**: 1,235 + the 75 kg driver                                                | K, calculated       |
| Tyres                | 245/40 ZR17 front, 335/35 ZR17 rear                                                               | Nominal radii **0.314 / 0.333 m**; inertias `25r²` / `27r²` = 2.465 / 2.994 kg m²     | calculated          |
| Inertias             | —                                                                                                 | Box estimates **2,497 / 2,211 kg m²**                                                 | calculated          |
| Brakes               | —                                                                                                 | 1,310 × 11.5 m/s², 65:35, × the radii, to 25 N m: **3,075 / 1,750 N m**               | game design         |
| Redline              | the tachometer's red from 7,750 rpm (a secondary description)                                     | 7,750 rpm, unchanged                                                                  | source (auditor)    |
| Dimensions, engine   | Ferrari's model page (read for the earlier entry)                                                 | unchanged                                                                             | source verified     |
| Idle, CG, mass split | —                                                                                                 | 1,000 rpm, 0.44 m, 58% rear, unchanged; no source found                               | estimate            |

- The FIA form took effect in December 1989; the 1988 European owner's manual is not read. The 1,235 kg is not a
  primary figure, and whether it holds fuel is not known.
- The radii are the tyres' nominal ones, as for every car here. A road test's 43.5 km/h per 1,000 rpm in fifth implies a
  rolling radius of about 0.322 m, so the game's gearing is about 3.5% longer than the car's.
- Boost onset and lag are not represented; the torque curve is the steady full-throttle envelope, unchanged.

## Identity

| Identity              |                                                               |
| --------------------- | ------------------------------------------------------------- |
| Chosen specification  | 1988 European F40, non-catalyst, fixed ride height            |
| Engine / transmission | F120-family 2936.25 cc twin-turbo flat-plane V8; 5MT          |
| Appearance anchor     | Red, high fixed wing, round rear lamps, three exhaust outlets |

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not tuned to any real
figure:

| Measure                        | Measured                                                |
| ------------------------------ | ------------------------------------------------------- |
| 0–100 km/h, 0–200 km/h         | 3.10 s, 9.50 s                                          |
| 0–400 m, 0–1,000 m             | 10.9 s, 19.6 s (between 1 s samples)                    |
| Top speed                      | 332.6 km/h in fifth at 7,465 rpm, held by drag          |
| Redline speeds, first to fifth | 97, 155, 218, 278, 349 km/h                             |
| Shifts                         | 97, 156, 218 and 278 km/h, at 3.0, 6.0, 11.4 and 21.2 s |
| Braking from 100 km/h          | 2.55 s, 36.1 m                                          |

It launches, shifts through all five gears and restarts from rest (182 km/h 8 s after stopping).

## Sound

The engine sound's valve and firing, as the auditor read them:

| Part           | Written                                                                            | Class                        |
| -------------- | ---------------------------------------------------------------------------------- | ---------------------------- |
| Exhaust valves | Two of 26 mm a cylinder (FIA form): equal-area 36.8 mm; lift taken ≥ 6.5 mm        | source (auditor), calculated |
| Valve timing   | 54° BBDC / 10° ATDC at 0.5 mm, read as the Testarossa's: about 280°, `open` 0.3889 | source (auditor), calculated |
| Firing order   | 1-5-3-7-4-8-2-6, the banks alternating: phases unchanged                           | source (auditor)             |

## Values

The transfer reduction is folded into the one final-drive field: the European effective final reduction is
`(30/11)*(28/21)`. Its flat-plane banks alternate in the sound.

## Pictures

Its set, `ferrari-f40-1988`, is baked from K's model by the [Testarossa's recipe](TESTAROSSA.md#pictures) (K,
2026-11-19): the same steps (seven reds, three glass steps and four greys), light, reflections, glare, spacing, 64
directions and brake lamp colors, none moved for this car. What differs is the model's: the body's red (231, 10, 14) is
its one paint, within 8; the glass (10, 10, 12), within 4 and of roughness below 0.5, is the windscreen, the side
windows and the engine cover, black and glossy so that it mirrors the sky, with the cover's louvres kept in its shape;
the magenta (255, 0, 255) is the brake lamp, the red rings of all four tail lamps (about 35 to 71 mm from their
centres), their white cores left as the model came and so greys. The real car's outer lamps are amber indicators;
indicators are not drawn, so all four are brake lamps (K). The rear mesh panel is one flat face whose picture of the
engine and silencer behind it is darkened, a grey. The model holds its roughness, 0.10 on the red, the glass and the
brake lamp and 0.90 on the other dark parts, and its occlusion, made as the Testarossa model's. Its four wheels are spun
as the model's `extras` give them, on the real car's tracks: centres (±0.797, 0.314, 1.2393) m front, radius 0.314,
width 0.245 (245/40 ZR 17), and (±0.803, 0.333, −1.2393) m rear, radius 0.333, width 0.335 (335/35 ZR 17); both rims are
17-inch, 0.2335, as the model gives them rather than 0.72 of the radii. The model's wheelbase is 2,479 mm against the
car's 2,450 mm, which its driving uses (K, 2026-11-19).

Its one livery is `rosso-corsa`, ROSSO CORSA, (231, 10, 14), the model's own; the four game colors of its earlier,
drawn set are gone (K, 2026-11-19). The model is K's `ferrari-f40-1988.glb` (SHA-256 `1d15daa6…`), kept on K's
branch `codex/f40-1988-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.314, 1.2393).

## Sources

The stage auditor's reading (2026-11-19 and 2026-11-20), not read for these PRs: [FIA homologation form
B-293](https://historicdb.fia.com/sites/default/files/car_attachment/1601077201/homologation_form_number_293_group_b.pdf),
[a US/European specification list](https://www.ferrarichat.com/forum/posts/139741571), and [a road test's figures as
quoted](https://www.gtplanet.net/forum/threads/difficult-car-ferrari-f40.310621/); the 1,235 kg is from a specification
table of the 1988 car (cars-data).

## Evidence

Read on 2026-10-23 but where an item says otherwise. Its source record is the [numeric ledger](FERRARI_F40_1988.csv):
for each numerical mechanics and sound input but the exhaust's diameter and tubes
([Audio](../specifications/audio.md#observations-and-engine-sounds)), its classification, source and basis.

- **Ferrari official model specification**, [F40](https://www.ferrari.com/en-EN/auto/f40): 351.5 kW at 7000, 577 Nm at
  4000, 2936.25 cc, 7.7:1, 1100 kg dry, with dimensions, tracks, wheelbase, tires and a 120 L tank. Unread F40 racing
  tables and a later owner's manual are not evidence for the selected 1988 non-catalyst road specification.
