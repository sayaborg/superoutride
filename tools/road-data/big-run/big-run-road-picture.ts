/**
 * BIG RUN's road pictures ([BIG RUN road data](../../../docs/big-run-road-data.md#its-road-across)): a plan record's
 * picture, its nearest line of the road ROMs (`jaleco/road-lines`), as its road CPU picks it; the stripes
 * its rows' colors take along the road; and each road layer's palette as a stage loads it. Each table found by the
 * instruction that reads it.
 */
import { entries, instruction, long, word } from '../cpu/program-words.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { PENS, rgb555Of } from '../jaleco/palette.js';
import type { RoadNumber } from '../jaleco/road-tables.js';
import { LINES } from '../jaleco/road-lines.js';

/**
 * Where each road's CPU picks a row's picture and colors (R1's for road 1, R2's for road 2, alike but for their
 * addresses): its nearest row's picture (`nearest`), its stripes' table (`stripes`), the position its town ends at
 * (`town`).
 */
const AT: Readonly<Record<RoadNumber, { nearest: number; stripes: number; town: number }>> = Object.freeze({
  1: { nearest: 0xca8, stripes: 0xd2c, town: 0x95e },
  2: { nearest: 0xc7c, stripes: 0xd00, town: 0x94e },
});

/** A record's kind whose picture is one line its variant picks, and the variants that pick one. */
const ONE_LINE = 4;
const BLACK_VARIANT = 2;
const CLEAR_VARIANT = 6;

/**
 * The nearest line of a plan record's picture (`kind` +0x16, `variant` +0x18) in road `road`, its CPU's program
 * `program`, in the town or not (R1 0xCA8 to 0xCF0, R2 0xC7C to 0xCC4): kind 4 one line all the way, by its variant
 * (2 the line of pen 0, 6 the clear line, any other the town's line of pen 5 or the desert's of pen 7); any other kind
 * its picture's nearest line, 187 on from the line its line-kind table gives it (a word a kind's even byte offset).
 */
export function nearestLine(program: Uint8Array, road: RoadNumber, kind: number, variant: number, town: boolean) {
  const at = AT[road].nearest;
  const [base] = instruction(program, at, [0x3a3c, null, 0x302a, 0x0016, 0x0c40, ONE_LINE], "a row's line (move.w)");
  const [black] = instruction(program, at + 0x10, [0x3a3c, null, 0x0c6a, BLACK_VARIANT, 0x0018], 'the black line');
  const [clear] = instruction(program, at + 0x1e, [0x3a3c, null, 0x0c6a, CLEAR_VARIANT, 0x0018], 'the clear line');
  const [townLine] = instruction(program, at + 0x2c, [0x3a3c, null, 0x4a79, 0x000c, 0x0096], "the town's line");
  const [desertLine] = instruction(program, at + 0x3a, [0x3a3c, null], "the desert's line");
  const [disp] = instruction(program, at + 0x42, [0x41fa, null], 'the line kinds (lea pc)');
  if (kind === ONE_LINE)
    return variant === BLACK_VARIANT ? black : variant === CLEAR_VARIANT ? clear : town ? townLine : desertLine;
  if (kind % 2 !== 0) throw romDiffers(`A plan record's picture ${kind} is no table's word`);
  const line = base + ((word(program, at + 0x44 + ((disp << 16) >> 16) + kind) << 16) >> 16);
  if (line < 0 || line >= LINES) throw romDiffers(`A plan record's picture ${kind} lies past the road ROMs`);
  return line;
}

/** The position a stage's town ends at: STARTING RUN's rows are the town's before it (R1 0x95E, R2 0x94E). */
export function townEnd(program: Uint8Array, road: RoadNumber): number {
  const [high, low] = instruction(program, AT[road].town, [0x0c83, null, null], "the town's end (cmpi.l)");
  return high * 0x10000 + low;
}

/** The road positions a stripe's table spans: a row's phase is its position modulo it (R1 0xA5C: divu.w). */
export const STRIPE_PERIOD = 0x1fe;

/** Road `road`'s stripes along the road: each position of a period its row's stripe (1 to 8; R1 0xD2C, R2 0xD00). */
export function stripes(program: Uint8Array, road: RoadNumber): readonly number[] {
  const [high, low] = instruction(program, AT[road].stripes, [0x41f9, null, null], "the stripes' table (lea)");
  return Array.from({ length: STRIPE_PERIOD }, (_, k) => word(program, high * 0x10000 + low + 2 * k));
}

/** A row's picture's variant whose river line shows its other half, in its other palette entry (R1 0xCFA to 0xD28). */
const RIVER = 2;
const RIVER_ENTRIES = [0x28, 0x20] as const;
/** The desert's palette entries start here (R1 0xD48). */
const DESERT = 0x1f;
/** A stripe's bit that makes a desert's row the next entry, and a town's entries a variant (R1 0xD4E, 0xD60). */
const DESERT_STRIPE = 4;
const TOWN_ENTRIES = 4;

/**
 * A row's palette entry: a river's (kind 2) 40 where its variant is 0 and 32 else; a town's row its variant's four
 * entries on by its stripe (entries 4 × variant + stripe); a desert's its variant's past 31, and the next where its
 * stripe's bit 2 is set.
 */
export function rowEntry(kind: number, variant: number, town: boolean, stripe: number): number {
  if (kind === RIVER) return RIVER_ENTRIES[variant === 0 ? 0 : 1];
  if (town) return TOWN_ENTRIES * variant + stripe;
  return DESERT + variant + (stripe & DESERT_STRIPE ? 1 : 0);
}

/** A road layer's palette: 64 entries of 16 pens, RGB555. */
export type LayerPalette = readonly (readonly number[])[];
const ENTRIES = 64;
/** The pens a stage's loads write an entry, of its 16. */
const LOADED_PENS = 12;
/** The sky's entries in a road layer's palette, 25 to 30, and the sets of them a stage's change fades through. */
export const SKY_ENTRIES = [25, 30] as const;
const SKY_SETS = 16;

/** The entries a stage's colour records lay, 31 to 36, and a row of theirs: its first 14 pens, 28 bytes. */
export const GROUND_ENTRIES = [31, 36] as const;
export const GROUND_PENS = 14;
const GROUND_ROW = 2 * GROUND_PENS;

/** `pens` palette words from `at`, as RGB555. */
const words = (main: Uint8Array, at: number, pens: number) =>
  Array.from({ length: pens }, (_, p) => rgb555Of(word(main, at + 2 * p)));

/** The address an `lea abs.l` or `lea d(pc)` at `at` takes. */
function leaAt(main: Uint8Array, at: number, what: string) {
  if (word(main, at) === 0x41fa) {
    const [disp] = instruction(main, at, [0x41fa, null], what);
    return at + 2 + ((disp << 16) >> 16);
  }
  const [high, low] = instruction(main, at, [0x41f9, null, null], what);
  return high * 0x10000 + low;
}

/**
 * The road layers' palettes in stage `stage`, layer 0 the first road CPU's (road 1, its colors from 0x9E000) and layer
 * 1 the second's (road 2, from 0x9D800), as the main program loads them: each the road layers' palette (M 0x176A, to
 * both), its entries 1 to 24 STARTING RUN's, which no later stage replaces, the first layer's its table at M 0xB924
 * (to 0x9E020) and the second's its table at M 0xB8FA (to 0x9D820), 12 pens each; entries 31 to 36 in both its
 * stage's (M 0xB93E, 0xB8DE to 0xB97A: its first colour record's set's first six rows, 14 pens each), and the sky's
 * entries 25 to 30 its stage's first set of them (M 0xB97E), or its last, `skySet` 15, as its change ends (M 0xBC66
 * to 0xBCD6). Its colour records lay theirs over them along the stage (`roadColourSteps`).
 */
export function stagePalettes(main: Uint8Array, stage: number, skySet = 0): readonly [LayerPalette, LayerPalette] {
  if (!(skySet >= 0 && skySet < SKY_SETS)) throw new RangeError(`BIG RUN's sky has no set ${skySet}`);
  const base = leaAt(main, 0x176a, "the road layers' palette");
  const town = [leaAt(main, 0xb924, "STARTING RUN's first layer"), leaAt(main, 0xb8fa, "STARTING RUN's second layer")];
  const entry31 =
    stage === 0
      ? leaAt(main, 0xb93e, "STARTING RUN's entry 31")
      : (() => {
          const table = leaAt(main, 0xb8de, "the stages' entry 31");
          const record = word(main, table + 4 * stage) * 0x10000 + word(main, table + 4 * stage + 2);
          return word(main, record + 6) * 0x10000 + word(main, record + 8);
        })();
  const skies = leaAt(main, 0xb97e, "the stages' skies");
  const sky = word(main, skies + 8 * stage + 4) * 0x10000 + word(main, skies + 8 * stage + 6);
  const [first, last] = SKY_ENTRIES;
  const [ground, lastGround] = GROUND_ENTRIES;
  instruction(main, 0xb94a, [0x7005, 0x2750, 0x0800, 0x26d8], 'six entries of 14 pens, to both layers');
  const skyBytes = (last - first + 1) * 2 * PENS;
  return [0, 1].map((layer) =>
    Array.from({ length: ENTRIES }, (_, e) => {
      if (e >= 1 && e <= 24)
        return words(main, town[layer]! + 2 * LOADED_PENS * (e - 1), LOADED_PENS).concat(
          words(main, base + 2 * PENS * e + 2 * LOADED_PENS, PENS - LOADED_PENS),
        );
      if (e >= ground && e <= lastGround)
        return words(main, entry31 + GROUND_ROW * (e - ground), GROUND_PENS).concat(
          words(main, base + 2 * PENS * e + GROUND_ROW, PENS - GROUND_PENS),
        );
      if (e >= first && e <= last) return words(main, sky + skyBytes * skySet + 2 * PENS * (e - first), PENS);
      return words(main, base + 2 * PENS * e, PENS);
    }),
  ) as unknown as readonly [LayerPalette, LayerPalette];
}

/** How a run of a row's picture draws: as its road's surface, a line on it, its edge, the ground beside it, or clear. */
/** The position from which a stage's sky fades from its first set to its last (M 0xB97E's table, its record's +0). */
export function skyChangeAt(main: Uint8Array, stage: number): number {
  const at = leaAt(main, 0xb97e, "the stages' skies") + 8 * stage;
  return word(main, at) * 0x10000 + word(main, at + 2);
}

/** A step of a stage's road colors: from road position `at`, its two layers' palettes as its colour changes leave them. */
export interface RoadColourStep {
  readonly at: number;
  readonly palettes: readonly [LayerPalette, LayerPalette];
}

/** Where the road layers' palettes lie in the main CPU's space: road 2's (layer 1) and road 1's (layer 0). */
const LAYER_RAM = [0x9e000, 0x9d800] as const;
const LAYER_BYTES = 0x800;
const ENTRY_BYTES = 2 * PENS;

/**
 * Stage `stage`'s road colour changes as steps, the car at `speed` positions a tick from position 0, its steps those
 * before `end`. Each tick (M 0xBA84 to 0xBD48) the main program lays rows of colors over the road layers' palettes
 * (a job of longs, M 0x20C0, laid at the frame's end, M 0x4DC):
 * - in STARTING RUN alone (`$f012a` 0), from position 15,000 (M 0xBA8E), the town's (`TOWN`): two rows of 12 pens
 *   over entries 1 to 24 in turn, road 2's from 0x73240 and road 1's 0x1440 bytes on, until it has laid 0x1200
 *   bytes, eight sets of 24 rows past the one its stage loads;
 * - its colour records (`GROUND`), each 10 bytes from its stage's list (M 0xBA08, a long a stage, M 0x98C2): its
 *   position (+0, a long), the address of its set (+6, a long); from the tick the car's position reaches its own,
 *   two rows of 14 pens over entries 31 to 36 in turn in both layers, until it has laid its set, 0x5E8 bytes, nine
 *   sets of six rows, the first record from its second set (its first the one its stage loads); the next record
 *   after it (M 0xBC40);
 * - in STARTING RUN, from position 128,000 to 155,000 (M 0xBCE2), one of four rows of 8 pens over road 1's entry 31
 *   every eighth tick as its count climbs to 32, and every eighth as it falls back once the car is past it: rows 1, 2,
 *   3, 0 and then 3, 2, 1, 0 (`SHIMMER`).
 * Its sky's fade, laid between them (M 0xBC66), is its skies' (`skyChangeAt`); the sprites' colors some stages turn
 * by the clock over three stretches (M 0xBB26 to 0xBBD6) are not the road's.
 *
 * A step stands where the car is at the tick after the one that finishes a round of the entries each change lays (24
 * entries, six, or one), every change then between its rounds. A step leaving every color as it was is none.
 */
export function roadColourSteps(
  main: Uint8Array,
  stage: number,
  speed: number,
  end: number,
): readonly RoadColourStep[] {
  if (!(speed > 0)) throw new RangeError(`A car's speed of ${speed} positions a tick takes it nowhere`);
  const town = stage === 0 ? townChange(main) : null;
  const ground = groundChange(main, stage);
  const shimmer = stage === 0 ? shimmerChange(main) : null;
  const layers = stagePalettes(main, stage).map((layer) => layer.map((pens) => [...pens]));
  // A job: `longs` longs from `from` to `to`, as the frame's end lays it.
  const lay = (to: number, from: number, longs: number) => {
    const layer = LAYER_RAM.findIndex((at) => to >= at && to + 4 * longs <= at + LAYER_BYTES);
    if (layer < 0) throw romDiffers(`A colour change lays 0x${to.toString(16)}, past the road layers' palettes`);
    for (let k = 0; k < 2 * longs; k++) {
      const offset = to - LAYER_RAM[layer]! + 2 * k;
      layers[layer]![Math.floor(offset / ENTRY_BYTES)]![(offset % ENTRY_BYTES) / 2] = rgb555Of(
        word(main, from + 2 * k),
      );
    }
  };
  const steps: RoadColourStep[] = [];
  let last = JSON.stringify(layers);
  for (let tick = 0; tick * speed < end; tick++) {
    const car = tick * speed;
    const changes = [town, ground, shimmer].filter((c) => c !== null);
    const laid = changes.map((c) => c.tick(car, lay)).some(Boolean);
    if (!laid || !changes.every((c) => c.between())) continue;
    const now = JSON.stringify(layers);
    const at = (tick + 1) * speed;
    if (now === last || !(at < end)) continue;
    last = now;
    steps.push(
      Object.freeze({
        at,
        palettes: Object.freeze(
          layers.map((layer) => Object.freeze(layer.map((pens) => Object.freeze([...pens])))),
        ) as unknown as readonly [LayerPalette, LayerPalette],
      }),
    );
  }
  return Object.freeze(steps);
}

/** A change of a stage's road colors, a tick at a time: whether it laid any, and whether it is between its rounds. */
interface ColourChange {
  tick(car: number, lay: (to: number, from: number, longs: number) => void): boolean;
  between(): boolean;
}

/** The town's change: from its position, a set of 24 entries of 12 pens a round, over road 2's and road 1's. */
const TOWN = { at: 0x3a98, entries: [0x9d820, 0x9db20], rows: 0x73240, road1: 0x1440, bytes: 0x1200 } as const;

function townChange(main: Uint8Array): ColourChange {
  instruction(main, 0xba84, [0x4a79, 0x000f, 0x012a, 0x6600], 'STARTING RUN alone (tst.w $f012a)');
  instruction(main, 0xba8e, [0x0cb9, 0x0000, TOWN.at, 0x000f, 0x2a26], "the town's change's position");
  instruction(main, 0xbaae, [0x0681, 0x0007, 0x3240, 0x7405], 'its rows, 12 pens (addi.l, moveq #5)');
  instruction(main, 0xbac0, [0x0681, 0x0000, TOWN.road1], "road 1's rows (addi.l)");
  instruction(main, 0xbaf0, [0x0c80, 0x0009, 0xdb20, 0x6508, 0x4e71, 0x203c, 0x0009, 0xd820], 'entries 1 to 24');
  instruction(main, 0xbb0c, [0x0641, 0x0030, 0x33c1, 0x000f, 0x609c, 0x0c41, TOWN.bytes], 'two rows a tick, its end');
  const row = 2 * LOADED_PENS;
  let laid = 0;
  let to = TOWN.entries[0];
  return {
    tick(car, lay) {
      if (car < TOWN.at || laid >= TOWN.bytes) return false;
      for (const k of [0, 1]) {
        const from = TOWN.rows + laid + row * k;
        lay(to + ENTRY_BYTES * k, from, LOADED_PENS / 2);
        lay(to + ENTRY_BYTES * k + LAYER_BYTES, from + TOWN.road1, LOADED_PENS / 2);
      }
      laid += 2 * row;
      to += 2 * ENTRY_BYTES;
      if (to >= TOWN.entries[1]) to = TOWN.entries[0];
      return true;
    },
    between: () => to === TOWN.entries[0],
  };
}

/** A stage's colour records: their list, a record's bytes, a set's bytes, and the entries its rows lay. */
const GROUND = { list: 0xba08, record: 10, set: 0x5e8, entries: [0x9dbe0, 0x9dca0], first: 0xa8 } as const;

function groundChange(main: Uint8Array, stage: number): ColourChange {
  instruction(main, 0x98c2, [0x41fa, GROUND.list - 0x98c4], "the stages' colour records (lea pc)");
  instruction(main, 0x98f2, [0x2d7c, 0x0009, 0xdbe0, 0x0026], 'its first entry, 31');
  instruction(main, 0x9902, [0x3d7c, GROUND.first, 0x0024], 'its first record from its second set');
  instruction(main, 0xbc00, [0x7406], 'rows of 14 pens (moveq #6)');
  instruction(main, 0xbc16, [0x0681, 0x0000, 2 * GROUND_PENS], 'a row on');
  instruction(main, 0xbc40, [0x06ae, 0x0000, GROUND.record, 0x0020], 'the next record');
  if (
    word(main, 0xba52) !== GROUND.set ||
    long(main, 0xba58) !== GROUND.entries[1] ||
    long(main, 0xba60) !== GROUND.entries[0]
  )
    throw romDiffers("A colour record's set and entries are not those read");
  const records = entries(
    long(main, GROUND.list + 4 * stage),
    GROUND.record,
    (at) => long(main, at) === END,
    (at) => ({ position: long(main, at), set: long(main, at + 6) }),
  );
  let record = 0;
  let laid: number = GROUND.first;
  let to: number = GROUND.entries[0];
  return {
    tick(car, lay) {
      const r = records[record];
      if (!r || car < r.position) return false;
      for (const k of [0, 1]) {
        const from = r.set + laid + GROUND_ROW * k;
        lay(to + ENTRY_BYTES * k, from, GROUND_PENS / 2);
        lay(to + ENTRY_BYTES * k + LAYER_BYTES, from, GROUND_PENS / 2);
      }
      laid += 2 * GROUND_ROW;
      if (laid >= GROUND.set) {
        record++;
        laid = 0;
      }
      to += 2 * ENTRY_BYTES;
      if (to >= GROUND.entries[1]) to = GROUND.entries[0];
      return true;
    },
    between: () => to === GROUND.entries[0],
  };
}
/** A colour record list's end: a position no car reaches. */
const END = 0xffffff;

/** STARTING RUN's shimmer over road 1's entry 31: its stretch, its count's top, its four rows of 8 pens. */
const SHIMMER = { from: 0x1f400, to: 0x25d78, top: 0x20, every: 8, rows: 0xbd4e, entry: 0x9e3e0 } as const;

function shimmerChange(main: Uint8Array): ColourChange {
  instruction(main, 0xbce2, [0x0c80, 0x0001, 0xf400], 'its stretch');
  instruction(main, 0xbcec, [0x0c80, 0x0002, 0x5d78], 'its stretch');
  instruction(main, 0xbcf6, [0x0c6e, SHIMMER.top, 0x0034], 'its count');
  instruction(main, 0xbd30, [0x203c, 0x0000, SHIMMER.rows, 0x0281, 0x0000, 0x0018], 'its rows');
  instruction(main, 0xbd40, [0x203c, 0x0009, 0xe3e0, 0x7403], "road 1's entry 31, 8 pens");
  let count = 0;
  return {
    tick(car, lay) {
      if (car < SHIMMER.from) return false;
      if (car < SHIMMER.to ? count >= SHIMMER.top : count === 0) return false;
      count += car < SHIMMER.to ? 1 : -1;
      if (count % SHIMMER.every !== 0) return false;
      lay(SHIMMER.entry, SHIMMER.rows + 2 * (count & 0x18), 4);
      return true;
    },
    between: () => true,
  };
}
