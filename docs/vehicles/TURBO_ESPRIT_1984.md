# Lotus Turbo Esprit of 1984

K takes CHASE H.Q.'s rival for the Lotus Turbo Esprit of 1984, United Kingdom, Type 82 (K, 2026-11-22); nothing here
claims the original says so. Its numbers follow the [road cars' conventions](README.md#road-cars).

| Identity              |                                                                 |
| --------------------- | --------------------------------------------------------------- |
| Chosen specification  | 1984 UK Turbo Esprit, Type 82                                   |
| Engine / transmission | 910 low-compression 2174 cc carburetted turbo four; Citroen 5MT |
| Appearance anchor     | White Giugiaro wedge, rear louvers; not the Stevens X180        |

## Values

Its mass before the driver is 1,220 kg and its ratios are Autocar's road-test tables. Its pictures are baked from K's
model in four Lotus colors, MONACO WHITE the default. Its valve's opening and diameter are estimates.

## On the flat

Measured with the ten arcade selections ([validation](validation/road-cars/README.md)), through the solver of that time:

| 0–100 s | 0–200 s | Final km/h | Final gear | 100–0 m | 100–0 s |
| ------- | ------- | ---------- | ---------- | ------- | ------- |
| 5.70    | 24.02   | 241.5      | 5          | 36.33   | 2.58    |

## Pictures

Its set, `turbo-esprit-1984`, is baked from K's model by the [RX-7's recipe](RX_7_TURBO_II_1987.md#pictures) (K,
2026-11-23): the same steps (seven paint steps, three glass steps and four greys), light, reflections, glare, spacing,
64 directions and brake lamp colors, none moved for this car. What differs is the model's: the body's red (231, 10, 14)
is its one paint, within 8, the mirrors and the bumpers among it; the glass is (10, 10, 12), within 4 and of roughness
below 0.5, five panes (the windscreen, the doors' and the rear quarters'; the rear window is hidden under the louvre);
the magenta (255, 0, 255) is the brake lamp, one section of each tail lamp, which K painted, the other sections (red,
amber and white) as the model came. The engine cover's louvre (26, 26, 28) and the window pillars and frames and the
flanks' lettering (22, 22, 24) are dark greys, as are the tyres, the underside, the black band and the gaps; the louvre
is glossy, the one grey of roughness 0.10 (K: a second body color), and as the baker lights every sample by its
roughness whatever its group, it shines without a second paint, in every color the same dark grey. The rear bumper's
face is flat, in the body's color; the small louvre at the bonnet's rear end is the body's too. The model holds its
roughness, 0.10 on the red, the glass, the brake lamp and the louvre and 0.90 on the other dark parts, and its
occlusion, made as the 928 S4 model's is. Its four wheels are spun as the model's `extras` give them: centres
(±0.76, 0.3075, 1.219) m front and (±0.775, 0.3315, −1.219) m rear, radii 0.3075 and 0.3315, widths 0.195 and 0.235
(195/60 VR 15 and 235/60 VR 15); the rims are 0.208, the 15-inch rim's radius with the 928 S4's 0.0175 of edge (the
stage auditor's). The model is 4,191 × 1,860 × 1,115 mm (1,990 mm across the mirrors) on the car's 2,438 mm wheelbase,
its full width at the rear fenders, the front fenders 20 mm narrower, and the tracks and tires the car's; its height is
0.919 of its plan shape's scale (K), so the rear tyres' tops sit 5 mm inside the arches' edge. The wheels drawn are the
tires' nominal size, not the 0.285 and 0.309 m its driving uses. Its one exhaust outlet is at the right rear. The
flanks' "turbo" reads; the "esprit" under it is broken as the model came, and K keeps it; the real car's LOTUS
lettering on the rear bumper is not in the model.

Its four liveries are Lotus's colors by their real names (K, 2026-11-22: red, white, black and green; the keys, codes
and base colors are the stage auditor's, provisional); British Racing Green is a metallic, here a flat color without
flake, and whether all four were offered on the 1984 UK car is not checked
([evidence](#evidence)):

| Palette                | Name                 | Code | Base color    |
| ---------------------- | -------------------- | ---- | ------------- |
| `calypso-red`          | CALYPSO RED          | A23  | 231, 10, 14   |
| `monaco-white`         | MONACO WHITE         | A21  | 238, 238, 232 |
| `black`                | BLACK                | A02  | 18, 18, 20    |
| `british-racing-green` | BRITISH RACING GREEN | A42  | 14, 48, 34    |

The listing's default is `monaco-white` (K, for now, 2026-11-22). The model is K's `turbo-esprit-1984.glb` (SHA-256
`e2a7254d…`), kept on K's branch `codex/turbo-esprit-1984-glb-source`, never on main; it has no wheel nodes, and its
front hub is (0, 0.3075, 1.219).

## Evidence

Read on 2026-10-23 but where an item says otherwise. Its source record is the [numeric ledger](TURBO_ESPRIT_1984.csv):
for each numerical mechanics and sound input but the exhaust's diameter and tubes
([Audio](../specifications/audio.md#observations-and-engine-sounds)), its classification, source and basis.

- [Secondary model history](https://en.wikipedia.org/wiki/Lotus_Esprit): the engine family and the headline anchors,
  their exact-year application provisional where the numeric ledger notes it. A page labelled simply “Turbo” actually
  describes the 1987 Stevens body and is not the 1984 geometry source.

- **Turbo Esprit, UK, road tests and parts** (MF-4, 2026-11-22). Autocar's December 1984 road test of the UK Turbo
  Esprit ([text](https://www.lotusespritturbo.com/Lotus_Turbo_Esprit_Road_Test_1984.htm)): 210 bhp at 6,250, 200 lb-ft
  at 4,500, 7.5:1, 8 psi, 22.7 mph per 1,000 rpm in fifth. Autocar's Turbo HC table
  ([text](https://www.lotusespritturbo.com/Lotus_Turbo_Esprit_HC_Road_Test.htm)): 2.92/1.94/1.32/0.97/0.76, final 4.38,
  the same box (fifth's 22.7 mph agrees); the digits from the same box's 1983 listing
  ([motormatchup](https://www.motormatchup.com/catalog/Lotus/Esprit-Turbo/1983/2DR-Coupe)). Motor Sport, September 1981
  ([text](https://www.motorsportmagazine.com/archive/article/september-1981/48/lotus-esprit-turbo/)): over 140 lb-ft at
  2,500 rpm and a two-branch manifold straight to the turbo; about 100 lb-ft at 2,000 and the 4 into 2
  ([projectm71](https://www.projectm71.com/TurboEsprit.html)). UK mass and dimensions
  ([ultimatespecs](https://www.ultimatespecs.com/car-specs/Lotus/132269/Lotus-Esprit-Turbo-22i.html)). The sound's valve
  sources: the exhaust valves
  ([datasheet](https://lotusmarques.com/parts/datasheets/841-lotus-esprit-turbo-exhaust-valves)) and the cam
  ([table](https://users.ox.ac.uk/~ohare/engine.htm)).

- **Turbo Esprit's colors** (E82-1, 2026-11-23), the stage auditor's reading; neither list was reachable from
  E82-1's environment. Lotus's paint codes, the A series being the two-pack paints from about 1977
  ([SELOC wiki](https://wiki.seloc.org/a/Paint_codes)): A02 Black, A21 Monaco White (earlier L25), A23 Calypso Red
  (earlier L42), A42 British Racing Green, a metallic. A paint seller's list by year
  ([chipfixx](https://www.chipfixx.ca/pages/lotus-paint-codes)): Black, Calypso Red and Monaco White 1980–1989, A42
  as "Racing Green" 1984–1987. Both lists are Lotus's for every model, not the colors offered on the Turbo Esprit.
  Cars of 1984 described for sale: two Calypso Red Turbos, and a Turbo bought new from the works in British Racing
  Green in December 1984. Other colors of about 1984 in the same lists, not taken: Silver Diamond (A03), Silver Frost
  (A45), Essex Blue (A34), Bermuda Blue (A06), Lotus Yellow (A22) and Jupiter Red (A30). The 1984 UK catalogue's
  color table, the primary source, was not read. The base colors are provisional, not measured from paint samples.
