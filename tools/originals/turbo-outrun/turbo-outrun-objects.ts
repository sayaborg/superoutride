/**
 * Where TURBO OUTRUN's objects stand on its course and what they show ([TURBO OUTRUN road
 * data](../../../docs/originals/turbo-outrun/road-data.md#turbo-outruns-objects)): each object the scenery model stands
 * (`turboOutrunObjects`), the start objects where their lines lie (`lineAhead`), the start figures, and the girls who
 * hold up STAGE UP! and GOAL!, each across from P by the rule its routine follows, with its picture, its height and,
 * where the original tests a hit and it stands on the ground, a body.
 */
import { romDiffers } from '../shared/conversion-errors.js';
import { long, word } from '../cpu/program-words.js';
import type { PiecewiseLinear } from '../shared/piecewise-linear.js';
import { positionMetres, ticks, type ProgramClock } from '../out-run-hardware/clock.js';
import { farUp } from '../out-run-hardware/hills.js';
import { liesBelowGround } from '../shared/sprite-rules.js';
import type { PictureUse } from './turbo-outrun-boards.js';
import { readConstants } from './turbo-outrun-road.js';
import type { StartFigure } from './turbo-outrun-start.js';
import { drawOrder, standsFrom, type StageRun, type StandingObject } from './turbo-outrun-scenery.js';
import { stripFractions } from '../out-run-hardware/strips.js';
import {
  DIP_CLASS,
  FAR_EDGE,
  FAR_UNITS,
  LOOPING_STRIPS,
  FAR_STRIP,
  STRIP_A,
  STRIP_B,
  STRIP_ANCHORS,
  FAR,
  ON_ROAD_ROUTINES,
  ON_ROAD_ANCHOR,
  STANDING_ANCHOR,
  FRAME_LISTS,
  FRAMES,
  FRAME_TICKS,
  BLINKS,
  BLINK_TICKS,
  GIRL,
  SIGN,
  GIRL_FRAMES,
  GIRL_FRAME_COUNT,
  ONE_TO_ONE,
  SOLID,
  SNOW,
  THROWN,
  TREAD_CLASSES,
  WEATHER_ROUTINES,
  ROUTINES,
  WALKS,
} from './turbo-outrun-constants.js';
import { PIXEL_ASPECT } from '../sega-16/display.js';
import { readKind, readSizeList } from './turbo-outrun-sprites.js';
import { UNIT_METRES } from './turbo-outrun-cross-section.js';

/** Whether the scenery model's object `o` is a dip. */
export const isDip = (main: Uint8Array, o: StandingObject) => readKind(main, o.item.kind).collision === DIP_CLASS;

/**
 * An object placed on the course: its course position, metres right of P, metres up, its picture, and its body's width
 * by its hit extents (at most its picture's, which the course takes); whether it lies on the ground; its place in the
 * sprite list where it stands (`drawOrder`), whether a hit throws it (`thrown`), and what put it out at once where it
 * may join others (`unit`). A thing of
 * several pieces is its joined picture (`image`, `palette`) and its pieces' bodies (`parts`).
 */
export interface PlacedObject {
  readonly g: number;
  readonly x: number;
  readonly height: number;
  readonly use: PictureUse;
  readonly body: number | null;
  readonly lies?: true;
  /** Thrown or broken when hit (classes 3 and 11 to 17, standing on the ground): its body is movable. */
  readonly thrown?: true;
  /**
   * What walks across (Stage MO-4): it sets off at `across` m/s (right positive) as a vehicle comes `meters` before it,
   * how far ahead of the car it came out, turning back `between` metres right of where it stood; it walks as its own
   * picture, mirrored as it walks back.
   */
  readonly walks?: {
    readonly meters: number;
    readonly across: number;
    readonly between: readonly [number, number];
  };
  /** The pictures it shows in turn after its own, each for `seconds`. */
  readonly turn?: { readonly seconds: number; readonly uses: readonly PictureUse[] };
  /** What lies on the road of a class a tire treads (`TREAD_CLASSES`): its layer's material. */
  readonly tread?: string;
  readonly order: number;
  readonly unit?: string;
  readonly joined?: {
    readonly image: string;
    readonly palette: string;
    readonly parts: readonly { readonly across: number; readonly width: number }[];
  };
}

/** An item of what falls where it comes to the car: its course position and its kind. */
export interface WeatherItem {
  readonly g: number;
  readonly kind: number;
}

/** The start figures' places in the sprite list, after every object's: they stand in no slot. */
const FIGURES_ORDER = 1 << 30;

/** What the placing reports. */
export interface PlacingReport {
  readonly placed: number;
  /** The items of what falls, made into stretches of weather, not objects. */
  readonly weather: number;
  readonly start: { readonly passing: number; readonly sized: number };
  readonly figures: number;
  readonly girls: number;
  readonly bodies: number;
  /** Objects of classes 3 and 11 to 17 (thrown or broken when hit): by class, how many. */
  readonly breakable: Readonly<Record<string, number>>;
  /** Of them, those standing on the ground, thrown when hit (the rest are passed over). */
  readonly thrown: number;
  /** What walks across, turning back at its ends (Stage MO-4), by routine. */
  readonly walkers: Readonly<Record<string, number>>;
  /** The strips' pieces and the far strips', and the items below the road (never seen). */
  readonly strips: number;
  readonly farStrips: number;
  /** What lies on the ground, by size list: how many. */
  readonly lying: Readonly<Record<string, number>>;
  readonly below: number;
}

/**
 * The objects on leg `leg`'s course: `objects` from the scenery model, each stage's from its course position
 * `start(stage)`, by the road width `width` (units, by course position, straight between the original's points), which
 * their laterals follow and by which the roads are apart for one as it comes out;
 * with the leg's start figures and the runs' stops, and those of `objects` below the road (`belowGround`); and the items
 * of what falls where they come to the car (`weather`), which are no objects.
 */
export function turboOutrunPlacements(
  main: Uint8Array,
  inputs: {
    readonly objects: readonly StandingObject[];
    readonly runs: readonly StageRun[];
    readonly leg: number;
    /** The leg's start figures. */
    readonly figures: readonly StartFigure[];
    readonly start: (stage: number) => number;
    readonly width: PiecewiseLinear;
    /** The road positions ahead of the car at which an object standing at a line stands (`lineAhead`). */
    readonly ahead: (line: number) => number;
    readonly clock: ProgramClock;
  },
): { placed: PlacedObject[]; weather: WeatherItem[]; report: PlacingReport; belowGround: StandingObject[] } {
  const { width } = inputs;
  const weather: WeatherItem[] = [];
  const { rightFromLeftWidth } = readConstants(main);
  const placed: PlacedObject[] = [];
  const belowGround: StandingObject[] = [];
  const start = { passing: 0, sized: 0 };
  const breakable: Record<string, number> = {};
  let strips = 0,
    farStrips = 0,
    below = 0,
    girls = 0,
    bodies = 0,
    thrownCount = 0;
  const walkers: Record<string, number> = {};
  const units = (u: number) => u * UNIT_METRES;
  const { clock } = inputs;
  const holdingLead = standsFrom(main, ONE_TO_ONE, clock);
  // Each walking routine runs the walk read from the program decrypted locally (`WALKS`).
  for (const walk of WALKS)
    for (const routine of walk.routines)
      if (long(main, ROUTINES + routine) !== walk.code)
        throw romDiffers(`Routine 0x${routine.toString(16)} is not the walk at 0x${walk.code.toString(16)}`);
  for (const [routine, { code }] of BLINKS)
    if (long(main, ROUTINES + routine) !== code)
      throw romDiffers(`Routine 0x${routine.toString(16)} is not the blink at 0x${code.toString(16)}`);
  const metresAPosition = positionMetres(clock);
  // A girl shows her frames' last, the pose she ends on and holds: the READY board held up.
  const ready = long(main, GIRL_FRAMES + 8 * (GIRL_FRAME_COUNT - 1));

  for (const o of inputs.objects) {
    const kind = readKind(main, o.item.kind);
    if (WEATHER_ROUTINES.has(kind.routine)) {
      weather.push({ g: inputs.start(o.stage) + o.position, kind: o.item.kind });
      continue;
    }
    const strip = [STRIP_A, STRIP_B].find((f) => kind.routine >= f.from && kind.routine <= f.to);
    if (strip || kind.routine === FAR_STRIP) {
      placed.push(stripPiece(o, kind, strip, inputs));
      if (strip) strips++;
      else farStrips++;
      continue;
    }
    const half = (kind.flags & 1) !== 0;
    const pixel = half ? 1 : 2;
    // What walks sets off right from P's left, or right where it walks right first, from where it stands; its routine
    // mirrors it while it moves right, whatever its item's flags.
    const walk = WALKS.find((w) => w.routines.includes(kind.routine));
    const right = walk && (!walk.towardsP || o.item.x < 0);
    const mirrored = walk ? right! : (o.item.flags & 1) !== 0;
    const frames = FRAME_LISTS.get(kind.routine);
    const sizes = kind.routine === GIRL ? ready : frames === undefined ? kind.sizes : long(main, frames);
    const holding = kind.routine === GIRL || kind.routine === SIGN;
    // What the routines drawing on the road (0x08, 0x4C, 0x50) put there lies about their anchor, the top edge, whatever
    // its hit: its shape is its routine's, its hit its class's (K, 2026-12-11).
    const lies = ON_ROAD_ROUTINES.includes(kind.routine);
    // What lies on the ground lies at its height 0.
    const height = lies ? 0 : holding ? 2 * o.item.y : half ? o.item.y / 2 : o.item.y;
    // What lies wholly below the ground is never seen: not placed.
    if (liesBelowGround(height, readSizeList(main, sizes, 1)[0]!.height * pixel)) {
      below++;
      belowGround.push(o);
      continue;
    }
    // Where it stands: a start object where it passes the car or where its line lies ahead of the car, the nearer; a
    // girl or her sign where an object drawn 1:1 stands after her leg's car stops; any other where it passes the car.
    let stage = o.stage,
      position = o.position;
    if (o.line !== null) {
      const sized = inputs.ahead(o.line);
      start[position <= sized ? 'passing' : 'sized']++;
      position = Math.min(position, sized);
    }
    if (holding) {
      stage = o.from.stage;
      position = inputs.runs.find((r) => r.stage === stage)!.end + holdingLead;
      if (kind.routine === GIRL) girls++;
    }
    const g = inputs.start(stage) + position;
    // Across, units from P: a girl's and her sign's x × 32; an item marked by b7 from P; else left from road 0's centre,
    // right from road 1's, but from road 0's where the roads were wider apart than 280 as it came out.
    const w = width.at(g);
    const apart = width.at(inputs.start(o.from.stage) + o.from.position) > rightFromLeftWidth;
    const fromP = !(o.item.flags & 2) && o.item.b7 !== 0;
    const x = holding ? 32 * o.item.x : 16 * o.item.x + (fromP ? 0 : o.item.x < 0 || apart ? -w : w);
    const anchor = lies ? ON_ROAD_ANCHOR : STANDING_ANCHOR;
    // A body where the original's hit pushes the car aside and the object is on the ground (its y 0), as wide as its hit
    // extents (a pixel 2 units, half scale 1).
    const onGround = o.item.y === 0 && kind.hit[1] > kind.hit[0];
    const hits = kind.collision <= SOLID && onGround;
    // What the original throws or breaks when hit, standing on the ground, is thrown whole (Stage MO); what lies on the
    // road (puddles) and the snow are passed over, without a body.
    const thrown = THROWN.includes(kind.collision) && kind.collision !== SNOW && onGround && !lies;
    const aside = ((mirrored ? -1 : 1) * (kind.hit[0] + kind.hit[1]) * pixel) / 2;
    const use: PictureUse = {
      sizes,
      units: pixel,
      mirrored,
      palette: kind.palette,
      // Drawn with shadows allowed where its kind shades.
      shades: (kind.flags & 4) !== 0,
      anchor,
      aside,
      lies,
    };
    // What it shows in turn: a walker's steps, a blinking sign's other look.
    const blink = BLINKS.get(kind.routine);
    const turn = frames
      ? {
          seconds: FRAME_TICKS / ticks(clock),
          uses: Array.from({ length: FRAMES - 1 }, (_, k) => ({ ...use, sizes: long(main, frames + 4 * (k + 1)) })),
        }
      : blink && {
          seconds: BLINK_TICKS / ticks(clock),
          uses: [0, 2]
            .map((at) => word(main, blink.palettes + at))
            .filter((palette) => palette !== kind.palette)
            .map((look) => ({ ...use, look })),
        };
    const body = hits || thrown ? units((kind.hit[1] - kind.hit[0]) * pixel) : null;
    if (hits) bodies++;
    if (THROWN.includes(kind.collision)) breakable[kind.collision] = (breakable[kind.collision] ?? 0) + 1;
    if (thrown) thrownCount++;
    if (walk) walkers[kind.routine.toString(16)] = (walkers[kind.routine.toString(16)] ?? 0) + 1;
    placed.push({
      g,
      x: units(x + aside),
      height: units(height) * PIXEL_ASPECT,
      use,
      body,
      ...(lies ? { lies: true as const } : {}),
      ...(thrown ? { thrown: true as const } : {}),
      ...(turn && { turn }),
      // What walks sets off as the car comes as near as it came out ahead of the car, and turns back where its x ($22,
      // its item's x × 16) is past its edge either side.
      ...(walk
        ? {
            walks: {
              meters: (g - inputs.start(o.from.stage) - o.from.position) * metresAPosition,
              across: (right ? 1 : -1) * units(walk.step) * ticks(clock),
              between: [units(-walk.edge - 16 * o.item.x), units(walk.edge - 16 * o.item.x)] as const,
            },
          }
        : {}),
      ...(lies && TREAD_CLASSES.has(kind.collision) ? { tread: TREAD_CLASSES.get(kind.collision)! } : {}),
      order: drawOrder(o),
      // What lies, and what moves (the girls and their signs, the walkers, what blinks, what a hit throws), joins nothing.
      ...(lies || holding || thrown || walk || turn ? {} : { unit: o.unit }),
    });
  }

  // The leg's start figures, at its first stage, where each passes the car or where its line lies, the nearer.
  let figures = 0;
  {
    const stage = 4 * inputs.leg;
    for (const f of inputs.figures) {
      const sized = inputs.ahead(f.line);
      const position = Math.min(standsFrom(main, f.line, clock), sized);
      const g = inputs.start(stage) + position;
      placed.push({
        g,
        x: units(f.x - width.at(g)),
        height: units(f.height) * PIXEL_ASPECT,
        use: {
          sizes: f.sizes,
          units: f.pixel,
          mirrored: f.mirrored,
          palette: f.palette,
          shades: false,
          anchor: 8,
          aside: 0,
        },
        body: null,
        order: FIGURES_ORDER + figures,
      });
      figures++;
    }
  }
  return {
    placed,
    weather,
    belowGround,
    report: {
      placed: placed.length,
      weather: weather.length,
      start,
      figures,
      girls,
      bodies,
      breakable,
      thrown: thrownCount,
      walkers,
      strips,
      farStrips,
      lying: placed.reduce<Record<string, number>>((counts, o) => {
        const key = o.lies && o.use.sizes.toString(16);
        if (key) counts[key] = (counts[key] ?? 0) + 1;
        return counts;
      }, {}),
      below,
    },
  };
}

/**
 * A strip where it stands: strip A's and B's edge nearest the road at its x × 16 units from road 0's centre (x < 0, drawn
 * mirrored on the left) or road 1's, at its y; the far strip's by P, its x unused. Each is anchored as its routine sets
 * it (`STRIP_ANCHORS`) and reaches away from the road, on the ground but the far strip, as K's table has it meet it.
 */
function stripPiece(
  o: StandingObject,
  kind: ReturnType<typeof readKind>,
  strip: typeof STRIP_A | typeof STRIP_B | undefined,
  inputs: { readonly start: (stage: number) => number; readonly width: PiecewiseLinear; readonly clock: ProgramClock },
): PlacedObject {
  const mirrored = (o.item.flags & 1) !== 0;
  const g = inputs.start(o.stage) + o.position;
  const down = STRIP_ANCHORS.get(kind.routine);
  if (down === undefined) throw romDiffers(`Strip routine 0x${kind.routine.toString(16)} has no anchor read`);
  const right = strip ? o.item.x < 0 : mirrored;
  const use: PictureUse = {
    sizes: kind.sizes,
    units: strip ? 2 : FAR_UNITS,
    mirrored,
    palette: kind.palette,
    shades: (kind.flags & 4) !== 0,
    anchor: down | (right ? 2 : 1),
    aside: 0,
    strip: {
      sizes: (strip ?? FAR).sizes,
      nearest: (strip ?? FAR).nearest,
      ...(LOOPING_STRIPS.has(kind.sizes) ? { loops: true as const } : { fractions: stripFractions(strip!.sizes) }),
    },
  };
  const w = inputs.width.at(g);
  const edge = strip ? 16 * o.item.x + (o.item.x < 0 ? -w : w) : (mirrored ? 1 : -1) * FAR_EDGE * FAR_UNITS;
  const height = (strip ? o.item.y : farUp(inputs.clock)) * UNIT_METRES * PIXEL_ASPECT;
  return { g, x: edge * UNIT_METRES, height, use, body: null, order: drawOrder(o) };
}
