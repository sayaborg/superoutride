# Ferrari 640 of 1989

`FERRARI_640` is Nigel Mansell's F1-89, one authored configuration. The [racing vehicles'
conventions](README.md#racing-vehicles) hold for it.

| Identity                            |                                                                                                                                   |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Fixed identity and body             | 1989 Nigel Mansell #27, Belgian GP later high-airbox body; **dry practice setup**, not the wet race tires in the reference photos |
| Dry setup and historic transmission | Slicks; carbon discs; seven electrohydraulic semi-automatic forward gears, steering-wheel commands; no DCT                        |
| Fixed test mass                     | 505 kg manufacturer “with liquids” + 30 fuel + 80 driver/equipment = **615 kg**                                                   |

## Engine and chassis

| Item                           | F1-89 / 640                                                         |
| ------------------------------ | ------------------------------------------------------------------- |
| Cycle / layout                 | 4-stroke, 65° V12 NA                                                |
| Bore × stroke                  | 84 × 52.6 mm reported; nominal 3497.96 cc                           |
| Intake / exhaust control       | Weber-Marelli injection, five valves/cylinder                       |
| Crank / timing                 | Evenly spaced V12 acoustic events; cylinder firing order unverified |
| Compression                    | Verified 11.5:1 geometric                                           |
| Clutch / differential          | Manufacturer multi-plate clutch; differential setting unverified    |
| Suspension                     | Double wishbone/inboard spring-damper approximation                 |
| Tire outside radii, front/rear | 0.3175 / 0.3302 m, nominal 25/26 inches × 0.0254 / 2                |

Ferrari's 505 kg already includes operating liquids: no extra coolant or oil is added. Treating it as excluding the
selected fuel and driver is an **assumption**, because the source does not resolve their inclusion. Its final ratio is
4.0. Shift interruption and clutch transients are outside the scope.

## On the flat

Measured when it was added ([validation](validation/racing-vehicles/README.md)), through the solver of that time:

| Terminal km/h | Gear / RPM at 240 s | 0–100 / 0–200 s | Stop from terminal: seconds / metres | Restart km/h |
| ------------- | ------------------- | --------------- | ------------------------------------ | ------------ |
| 317.310       | 7 / 12604.7         | 3.700 / 7.300   | 5.417 / 226.19                       | 215.69       |

## Pictures

Drawn from its shape recipe ([Shape solids](../specifications/image-assets.md#shape-solids)), provisional: the shape is
a visual estimate, not a dimensioned historic drawing ([pictures of the racing vehicles](README.md#racing-vehicles)).

## Evidence

Its source record is the [numeric ledger](FERRARI_640.csv): for each numeric mechanics and sound field but the exhaust's
diameter and tubes ([Audio](../specifications/audio.md#observations-and-engine-sounds)), its original value and unit,
source section, selected condition, conversion, confidence and uncertainty. Read on 2026-10-22:

| Reference                                                                                                                                                                                      | Observed evidence and limit                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Ferrari F1-89](https://www.ferrari.com/en-EN/formula1/f1-89), Technical Specifications                                                                                                        | Tipo 035/5, **3497.96 cc, 65° V12, 84 × 52.6 mm, 11.5:1, 441 kW (600 hp) at 12,500**, five valves, injection, dry sump, multi-plate clutch, seven electrohydraulic forward gears plus reverse, 505 kg “with liquids”, 192 L; tires 25.0-10.0-13 / 26.0-15.0-13. Use unambiguous **441 kW**, not an assumed meaning of hp. |
| [Ferrari, Mansell's gears](https://www.ferrari.com/en-GW/history/moments/1989/mansells-gears/more)                                                                                             | Right upshift / left downshift and conventional electrohydraulic gearbox. Its 600 bhp / 12,000 rpm differs from the technical page; preserve the conflict. The hero photo has a later high airbox despite the Brazil subject. A separate photo shows the 1979 312T3 experiment and is not a 640 reference.                |
| [Mansell, 1989 Belgian GP 1](https://commons.wikimedia.org/wiki/File:Nigel_Mansell_1989_Belgian_GP_1.jpg), [GP 2](https://commons.wikimedia.org/wiki/File:Nigel_Mansell_1989_Belgian_GP_2.jpg) | Later high airbox, red body, black wings, white #27, red/white/blue helmet. Photographs show **wet** tires/road; body reference only. The authored dry tires and wing/gear setup are estimates, not a claimed wet race replication. No 639 prototype or 1990 641 shape is used.                                           |
