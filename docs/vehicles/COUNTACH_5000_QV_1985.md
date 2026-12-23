# Lamborghini Countach 5000 QV of 1985

K takes the car chased in CHASE H.Q.'s second stage for the Lamborghini Countach 5000 QV of 1985, Europe
(K, 2026-11-23); nothing here claims the original says so. The 1985 is K's choice (2026-11-22). Its numbers follow
the [road cars' conventions](README.md#road-cars).

| Identity              |                                                                      |
| --------------------- | -------------------------------------------------------------------- |
| Chosen specification  | 1985 European carburetted 5000 Quattrovalvole                        |
| Engine / transmission | 5167 cc DOHC 48-valve V12; 5MT                                       |
| Appearance anchor     | Yellow, rear wing and wide rear tires; not the 25th Anniversary body |

## Values

Its mass before the driver is 1,490 kg and its ratios are the period catalogue's. Its drag includes the chosen wing
configuration. Its pictures are baked from K's model in its four real colors, GIALLO FLY the default. Its valve's
opening and diameter are estimates; its V12's banks alternate in the sound.

## On the flat

Measured with the ten arcade selections ([validation](validation/road-cars/README.md)), through the solver of that time:

| 0–100 s | 0–200 s | Final km/h | Final gear | 100–0 m | 100–0 s |
| ------- | ------- | ---------- | ---------- | ------- | ------- |
| 4.15    | 13.25   | 284.5      | 5          | 35.58   | 2.52    |

## Pictures

Its set, `countach-5000-qv-1985`, is baked from K's model of the European car by the [RX-7's
recipe](RX_7_TURBO_II_1987.md#pictures) (K, 2026-11-23): the same steps (seven paint steps, three glass steps and four
greys), light, reflections, glare, spacing, 64 directions and brake lamp colors, none moved for this car. What differs
is the model's: the body's red (231, 10, 14) is its one paint, within 8, on the body, the over-fenders, the front
spoiler, the rear wing and its legs, the airbox and its top, the engine cover and the panel between the tail lamps; the
glass is (10, 10, 12), within 4 and of roughness below 0.5, nine panes (the windscreen, each door's upper and lower, the
two front quarter lights and the two rear quarters); the magenta (255, 0, 255) is the brake lamp, one section of each
tail lamp, which K painted, the other sections (red, amber and white) as the model came. Every black part is matt, (22,
22, 24) of roughness 0.90, which K painted: the window frames and pillars, the mirrors, the rear deck's louvres, the
airbox's mouths, the depths of the side NACA ducts, the front grille, the rear panel round the number plate and the
silencers, and the running gear seen low at the rear; it is a grey, never glass, and there is no glossy black. The rear
badge's white letters keep the model's color, the panel round them the body's. The model holds its roughness, 0.10 on
the red, the glass and the brake lamp and 0.90 on the other dark parts, and its occlusion, made as the 928 S4 model's
is. Its four wheels are spun as the model's `extras` give them: centres (±0.768, 0.303, 1.225) m front and (±0.803,
0.31125, −1.225) m rear, radii 0.303 and 0.31125, widths 0.225 and 0.345 (225/50 VR 15 and 345/35 VR 15); the rims are
0.208, the 15-inch rim's radius and the 928 S4's 0.0175 of edge (the stage auditor's). The model is fitted to the car's
definition: 4,140 mm long to the body's tail under the wing (4,244 mm with the wing, which overhangs it by 104 mm),
2,000 mm wide at the rear fenders (2,027 mm across the mirrors; 1,856 mm at the doors and 1,892 mm at the front fenders,
as K's model is) and 1,070 mm high to the roof (1,160 mm to the wing's top), on its 2,450 mm wheelbase and 1,536 / 1,606
mm tracks; its plan is scaled to the body's length, its width by 1.049 and its height by 0.962 of that. The wheels drawn
are the tires' nominal size, not the 0.288 and 0.305 m its driving uses. K removed a thin diagonal bar outside each rear
quarter window, which the car does not have; where it met the roof's corner and before the airbox, each side keeps a
small seam of about 5 cm.

Its four liveries are its real colors by their full names (K, 2026-11-23; the keys and base colors are the stage
auditor's, provisional, not measured from paint samples), the model's red first:

| Palette            | Name             | Code          | Base color    |
| ------------------ | ---------------- | ------------- | ------------- |
| `rosso-siviglia`   | ROSSO SIVIGLIA   | PPG 2.464.022 | 231, 10, 14   |
| `giallo-fly`       | GIALLO FLY       |               | 255, 226, 56  |
| `bianco-polo-park` | BIANCO POLO PARK | PPG 2.461.025 | 238, 238, 232 |
| `nero-tenebre`     | NERO TENEBRE     | PPG 2.467.026 | 18, 18, 20    |

The listing's default is `giallo-fly`, a bright yellow (K, 2026-11-23); its four game colors are gone. The model is K's
`countach-5000-qv-1985.glb` (SHA-256 `a21ffd16…`), kept on K's branch `codex/countach-5000-qv-1985-glb-source`, never
on main; it has no wheel nodes, and its front hub is (0, 0.303, 1.225).

## Evidence

Read on 2026-10-23 but where an item says otherwise. Its source record is the [numeric
ledger](COUNTACH_5000_QV_1985.csv): for each numerical mechanics and sound input but the exhaust's diameter and tubes
([Audio](../specifications/audio.md#observations-and-engine-sounds)), its classification, source and basis.

- [Secondary model history](https://en.wikipedia.org/wiki/Lamborghini_Countach): the engine family and the headline
  anchors, their exact-year application provisional where the numeric ledger notes it. The QV's carburetted 455 PS is
  distinct from the US injected 420 hp. Conflicting secondary pages mix incompatible bore, gearbox, power-unit and
  performance figures; they are not blanket authorities for this data.

- **Countach 5000 QV of 1985** (MF-5, 2026-11-22). K's note of the period catalogue gives the gears
  2.232/1.625/1.088/0.858/0.707 and final 4.091 (45/11); two specification pages agree
  ([tripod](https://lamborghinicars.tripod.com/countachlp500qv.html),
  [supercars.net](https://www.supercars.net/blog/1985%E2%86%921988-lamborghini-countach-lp5000-qv/)). Dimensions,
  overhangs and weight split ([lambocars](https://www.lambocars.com/countach-lp500-quattrovalvole-specs-performance/)):
  the catalogue and several sources give a 2,500 mm wheelbase, but their overhangs (933 and 757 mm) and length
  (4,140 mm) give 2,450 mm, which stays. No redline source was found (an ignition box's 7,800 rpm limit on a forum and
  the catalogue's top speed in fifth at 7,300 rpm); 7,500 rpm stays. The sound's valve sources: the
  valve sizes ([supercarnostalgia](https://supercarnostalgia.com/blog/lamborghini-countach-quattrovalvole)), the cam's
  lift and duration ([Web Cam](https://www.webcamshafts.com/pages_vehicles/automobile/lamborghini/2663.html)) and the
  cam timing and clearance on a forum
  ([thread](https://www.lamborghinichat.com/forum/threads/countach-technical-thread-questions.402160/page-13)).

- **Countach 5000 QV of 1985's colors** (C5K, 2026-11-23), the stage auditor's reading, not read for the PR that
  wrote it. An owner's post quoting the 1986 Countach QV color chart lists Rosso Siviglia (PPG 2.464.022), Nero
  Tenebre (PPG 2.467.026) and Bianco Polo Park (PPG 2.461.025) among its standard colors
  ([post](https://www.ferrarichat.com/forum/posts/144283719)); the auditor did not see the chart itself. A sale's
  description gives a QV in Giallo Fly ([classic driver](https://www.classicdriver.com/en/node/1121057)), and Giallo
  Fly is said to have been rare on the QV; the yellow is K's choice (MF-5). The black is found written both Nero
  Tenebre and Nero Tenebra; the post quoting the chart writes Tenebre, which is taken. No 1985 European color chart, a
  primary source, was read, so whether all four were offered on the 1985 European car is not checked. The base colors
  are the auditor's, not measured from paint samples.
