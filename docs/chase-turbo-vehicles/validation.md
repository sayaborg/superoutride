# Measured validation

A record, not a current figure: the ten vehicles' observations as last made, with the Corvette C4 of 1984's fourth gear (Stage C4O), through the solver of that time and the fixed conditions embedded in [measurements.json](measurements.json). `npm run chase-turbo-validation` observes them today into `dist/chase-turbo-validation/`.
They are game outcomes from provisional vehicle data, not measured performance of real examples. The acceleration run lasts 240 s; its final speed is not asserted as an equilibrium unless the final samples support that conclusion.

| Vehicle                    | 0–100 s |     0–200 s | Final km/h | Final gear | 100–0 m | 100–0 s |
| -------------------------- | ------: | ----------: | ---------: | ---------: | ------: | ------: |
| PORSCHE_928_S4_1987        |    5.62 |       19.52 |      270.8 |          5 |   35.54 |    2.52 |
| TURBO_ESPRIT_1984          |    5.70 |       24.02 |      241.5 |          5 |   36.33 |    2.58 |
| COUNTACH_5000_QV_1985      |    4.15 |       13.25 |      284.5 |          5 |   35.58 |    2.52 |
| 911_TURBO_3_3_1986         |    4.70 |       17.13 |      265.0 |          4 |   35.94 |    2.55 |
| FERRARI_GTO_1984           |    3.57 |       11.77 |      301.2 |          5 |   36.12 |    2.55 |
| FERRARI_F40_1988           |    3.10 |        9.50 |      332.6 |          5 |   36.09 |    2.55 |
| PORSCHE_959_1987           |    3.75 |       12.45 |      320.2 |          6 |   36.06 |    2.57 |
| CORVETTE_C4_1984           |    6.73 |       29.00 |      236.5 |          5 |   35.16 |    2.50 |
| CHEVROLET_NOVA_1975        |   10.25 | not reached |      185.2 |          3 |   35.00 |    2.48 |
| CHEVROLET_NOVA_POLICE_1975 |   10.25 | not reached |      185.2 |          3 |   35.00 |    2.48 |

All ten stopped both after the acceleration run and from a fresh rolling 100 km/h state, restarted, and produced lateral acceleration in both directions without non-finite state. Reaction time is excluded.

The C4's fifth gear is its fourth with overdrive, `o`, which in the car does not engage at full throttle; see the [owning ledger](../chase-turbo-vehicles.md).

Acceleration differs from period road tests because mass, curve shape, tires and drag are partly estimated and the game uses shared launch assistance and instantaneous shifts. Published 0–100 times were not used to tune hidden per-car multipliers.

Reproduction commands and source limitations are in the [owning ledger](../chase-turbo-vehicles.md).
