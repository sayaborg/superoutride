/**
 * Where SUPER HANG-ON's scenery stands along a course ([SUPER HANG-ON road
 * data](../../../docs/originals/super-hang-on/road-data.md)): the main CPU's program run tick by tick in the limit of a
 * speed falling to 0, bringing objects out by its scenery points and patterns (object 11) into its eight scenery
 * objects (objects 12 to 19), each standing where it passes the bike.
 */
import { romDiffers } from '../shared/conversion-errors.js';
import { instruction, long, word } from '../cpu/program-words.js';
import type { SceneryPoint } from '../out-run-hardware/road-tables.js';
import { readSceneryType, type SceneryItem } from './super-hang-on-road.js';

/** Main CPU: its first scenery object's template. */
const SCENERY_COUNTER = 0x6ab4 + 0x2e;
/** Main CPU: the depth an object gains a tick by speed, a word for each speed. */
export const DEPTH_STEPS = 0xc5ea;

/**
 * What the program's scenery runs by: the top speed without the turbo (`cmpi.w #$F1, ($260078).l` at 0x64BC) and with
 * it (`cmpi.w #$117` at 0x64A2), the road's advance a tick per speed unit (the long at 0x8848, 16.16 positions), the
 * depth an object gains a tick, the speed over a divisor rounded down at every speed to the top (the words at 0xC5EA, the
 * divisor the first speed whose step is 1, 2, checked),
 * the depth at which an object passes the bike (`cmpi.w #$1FF, d0` at 0x71A0 on the depth's top 12 bits), the scenery
 * objects (`cmpi.w #$9, d1` at 0x6F26, the first free of objects 12 to 19), the steps a scenery point's count lasts
 * (`move.b #$F, ($2E, a5)` at 0x6D7A, a count down from 15 through −1) and the step counter's start (its template's
 * byte).
 */
export function sceneryRules(main: Uint8Array) {
  const [speed] = instruction(main, 0x64bc, [0x0c79, null, 0x0026, 0x0078], "the top speed's comparison");
  const [turbo] = instruction(
    main,
    0x64a2,
    [0x0c79, null, 0x0026, 0x0078],
    "the top speed's comparison with the turbo",
  );
  let divisor = 1;
  while (word(main, DEPTH_STEPS + 2 * divisor) === 0) divisor++;
  for (let v = 0; v <= turbo!; v++)
    if (word(main, DEPTH_STEPS + 2 * v) !== Math.floor(v / divisor))
      throw romDiffers(`The depth step at speed ${v} is not the speed over ${divisor}`);
  const [passes] = instruction(main, 0x71a0, [0x0c40, null], 'the depth an object passes the bike at');
  const [slots] = instruction(main, 0x6f26, [0x0c41, null], 'the scenery objects');
  const [period] = instruction(main, 0x6d7a, [0x1b7c, null, 0x002e], "the scenery count's steps");
  const advance = long(main, 0x8848);
  /**
   * Positions from depth `depth` to the passing one: the depth gains the speed over `divisor` a tick, the road `advance`
   * × the speed.
   */
  const ahead = (depth: number) => (((passes! << 4) - depth) * divisor * advance) / 65536;
  return {
    speed: speed!,
    turbo: turbo!,
    advance,
    divisor,
    passes: passes! << 4,
    ahead,
    /** The positions from an object's coming out (at depth 0) to its passing the bike, in the limit of a speed to 0. */
    passing: ahead(0),
    slots: slots! - 1,
    period: period!,
    start: main[SCENERY_COUNTER]!,
  };
}

/**
 * Where the program's ending stands its figures and the goal's crowd, goal positions, each where its depth puts it as
 * any object's (`ahead`), time made position as the scenery's: the race ends on the first tick from the goal's position `finish` + 1 (`sectionPositions`), that tick's
 * advance going to 0 with the speed, and the speed is cleared (`clr.l ($260078).l` at 0x804A). The ending's
 * depth, 0x1ED0 from the goal (`move.w #$1ED0, ($2600EA).l` at 0x67B6), falls 0x40 a tick (`subi.w #$40, ($2600EA).l`
 * at 0xB736) until it is below 0xFA0 (`cmpi.w #$FA0, ($2600EA).l` at 0xB634); then the speed is 0x53 (`move.w #$53,
 * ($260078).l` at 0xB7AC), the crowd's depth is 0x60 less than the ending's (`move.w ($26, a5), d2` and `subi.w #$60,
 * d2` at 0xB7C8), and each tick the depth gains the speed's step and the road the speed's advance, until the depth
 * reaches 0x1FF0 (`cmpi.w #$1FF0, ($26, a5)` at 0xB82A). On that last tick the ending's figures stand at the ending's
 * depth (0x200F) and the crowd at its own (0x1FAF), each as far beyond the bike as an object at that depth (K,
 * 2026-10-28).
 */
export function endingPlaces(
  main: Uint8Array,
  rules: { readonly advance: number; readonly ahead: (depth: number) => number },
  finish: number,
) {
  instruction(main, 0x804a, [0x42b9, 0x0026, 0x0078], "the speed cleared at the race's end");
  const [from] = instruction(main, 0x67b6, [0x33fc, null, 0x0026, 0x00ea], "the ending's depth at the goal");
  const [fall] = instruction(main, 0xb736, [0x0479, null, 0x0026, 0x00ea], "the ending's fall");
  const [low] = instruction(main, 0xb634, [0x0c79, null, 0x0026, 0x00ea], "the ending's lowest depth");
  const [speed] = instruction(main, 0xb7ac, [0x33fc, null, 0x0026, 0x0078], "the ending's speed");
  const [beyond] = instruction(main, 0xb7c8, [0x342d, 0x0026, 0x0442, null], "the crowd's depth beyond the ending");
  const [stop] = instruction(main, 0xb82a, [0x0c6d, null, 0x0026], "the ending's stop");
  const step = word(main, DEPTH_STEPS + 2 * speed!);
  if (!(fall! > 0 && step > 0 && from! >= low!)) throw romDiffers("The ending's depth does not fall and rise");
  const lowest = from! - fall! * (Math.floor((from! - low!) / fall!) + 1);
  const ticks = Math.ceil((stop! - lowest) / step);
  const depth = lowest + ticks * step;
  const bike = finish + 1 + (ticks * rules.advance * speed!) / 65536;
  return { endingAt: bike + rules.ahead(depth), crowdAt: bike + rules.ahead(depth - beyond!) };
}

/** The screen lines by a depth's top 9 bits: a rival's (read at 0x7990) and the scenery's. */
const RIVAL_LINES = 0xce40;
const SCENERY_LINES = 0xd240;
const DEPTHS = 512;

/**
 * How far ahead of the bike at GO a rival the program places at depth `depth` stands, positions: where the scenery
 * the original draws on the rival's line stands (K, 2026-10-25). The rival's line is its depth's word in 0xCE40 shifted
 * right 4 (0x7990); the scenery's depth on that line is the middle between the last of 0xD240's depths drawn above it
 * and the first drawn below, and stands as far ahead as an object at that depth passes the bike (`ahead`), as a gate
 * part does.
 */
export function rivalAhead(main: Uint8Array, rules: ReturnType<typeof sceneryRules>, depth: number): number {
  const line = word(main, RIVAL_LINES + 2 * (depth >> 4)) >> 4;
  const lines = Array.from({ length: DEPTHS }, (_, i) => word(main, SCENERY_LINES + 2 * i) >> 4);
  // The lines grow with the depth.
  const above = lines.filter((l) => l < line).length - 1;
  const below = DEPTHS - lines.filter((l) => l > line).length;
  const middle = (16 * (above + below)) / 2 + 8;
  return rules.ahead(middle);
}

/**
 * An object placed: its section (its place in the course, the goal after the last), its position there, its item and the
 * run of the point that brought it out.
 */
export interface ScenerySpot {
  readonly section: number;
  readonly position: number;
  readonly item: SceneryItem;
  readonly run: PointRun;
}

/**
 * The scenery a course's sections (`points` by section, in the order the course runs them) bring out, run from the
 * course's start by the program's ticks in the limit of a speed falling to 0 ([Original road
 * data](../../../docs/originals/README.md#time-made-into-position)), with the items no free object took. A section's
 * positions run from 0 to its `length` − 1 (2048); as the main CPU's objects run in their order:
 * - object 7: past the section's last position, the next section begins at 0 with its points;
 * - object 11: a point is taken when the position reaches it (cursor at it, its count, its type's pattern and first
 *   item); while its count lasts and the cursor is at most the position, a step: the cursor moves on, the pattern turns
 *   left once and a counter of steps counts down, a count spent each time it passes 0; a 1 turned out brings out the
 *   next item (the last's next the first) into the first free scenery object, none if all are taken;
 * - objects 12 to 19: each passes the bike `passing` positions on from where it came out, and stands there.
 * A section's points end with it: the cursor, past the next section's first points, waits for them. Objects still
 * coming when the course's last section ends stand where they pass, in the goal's positions. Each point's run (`runs`)
 * is whether it was taken and how many of the items it brought out stood.
 */
export function courseScenery(
  main: Uint8Array,
  points: readonly (readonly SceneryPoint[])[],
  length: number,
): CourseScenery {
  const { passing } = sceneryRules(main);
  return runCourseScenery(main, points, ({ objects, control, stand, nextSection, events, done }) => {
    // The travel from the course's start, and where the section's position 0 lies on it; an object counts by its travel
    // from the course's start where it passes the bike.
    let [travel, begins] = [0, 0];
    while (control(0, travel + passing));
    for (;;) {
      // The next place on: the section's end, the next point or step, or an object passing the bike.
      const { point, turn } = events();
      const candidates = [
        begins + length,
        begins + point,
        begins + turn,
        ...objects.flatMap((o) => (o ? [o.count] : [])),
      ].filter((t) => t > travel);
      travel = Math.min(...candidates);
      const at = () => Math.floor(travel - begins + 1e-9);
      // Objects 11, then 12 to 19: those that reach the bike stand where it is.
      control(at(), travel + passing);
      objects.forEach((o, k) => {
        if (o && o.count <= travel) stand(k, travel - begins);
      });
      // Object 7: past the section's last position, the next section.
      if (travel - begins >= length) {
        nextSection();
        begins = travel;
      }
      if (done()) break;
      while (control(at(), travel + passing));
    }
  });
}

/**
 * A course's scenery as `courseScenery` and its tick version run it (`runCourseScenery`), which a stepping drives: the
 * scenery objects, each with what its stepping counts it by (where it passes the bike, or its depth); object 11 at the
 * section's position `at` (a point taken, then a step: whether it did either), an item brought out counted from
 * `count`; an object standing at the section's position `position`; the next section begun; the section's positions
 * of the next point and step; and whether the course's last section has ended and every object stood.
 */
export interface CourseSceneryRun {
  readonly objects: readonly ({ count: number; readonly item: SceneryItem } | null)[];
  readonly control: (at: number, count: number) => boolean;
  readonly stand: (k: number, position: number) => void;
  readonly nextSection: () => void;
  readonly events: () => { readonly point: number; readonly turn: number };
  readonly done: () => boolean;
}

/**
 * A scenery point's run: whether object 11 took it, how many of the items it brought out stood, and how many it brought
 * out with no object free, which the original drops.
 */
export interface PointRun {
  taken: boolean;
  stood: number;
  dropped: number;
}

/** A course's scenery: its spots, the items no free object took, and each point's run, by section (`PointRun`). */
export interface CourseScenery {
  readonly spots: ScenerySpot[];
  readonly dropped: number;
  readonly runs: readonly (readonly PointRun[])[];
}

/** A course's scenery spots, the items no free object took and its points' runs, as a `stepping` drives its run. */
export function runCourseScenery(
  main: Uint8Array,
  points: readonly (readonly SceneryPoint[])[],
  stepping: (run: CourseSceneryRun) => void,
): CourseScenery {
  const rules = sceneryRules(main);
  const types = new Map<number, ReturnType<typeof readSceneryType>>();
  const typeOf = (t: number) => types.get(t) ?? types.set(t, readSceneryType(main, t)).get(t)!;
  const spots: ScenerySpot[] = [];
  const objects: ({ count: number; item: SceneryItem } | null)[] = Array<null>(rules.slots).fill(null);
  let [section, next] = [0, 0];
  let [cursor, count, pattern, item, counter] = [0, 0, 0, 0, rules.start];
  let items: readonly SceneryItem[] = [];
  let dropped = 0;
  // Each point's run, the point the items come from and, for each object, the point its item came from.
  const runs = points.map((own) => own.map((): PointRun => ({ taken: false, stood: 0, dropped: 0 })));
  let current: PointRun | undefined;
  const origins: (PointRun | undefined)[] = Array<undefined>(rules.slots).fill(undefined);
  // Object 11 at the section's position `at`: a point taken, then a step. Whether it did either.
  const control = (at: number, from: number) => {
    let acted = false;
    const own = points[section] ?? [];
    if (next < own.length && own[next]!.position <= at) {
      const point = own[next++]!;
      current = runs[section]![next - 1]!;
      current.taken = true;
      const type = typeOf(point.type);
      [cursor, count, pattern, item, items] = [point.position, point.count, type.pattern, 0, type.items];
      acted = true;
    }
    if (section < points.length && count > 0 && cursor <= at) {
      cursor++;
      const out = pattern >> 15;
      pattern = ((pattern << 1) | out) & 0xffff;
      if (--counter < 0) [count, counter] = [count - 1, rules.period];
      if (out) {
        if (item >= items.length) item = 0;
        const free = objects.indexOf(null);
        if (free >= 0) {
          objects[free] = { count: from, item: items[item]! };
          origins[free] = current;
        } else {
          dropped++;
          if (current) current.dropped++;
        }
        item++;
      }
      acted = true;
    }
    return acted;
  };
  stepping({
    objects,
    control,
    stand: (k, position) => {
      const run = origins[k]!;
      spots.push({ section, position, item: objects[k]!.item, run });
      objects[k] = null;
      run.stood++;
      origins[k] = undefined;
    },
    nextSection: () => {
      [section, next] = [section + 1, 0];
    },
    events: () => {
      const own = points[section] ?? [];
      return {
        point: next < own.length ? own[next]!.position : Infinity,
        turn: section < points.length && count > 0 ? cursor : Infinity,
      };
    },
    done: () => section === points.length && objects.every((o) => o === null),
  });
  return { spots, dropped, runs };
}
