# Ferrari GTO of 1984

K takes the car chased in CHASE H.Q.'s fourth stage for the Ferrari GTO of 1984, Europe (K, 2026-11-23); nothing here
claims the original says so. It is the existing `FERRARI_GTO_1984`, the 1984 European car with the 5MT (1984, its debut
year, is K's choice, 2026-11-22; MF-7, [evidence](#evidence)), not a vehicle added again; its driving and sound are
unchanged.

- Its pictures are baked from K's model. The model was made to the car's dimensions here (4,225 × 1,850 × 1,150 mm,
  2,450 mm wheelbase, 1,559 / 1,562 mm tracks); its overhangs, 1,021 and 754 mm, were not fitted nor compared with a
  source. Its wheels are the tires' nominal size (225/50 VR16 and 255/50 VR16: 0.3157 and 0.3307 m), while its driving
  keeps 0.305 and 0.319 m.
- Its two colors (K, 2026-11-24) are ROSSO CORSA, the real car's red and the default, and H.Q. BLUE, the arcade
  original's blue, not a factory color; the four game colors are gone ([evidence](#evidence)). Their base colors are the
  auditor's, provisional.
- The outer tail lamps' amber is drawn grey, as every color that is neither paint, glass nor brake lamp; the grille's
  horse is rough, as the model has it.

## Identity

| Identity              |                                                              |
| --------------------- | ------------------------------------------------------------ |
| Chosen specification  | 1984 European GTO, Tipo F114                                 |
| Engine / transmission | F114B, 2855.08 cc twin-turbo flat-plane V8; 5MT              |
| Appearance anchor     | Rosso Corsa or H.Q. BLUE, K's model; paired round rear lamps |

## Values

Its mass before the driver is 1,265 kg: Ferrari's dry mass, 120 L of fuel at an estimated 0.75 kg/L and 15 kg of other
fluids. The manual's published ratios already include its transfer gears and must not receive that factor a second time.
Its valve's opening and diameter are estimates; its flat-plane banks alternate in the sound.

## Pictures

Its set, `ferrari-gto-1984`, is baked from K's model of the European car by the [RX-7's
recipe](RX_7_TURBO_II_1987.md#pictures) (K, 2026-11-24), in place of its earlier procedural set: the same steps (seven
paint steps, three glass steps and four greys), light, reflections, glare, spacing, 64 directions and brake lamp colors,
none moved for this car. What differs is the model's: the body's red (231, 10, 14) is its one paint, within 8; the glass
is (10, 10, 12), within 4 and of roughness below 0.5, six panes (the windscreen, the doors', the rear quarters' and the
upright rear window); the magenta (255, 0, 255) is the brake lamp, the inner round lamp on each side, which K painted.
Every black part is matt, (22, 22, 24) of roughness 0.90, which K painted: the window frames (a band within 25 mm of the
paint), the A and B pillars, the well round the rear window and its floor, the front and rear bumpers, the front grille,
the thin line along each flank, the rings round the tail lamps and the mirrors' glass; it is a grey, never glass, and
there is no glossy black. The tyres and the underside keep their own dark colors at roughness 0.90; the wheels, the
headlamps, the outer tail lamps (amber (236, 120, 24) with a white centre, so a grey like every color neither paint,
glass nor lamp), the grille's horse (rough, as the model came), the badges and the silencers keep the model's colors and
roughness, greys too. K flattened the windscreen with its wipers, the rear window's well floor and the rear lettering
(the GTO script and the mark beside it, their color and relief gone); the body's other faces are not smoothed. The model
holds its roughness, 0.10 on the red, the glass and the brake lamp and 0.90 on the dark parts, and its occlusion, made
as the 928 S4 model's is. Its four wheels are spun as the model's `extras` give them: centres (±0.7795, 0.3157, 1.225) m
front and (±0.781, 0.3307, −1.225) m rear, radii 0.3157 and 0.3307, widths 0.225 and 0.255 (225/50 VR 16 and 255/50 VR
16, the owner's manual's Goodyears); the rims are 0.240 and 0.245, the model's wheels' edges measured (0.238–0.246 and
0.242–0.250 m; the stage auditor's), larger than the 16-inch cars' 0.2207 because the model's wheels are large for their
tyres. The model is fitted to the car's definition: 4,225 mm long to the bumpers, 1,850 mm wide at the rear fenders
(1,830 mm at the front fenders, as K's model is; 1,751 mm across the mirrors) and 1,150 mm high, on its 2,450 mm
wheelbase and 1,559 / 1,562 mm tracks; its plan is scaled to the length, its width by 0.977 and its height by 0.955 of
that, the axles moved apart to the wheelbase and the overhangs, 1,021 and 754 mm, shortened (not compared with a
source). The wheels drawn are the tires' nominal size, not the 0.305 and 0.319 m its driving uses, so the tyres stand
close under the arches (17–18 mm front, 12–13 mm rear). A small bump stays at the left wiper's root.

Its two liveries (K, 2026-11-24) are the real car's red, the model's own and the default, and H.Q. BLUE, the arcade
original's blue, not a color the real car was offered in and named by no real color; the keys and base colors are the
stage auditor's, provisional, the blue the earlier procedural set's (24, 65, 156)
([evidence](#evidence)):

| Palette       | Name        | Code                  | Base color  |
| ------------- | ----------- | --------------------- | ----------- |
| `rosso-corsa` | ROSSO CORSA | FER 300/6 (not fixed) | 231, 10, 14 |
| `hq-blue`     | H.Q. BLUE   |                       | 24, 65, 156 |

The listing's default is `rosso-corsa`; its four game colors are gone. The model is K's `ferrari-gto-1984.glb`
(SHA-256 `4a9d61f0…`), kept on K's branch `codex/ferrari-gto-1984-glb-source`, never on main; it has no wheel nodes,
and its front hub is (0, 0.3157, 1.225).

## Evidence

Read on 2026-10-23 but where an item says otherwise. Its source record is the [numeric ledger](FERRARI_GTO_1984.csv):
for each numerical mechanics and sound input but the exhaust's diameter and tubes
([Audio](../specifications/audio.md#observations-and-engine-sounds)), its classification, source and basis.

- **Ferrari official model specification**, [GTO](https://www.ferrari.com/en-EN/auto/gto): 294 kW at 7000, 496 Nm at
  3800, 2855.08 cc, 7.6:1, 1160 kg dry, with dimensions, tracks, wheelbase, tires and a 120 L tank. The dimensions are
  the period owner's manual's (Cat. 345/85) 4225/1850/1150 mm, K's choice (2026-11-22); the FIA form B-273 gives 4280 mm
  long and 1850 mm wide, Ferrari's present page 4290/1910/1120 mm. The three are not reconciled. The manual's width was
  read here earlier as 1880 mm; the scan could not be reached again to check it, and K's reading, 1850 mm, agrees with
  the FIA form.

- **Ferrari GTO owner's manual**, [public scan
  index](https://manualzz.com/doc/html/5370470/ferrari-288-gto-owners-manual), actual PDF pp10–14, visually inspected
  p13. Upper engine speed 7700. Gear ratios including transfer gears are 3.692/2.296/1.636/1.284/1.022, final 29/10 =
  2.9; printed total reductions approximately 10.707/6.659/4.745/3.723/2.964. Do not multiply by 28/21 again.

- **GTO of 1984** (MF-7, 2026-11-22). The owner's manual (Cat. 345/85, K's note): idle 950 ± 50 rpm warm, rear tyres
  255/50 VR16 (Goodyear); a parts list correction of 22 October 1985 adds Pirelli P7 with 265/50 VR16 rear "upon
  request". The dry 1,160 kg ([SB Race
  Engineering](https://sbraceengineering.co.uk/ferrari-specialists/ferrari-models-1980-to-1989/ferrari-gto/),
  [Octane](https://www.octane-magazine.com/articles/features/ferrari-288-gto-driving-and-celebrating-the-legend/),
  "without fluids") stays the base; the manual's English column calls it curb weight. The torque curve's 950 and 3,000
  rpm points are estimates (no curve was found; Octane describes a flat low end and a dramatic rise from 4,000 rpm). The
  sound's valve source: the F40's cam timing
  ([thread](https://www.ferrarichat.com/forum/threads/288-and-f40-cam-specs.473123/)).

- **GTO of 1984, colors** (Stage F114, the stage auditor's reading of 2026-11-24; the pages could not be reached from
  the environment of the PR that wrote this item). Most sources say every production GTO was painted Rosso Corsa
  ([Wikipedia](https://wikipedia.com/wiki/288_GTO), [Ferrari's
  magazine](https://ferrari.com/en-BY/magazine/articles/ferrari-colors-rosso-portofino-rosso-corsa-racing-red), which
  says the 288 GTO came in this red alone, and [Supercar
  Nostalgia](https://supercarnostalgia.com/blog/ferrari-288-gto)). Its paint is given as Rosso Corsa FER 300/6 for 1984
  to 1989 in owners' posts, one by Marcel Massini and one quoting Keith Bluemel's book
  ([post](https://www.ferrarichat.com/forum/posts/146326817),
  [post](https://www.ferrarichat.com/forum/posts/146912517)); the same posts say three cars (47647, 47649 and 47711)
  were Rosso Chiaro, and another says a book gives 300/9
  ([thread](https://www.ferrarichat.com/forum/threads/288-gto-color-code.563599)), so the code is not fixed here; the
  name is the same. The factory's color table, the primary source, was not read. H.Q. BLUE is not a real car's color and
  has no source: its base color is the earlier procedural set's blue. Both base colors are the auditor's, provisional,
  not measured from paint samples.
