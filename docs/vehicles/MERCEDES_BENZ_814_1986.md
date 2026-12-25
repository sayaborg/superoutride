# Mercedes-Benz 814 of 1986

OUTRUN's roads are European, and K takes a European van truck for their traffic, the Mercedes-Benz of the light class
LN2 (K, 2026-12-26); nothing here claims the original says so. `MERCEDES_BENZ_814_1986` is the 814 of the first series
(1984 to 1988) in its European specification: the 7.49 t cab-over on the 3,700 mm wheelbase with the day cab, the OM 366
naturally aspirated diesel inline six, a five-speed manual with a direct top, and a van body 5.0 m long. Its engine is
shown as `I6`, its identifier as `LN2` and its name as `814`. FREE PLAY's classes offer it through catalog membership,
as every vehicle. Its numbers follow the [road cars' conventions](README.md#road-cars); the estimates among them add no
formula or rule and no exception for this truck. Its selection order is 69.

The 814 is the light class's most common model (D). No factory data sheet or drawing of it was read. The sources, read
2026-12-26 as text, are:

- **C1**, Commercial Motor's road test of the 814, 6 October 1984, a contemporary source; its panel of figures was not
  readable
  ([archive.commercialmotor.com](https://archive.commercialmotor.com/article/6th-october-1984/144/road-test-mercedes-814-it-would-be-difficult-to-co));
- **C2**, Commercial Motor's review of 7.5-tonne trucks, 20 October 1984, a contemporary source
  ([archive.commercialmotor.com](https://archive.commercialmotor.com/article/20th-october-1984/67/review-of-the-light-brigade));
- **C3**, Commercial Motor on the used 814, 26 September 1996, of the later truck
  ([archive.commercialmotor.com](https://archive.commercialmotor.com/article/26th-september-1996/115/the-mercedes-benz-814-is-the-archetypal-german-veh));
- **D**, Daimler Truck's press release of the light class's forty years
  ([daimlertruck.com](https://www.daimlertruck.com/newsroom/pressemitteilung/vierzig-jahre-leichte-klasse-der-mercedes-benz-ln2-52687596));
- **E**, Barrington Diesel Club's OM366N figures, **secondary**
  ([barringtondieselclub.co.za](https://barringtondieselclub.co.za/mercedes/366.html));
- **G**, 7globetrotters' table of the gearbox G3/60-5/7.5's ratios, **secondary**
  ([7globetrotters.de](https://7globetrotters.de/mercedes-t2ln1-technische-daten));
- **L**, Legends of Trucking's page of the LN2, **secondary**
  ([legends-of-trucking.de](http://www.legends-of-trucking.de/model/49/leichte-lkw-der-baureihe-ln-2));
- **B**, a table of the Brazilian 914 C, a later truck, **secondary**
  ([guiadotrc.com.br](https://guiadotrc.com.br/pagina/familia-de-caminhoes-mercedes-benz/14));
- **S**, a dealer's listing of an 814 of 1997 on the 4,900 mm wheelbase, **secondary**
  ([strucks.eu](https://www.strucks.eu/en/stock/mercedes-benz-814-machine-transporter-truck-25522)).

| Item                 | Source                                                                                                                     | Authored `MERCEDES_BENZ_814_1986`                                                                                           | Class                 |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Wheelbase            | 3,150, 3,700, 4,250 or 4,900 mm (L); 3,700 mm (C2, C3)                                                                     | **3.7 m**                                                                                                                   | source                |
| Length               | A body of 5,000 mm on 3,700 mm (B); 8.95 m over a platform of 7.10 m (S), so 1.85 m before the body                        | **6.85 m**: 1.85 + 5.0                                                                                                      | secondary, calculated |
| Width                | —                                                                                                                          | **2.44 m**, the van body's, the F-700's 96 in                                                                               | estimate              |
| Height               | Frame 840 mm; a laden dropside's deck 981 mm up (C1)                                                                       | **3.3 m**: a van body 2.32 m high standing 0.98 m up                                                                        | source, estimate      |
| Tracks               | —                                                                                                                          | 1.88 m front; 1.7 m rear, between the paired wheels' centres                                                                | estimate              |
| Mass                 | GVW 7,490 kg; a chassis and cab of the longest wheelbase 3,135 kg, about 3,000 kg of payload with a box and tail lift (C3) | **4,275 kg**: 4,200 without a tail lift + the 75 kg driver                                                                  | estimate              |
| Axles                | —                                                                                                                          | **1.776 / 1.924 m** from the CG: a rear share of 0.48                                                                       | estimate              |
| Engine               | OM 366, 97.5 × 133 mm, 17.25:1 (E)                                                                                         | 5,958 cc, `cycle` 4, 17.25                                                                                                  | secondary             |
| Power, torque        | 100 kW (136 PS) at 2,800 rpm, 402 N m at 1,400 (E; C1 and C2 agreeing on 1,400 and 100 kW)                                 | Point 3: 402 N m at 1,400; point 4: 341.046278 N m at 2,800 (100 kW)                                                        | source, secondary     |
| Curve's other points | —                                                                                                                          | 233.16 at 650 and 341.7 at 1,025 (0.58 and 0.85 of point 3's), 279.657948 at 3,050 (0.82 of 4's)                            | estimate              |
| Idle, redline        | —                                                                                                                          | **650** and **3,050 rpm**; the check holds ((1 − 0.82) × 2,800 / (3,050 − 2,800) = 2.02 ≥ 1)                                | estimate              |
| Transmission         | G3/60-5/7.5 (C1); 7.508 / 3.986 / 2.302 / 1.387 / 1.000 (G); axle 3.636 (C2)                                               | As G; final **3.636**                                                                                                       | source, secondary     |
| Tires                | 215/75 R 17.5 (C3, L)                                                                                                      | Radii **0.3835 m**, the nominal; inertias `25r²` / `27r²` = 3.677 / 3.971                                                   | source, estimate      |
| Drag                 | Top speed about 70 mph (C2)                                                                                                | `q = 0.5 × 1.225 × 0.66 × 6.05 m²` = **2.4457 kg/m**; Cd chosen to agree with C2's speed, the area an estimate              | estimate              |
| CG height            | —                                                                                                                          | **1.1 m**                                                                                                                   | estimate              |
| Inertias             | —                                                                                                                          | Box estimates 18,837 / 20,596 kg m²                                                                                         | calculated            |
| Brakes               | —                                                                                                                          | 4,275 × 11.5 m/s², 65:35, × 0.3835 m, to 25 N m: 12,250 / 6,600 N m                                                         | game design           |
| Suspension           | —                                                                                                                          | 1.5 Hz, 0.4, 0.3 m                                                                                                          | game design           |
| Firing, valves       | —                                                                                                                          | 1-5-3-6-2-4 by sixths; `valve` **0.037 m**, `open` 0.3611, the Cargo CF6000's                                               | estimate              |
| `exhaust.diameter`   | —                                                                                                                          | **0.042 m**: the valve × 1.14                                                                                               | estimate              |
| `exhaust.tubes`      | —                                                                                                                          | A log manifold with its outlet at its middle, 0.30 / 0.18 / 0.06 m from a 120 mm bore spacing; one of **3.0 m** to the open | estimate              |

Its reach, half the diagonal of its length and width, is 3.64 m, under the 4 m limit.

## In the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire, and
  its paired rear wheels add nothing to the wheels' inertia.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](../specifications/audio.md#observations-and-engine-sounds)): nothing of a diesel's own sound is made, as the
  Cargo CF6000's. The loudness measurement runs it to −40.1 LUFS, not heard.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts. The drag alone was chosen, for C2's top
speed:

| Measure                        | Measured                                            |
| ------------------------------ | --------------------------------------------------- |
| 0–100 km/h                     | 43.7 s                                              |
| 0–400 m, 0–1,000 m             | 24.0 s, 46.7 s (between 1 s samples)                |
| Speed after 240 s              | 111.0 km/h in fifth at 2,800 rpm, below the redline |
| Redline speeds, first to fifth | 16, 30, 53, 87, 121 km/h                            |
| Shifts                         | 16, 31, 53 and 87 km/h, at 1.2, 2.8, 7.5 and 24.6 s |
| Braking from 100 km/h          | 2.58 s, 36.8 m                                      |

## Pictures

Its set, `mercedes-benz-814-1986`, is to be baked from K's model, which is not made yet. In the model's axes (+x to the
left, +y up, +z forward, the origin on the road halfway between the axles) the front wheels' centres are (±0.94, 0.3835,
1.85) m and the rear pairs' (±0.85, 0.3835, −1.85) m, each pair's wheels 0.24 m apart, the tyres 0.215 m wide. The front
overhang is 1.25 m, an estimate, so the body runs from z 1.25 to −3.75 m.

Its colors are the F-700's and the Cargo CF6000's eight until K chooses, WHITE the default.

## Not read

No factory data sheet, drawing, axle load, track, width, front overhang, idle speed, redline, Cd or exhaust drawing was
read. For K ([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates above and the colors.
