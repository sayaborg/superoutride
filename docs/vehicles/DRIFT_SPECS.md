# The DRIFT SPECs

A DRIFT SPEC vehicle's mechanics are a tune of a vehicle's in the catalog ([Material, vehicle and driving
documents](../specifications/vehicle-physics.md#material-vehicle-and-driving-documents)), which gives its tire, wheel
slip protection, rear brake, final drive and torque curve and takes the rest from its base (K, 2026-12-18):
`Z31_DRIFT_TUNED` from `NISSAN_300ZX_TURBO_1987`, `A70_DRIFT_TUNED` from `TOYOTA_SUPRA_TURBO_1987` and
`FC3S_DRIFT_TUNED` from `RX_7_TURBO_II_1987` (K, 2026-12-19); and, for SUNDAY DRIVERS' traffic, each of OUTRUN's lane
traffic tuned on its own (K, 2026-12-20): `BEETLE_DRIFT_TUNED`, `C3_DRIFT_TUNED`, `CARGO_DRIFT_TUNED`,
`E30_DRIFT_TUNED`, `SJ410_DRIFT_TUNED`, `W123_DRIFT_TUNED` and `MORRIS_DRIFT_TUNED` from `VOLKSWAGEN_BEETLE_1500_1968`,
`CORVETTE_C3_1970`, `FORD_CARGO_CF_6000_1986`, `BMW_325I_CONVERTIBLE_1986`, `SUZUKI_SJ410_PICKUP_1983`,
`MERCEDES_BENZ_240D_1977` and `MORRIS_850_1960`; and, for that traffic too, one as fast as the supercars it is among,
`TESTAROSSA_DRIFT_TUNED` from `TESTAROSSA` (K, 2026-12-29).

It keeps its base's body, gears, redline, pictures and engine sound, and gives `wheelSlip` with its drive side (TCS and
MSR) off and ABS on, a drift tire (but for [the Testarossa](#the-testarossa)), the same on both axles as today's competition drift cars run (G=1.1, C=33, so its
peak is at the slip 0.1 on unit grip, and SR=0.8; K, 2026-12-19; third gear's thrust, about 9.5 kN on A70, passes the
rear's peak of about 8.5 kN, so power holds a slide above 100 km/h), and a tuned engine of about twice its base's power
and torque.

The game's own grip of 2.5 was tried for pace (2026-12-20, torque and brakes raised with it) and withdrawn by K the same
day, show before pace: a drift is on show for the time it is held, and on TSUKUBA A70 slid past 15° for 24 s of a lap at
G=1.1, 17.5 s at 1.3, 12 s at 1.5, 6 s at 1.8 and 5 s at 2.5 (no drift there longer than 1.1 s, where at 1.1 each
hairpin is cleared sideways in 5.6 s); a sliding ratio of 0.6 at 2.5 slid 3 s.

The tunes are street builds of the stock engines on more boost (a larger turbocharger, intercooler, metal head gasket,
larger injectors and an engine computer for them): a healthy 7M-GTE so built holds about 450 hp
([drifted.com](https://www.drifted.com/7m-gte/)), so A70's is 460 hp (C 650 N m at 4,400, D 584.9 N m at 5,600). Z31's
matches it (K, 2026-12-19): 460 hp (C 680 N m at 4,400 rpm, D 630 N m at 5,200). The VG30ET's stock head holds 350–400
hp ([z31.com turbo FAQ](https://www.z31.com/faq/turbo.faq.shtml)), so Z31's build adds head work (ported head, stronger
valve springs). FC3S's 13B-T takes the common aftermarket kit, an HKS T04E turbocharger with a front-mount intercooler,
larger injectors and a fuel cut defender, which tops out around 400 hp ([Fast Car's FC tuning
guide](https://fastcar.co.uk/tuning/mazda-rx-7-fc-tuning-guide/)), so FC3S's is 400 hp at its base's D of 6,500 rpm (D
438.2 N m, C 480 N m at 4,300), about 2.2 times its base's 182 hp. A stays its base's (no boost at idle); B moves to
2,800 rpm for the larger turbocharger's later boost; E is its base's E/D ratio of D. SUNDAY DRIVERS' traffic is boosted
until it drifts: every point of its base's curve but A times one factor, so its peak power stays at its base's engine
speed: C3 3.2 (747 hp, a blown small block of the 750 hp a Greenwood C3 drifted at Daytona, [LSX
Magazine](https://www.lsxmag.com/?p=911928); K: "twice is not enough"), E30 2.1 (355 hp, a turbocharged M20), Beetle 5.4
(234 hp), SJ410 6.0 (266 hp), 240D 5.9 (380 hp) and the Cargo 6.7 (1,106 hp, a racing truck's 1,100 bhp, [Top
Gear](https://www.topgear.com/car-news/speed-week-2022/anatomy-1100bhp-racing-truck)): at about 2.5 times less power for
its weight than the A70's, a drift driver did not spin the rear wheels loose (Beetle at 130 hp drifted 26 m of TSUKUBA,
240D at 180 hp 29 m).

The front-driven 850 drifts on the handbrake, not on power, so it is boosted only to a 1275 Cooper S's power: 2.2 (75
hp); at 170 hp its front tires spent their grip on the drive alone and it ran wide into OUTRUN TRIAL A's roadside five
times, at 102 hp once. Three of them slid for about 1 % of a lap of OUTRUN TRIAL A as tuned so far and take what holds a
slide there (2026-12-21): the Beetle's handbrake, its rear brake, is raised by half (1,700 N m), as its base's could not
stop rear wheels carrying 58 % of the car (slid 4 s → 35 s of a lap; 1,300 N m 12 s, 2,250 N m 37 s); the SJ410 takes a
final drive reaching 220 km/h at the redline (3.599), its base's 6.5365 leaving it short of the speed a drift needs (9 s
→ 66 s, the lap 851 s → 726 s); the Cargo both, a final drive of 3.4 and a rear brake of 17,040 N m (9 s → 32.5 s, 843 s
→ 724 s). A70 with a rear brake 1.4 times its base's spun, so the others keep theirs.

## The Testarossa

K asked for a drift car as fast as the Testarossa and the F40, 800 PS on their own tire, sliding through its corners
(2026-12-29). So it gives no tire and runs on the game's (G=2.5, C=40, SR=1), on which only power breaks the rear loose:
its curve is its base's times 2.05 but for A, 800 PS (588 kW) at 6,300 rpm and 1,004.5 N m at 4,500. Koenig Specials sold such an
engine for this car in the 1980s, the flat twelve on two KKK turbochargers, 700 bhp and up to 1,000
([Supercar Nostalgia](https://supercarnostalgia.com/blog/koenig-ferrari-testarossa)). Its rear brake is its handbrake,
and its base's (3,000 N m) cannot stop its rear wheels on that tire: 7,970 N m is the grip times the rear axle's static
load times the wheel's radius, the least that does, as the Beetle's is on its own.

Alone at utilization 0.9 (2026-12-29), it runs OUTRUN A to E in about 469 s on average, the Testarossa in 468 s and the
F40 in 451 s: about 9 % slower than the Testarossa through the corners under 200 m of radius, it gains that back on the
straights. In those corners it slides past 10° for a fifth to a third of its time, at about 22°; the drift tire's cars do
for half and more. It spins once or more on most of these roads, nearly always where a crest unloads it. In SUNDAY
DRIVERS' traffic it runs at about 150 km/h, behind the slower cars, and slides 7 to 8 % of its time.
