/**
 * CISCO HEAT's road colours ([CISCO HEAT road data](../../../docs/cisco-heat-road-data.md#its-colours)): a row's entry
 * of its road layer's palette, by its plan record's variant and its stripe along the road, and each road layer's palette
 * as a stage loads it, its sky's entries as they fade. Each table found by the instruction that reads it.
 */
import { instruction, long, word } from '../cpu/program-words.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { PENS, rgb555Of } from '../jaleco/palette.js';
import type { RoadNumber, RoadPlanRecord } from '../jaleco/road-tables.js';
import { STAGES } from './cisco-heat-backgrounds.js';

/** The road positions a stripe's table spans: a row's phase is its position modulo it (R1 0x161E, R2 0x160E: divu.w). */
export const STRIPE_PERIOD = 0x1fe;
const PHASE_AT: Readonly<Record<RoadNumber, number>> = Object.freeze({ 1: 0x161e, 2: 0x160e });

/** A row word's bits that pick its entry of its layer's palette, of its 64. */
const ENTRY_BITS = 0x3f;

/**
 * Where road `road`'s CPU's program `program` reads its rows' stripes (R1 and R2 0x19AC to 0x19DE, alike but for their
 * tables: R1's 0x1018E, R2's 0x10192), the phase its position's modulo `STRIPE_PERIOD`.
 */
export function stripesTable(program: Uint8Array, road: RoadNumber): number {
  instruction(
    program,
    PHASE_AT[road],
    [0x2003, 0x80fc, STRIPE_PERIOD, 0x4840, 0x33c0, 0x000c, 0x0084],
    "a row's phase (divu.w)",
  );
  const [high, low] = instruction(
    program,
    0x19ac,
    [0x41f9, null, null, 0x322a, 0x001a, 0xd279, 0x000c, 0x0084, 0x0281, 0x0000, 0xfffe, 0x3230, 0x1800],
    "the stripes' table (lea.l, its record's +0x1A and the phase)",
  );
  instruction(program, 0x19c6, [0x302a, 0x0018, 0x0240, 0x00ff, 0xd041], "the record's variant (+0x18, andi.w #$ff)");
  return high * 0x10000 + low;
}

/**
 * A row's entry of its layer's palette at position `position` in plan record `record` of road `road`, its CPU's program
 * `program`: the word of its stripes' table at its record's stripes' word (+0x1A) plus the position's phase, to an even
 * byte, plus its variant's low byte (+0x18), the word's bits 0 to 5. Its bit 6, set only by variants 0x42 and 0x43, is
 * not read.
 */
export function rowEntry(program: Uint8Array, road: RoadNumber, record: RoadPlanRecord, position: number): number {
  const phase = ((position % STRIPE_PERIOD) + STRIPE_PERIOD) % STRIPE_PERIOD;
  const stripe = word(program, stripesTable(program, road) + ((record.stripes + phase) & 0xffff & 0xfffe));
  return ((record.variant & 0xff) + stripe) & ENTRY_BITS;
}

/** The variant from which a row past the nearest takes its variant's entry alone (R1 0x243A, R2 0x243E: cmpi.w #$3F). */
const FIXED_VARIANT = 0x3f;
/** Where each road CPU reads it, beside its stripe's word (R1 0x2432, R2 0x2436), and between two rows' depths. */
const FIXED_AT: Readonly<Record<RoadNumber, number>> = Object.freeze({ 1: 0x2432, 2: 0x2436 });

/**
 * A row's entry as road `road`'s CPU's program `program` draws its rows past the nearest (R1 0x2412 to 0x244A, a row
 * alone; R1 0x26CE to 0x26E4, the rows between two depths): `rowEntry`'s, but where its record's variant's low byte is
 * 0x3F or more, that byte's bits 0 to 5 alone, its stripes not read (kind 12's 0x3F, kind 14's 0x42 and 0x43). Its
 * nearest row alone takes `rowEntry`'s whatever its variant.
 */
export function drawnEntry(program: Uint8Array, road: RoadNumber, record: RoadPlanRecord, position: number): number {
  instruction(
    program,
    FIXED_AT[road],
    [0x322a, 0x0018, 0x0241, 0x00ff, 0x0c41, FIXED_VARIANT, 0x6500, 0x0008, 0x0241, ENTRY_BITS, 0x4240],
    "a row's fixed entry (cmpi.w #$3F, andi.w #$3F, clr.w d0)",
  );
  const variant = record.variant & 0xff;
  return variant >= FIXED_VARIANT ? variant & ENTRY_BITS : rowEntry(program, road, record, position);
}

/** A road layer's palette: 64 entries of 16 pens, RGB555. */
export type LayerPalette = readonly (readonly number[])[];
const ENTRIES = 64;
/** The entries of a stage's own colors (1 to 14, their two copies on to 42), and STAGE 3's more (43 to 56). */
const STAGE_ENTRIES = 14;
/** A stage's color's pens as its table holds them, 14 an entry; pens 14 and 15 are the palette's own. */
const STAGE_PENS = 14;
/** The sky's entries, 57 to 62, and the sets its stage's fade steps through after its first. */
export const SKY_ENTRIES = [57, 62] as const;
export const LAST_SKY_SET = 8;
/** The stage, of 0 to 4, that loads entries 43 to 56 too (M 0xEE00: cmpi.w #2), and the one whose fade both layers take. */
const MORE_ENTRIES_STAGE = 2;
const BOTH_FADE_STAGE = 4;

/** The address an `lea d(pc), a0` or `lea abs.l, a0` at `at` takes. */
function leaAt(main: Uint8Array, at: number, what: string) {
  if (word(main, at) === 0x41fa) {
    const [disp] = instruction(main, at, [0x41fa, null], `${what} (lea pc)`);
    return at + 2 + ((disp << 16) >> 16);
  }
  const [high, low] = instruction(main, at, [0x41f9, null, null], `${what} (lea.l)`);
  return high * 0x10000 + low;
}

/** `pens` palette words from `at`, as RGB555. */
const words = (main: Uint8Array, at: number, pens: number) =>
  Array.from({ length: pens }, (_, p) => rgb555Of(word(main, at + 2 * p)));

/**
 * The road layers' palettes in stage `stage` (layer 0 the first road CPU's, at 0xBB800; layer 1 the second's, at
 * 0xBC800), alike, as the main program loads them:
 * - both its palette from M 0x1A27C (M 0x2730: 0x800 bytes);
 * - at its start (M 0xEDCE) its colors from the first address of its list (M 0xDC7E, a long a stage), 14 entries of 14
 *   pens (28 bytes each), pens 14 and 15 left: entries 1 to 14 as they are (M 0xEE44); 15 to 28 their pens 0 to 8 and
 *   pens 9 to 13 their pen 6 (M 0xEE78); 29 to 42 their pens 0, 1, 6 and 8 to 13 and pens 2 to 5 and 7 their pen 6 (M
 *   0xEEB4). STAGE 3 loads its list's colors as entries 43 to 56 as they are, and entries 1 to 42 from M 0x13EF94's
 *   (M 0xEE0C to 0xEE3E);
 * - the sky's entries 57 to 62 its first set of 16 pens each from M 0xDB2A's table (a long a stage, M 0xED9C), or
 *   its set `skySet` (1 to `LAST_SKY_SET`, the sets one after another), as its fade lays it over layer 0, and in STAGE 5
 *   over both (`skyFade`).
 * Its colour changes along it lay their colors over them (`colourSteps`).
 */
export function stagePalettes(main: Uint8Array, stage: number, skySet = 0): readonly [LayerPalette, LayerPalette] {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES))
    throw new RangeError(`CISCO HEAT has no stage ${stage}`);
  if (!(Number.isInteger(skySet) && skySet >= 0 && skySet <= LAST_SKY_SET))
    throw new RangeError(`CISCO HEAT's sky has no set ${skySet}`);
  const base = leaAt(main, 0x2730, "the road layers' palette");
  instruction(
    main,
    0x2736,
    [0x43f9, 0x000b, 0xb800, 0x45f9, 0x000b, 0xc800, 0x303c, 0x01ff, 0x22d0, 0x24d8],
    'both layers',
  );
  const list = leaAt(main, 0xedce, "the stages' colors");
  instruction(main, 0xedfa, [0x2070, 0x0000, 0x2050], "its list's first colors (movea.l)");
  instruction(main, 0xee00, [0x0c79, MORE_ENTRIES_STAGE, 0x000f, 0x011a], "STAGE 3's more entries (cmpi.w)");
  instruction(main, 0xee0e, [0x45f9, 0x000b, 0xbd60], "STAGE 3's entries 43 to 56 (lea.l)");
  const third = leaAt(main, 0xee3e, "STAGE 3's entries 1 to 42");
  instruction(main, 0xee48, [0x45f9, 0x000b, 0xb820, 0x47f9, 0x000b, 0xc820], 'entries 1 to 42 (lea.l)');
  copies(main);
  const own = long(main, long(main, list + 4 * stage));
  const colors = stage === MORE_ENTRIES_STAGE ? third : own;
  const skies = leaAt(main, 0xed52, "the stages' skies");
  instruction(main, 0xeda2, [0x43f9, 0x000b, 0xbf20, 0x45f9, 0x000b, 0xcf20], "the sky's entries 57 to 62 (lea.l)");
  instruction(
    main,
    0xeefe,
    [...Array.from({ length: 8 }, () => [0x24d0, 0x22d8]).flat(), 0x4e75],
    'an entry of 16 pens',
  );
  const sky = long(main, skies + 4 * stage) + SKY_SET_BYTES * skySet;
  const [first, last] = SKY_ENTRIES;
  const layer = (n: 0 | 1): LayerPalette =>
    Array.from({ length: ENTRIES }, (_, e) => {
      const kept = words(main, base + 2 * PENS * e, PENS);
      const from = (at: number) => words(main, at, STAGE_PENS);
      if (e >= 1 && e <= 3 * STAGE_ENTRIES) {
        const k = (e - 1) % STAGE_ENTRIES;
        const pens = from(colors + 2 * STAGE_PENS * k);
        const made = e <= STAGE_ENTRIES ? pens : e <= 2 * STAGE_ENTRIES ? secondEntry(pens) : thirdEntry(pens);
        return [...made, ...kept.slice(STAGE_PENS)];
      }
      if (stage === MORE_ENTRIES_STAGE && e > 3 * STAGE_ENTRIES && e <= 4 * STAGE_ENTRIES)
        return [...from(own + 2 * STAGE_PENS * (e - 3 * STAGE_ENTRIES - 1)), ...kept.slice(STAGE_PENS)];
      if (e >= first && e <= last) {
        const faded = n === 0 || stage === BOTH_FADE_STAGE || skySet === 0;
        const at = (faded ? sky : long(main, skies + 4 * stage)) + 2 * PENS * (e - first);
        return words(main, at, PENS);
      }
      return kept;
    });
  return [layer(0), layer(1)];
}

/** An entry 15 to 28 made from its color's pens: pens 9 to 13 its pen 6. */
const secondEntry = (pens: readonly number[]) => pens.map((p, i) => (i >= 9 ? pens[6]! : p));
/** An entry 29 to 42 made from its color's pens: pens 2 to 5 and 7 its pen 6. */
const thirdEntry = (pens: readonly number[]) => pens.map((p, i) => ((i >= 2 && i <= 5) || i === 7 ? pens[6]! : p));

/** A sky's set: its six entries of 16 pens. */
const SKY_SET_BYTES = (SKY_ENTRIES[1] - SKY_ENTRIES[0] + 1) * 2 * PENS;

/** The three loops that make entries 1 to 42 from a stage's colors (M 0xEE54, 0xEE7C, 0xEEB8), as `stagePalettes` reads them. */
function copies(main: Uint8Array) {
  const pair = [0x24d0, 0x26d8];
  const next = [0x584a, 0x584b];
  instruction(main, 0xee54, [...Array.from({ length: 7 }, () => pair).flat(), ...next], 'entries 1 to 14 (14 pens)');
  instruction(
    main,
    0xee7c,
    [
      0x3028,
      0x000c,
      ...Array.from({ length: 4 }, () => pair).flat(),
      0x34d0,
      0x36d8,
      ...Array(5).fill(0x34c0),
      ...Array(5).fill(0x36c0),
      0xd0fc,
      0x000a,
      ...next,
    ],
    'entries 15 to 28 (pens 0 to 8, then pen 6)',
  );
  instruction(
    main,
    0xeeb8,
    [
      0x3028,
      0x000c,
      ...pair,
      0x5048,
      ...Array(4).fill(0x34c0),
      ...Array(4).fill(0x36c0),
      ...pair,
      0x3540,
      0xfffe,
      0x3740,
      0xfffe,
      ...Array.from({ length: 3 }, () => pair).flat(),
      ...next,
    ],
    'entries 29 to 42 (pens 2 to 5 and 7 their pen 6)',
  );
}

/** A stage's sky's fade: from where it begins, positions, over how many ticks its sets lay, and the layers it lays over. */
export interface SkyFade {
  readonly at: number;
  readonly ticks: number;
  readonly layers: readonly (0 | 1)[];
}

/**
 * A stage's sky's fade (M 0xEF62): once the car's position passes its stage's (M 0xEFF6, a long a stage, M 0xDB16), it
 * lays its sky's next sets over entries 57 to 62 16 bytes a tick (`moveq #3`, four longs) for 0x600 bytes, eight sets
 * in 96 ticks, over layer 0, and in STAGE 5 over layer 1 too (M 0xEFA4).
 */
export function skyFade(main: Uint8Array, stage: number): SkyFade {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES))
    throw new RangeError(`CISCO HEAT has no stage ${stage}`);
  const starts = leaAt(main, 0xdb16, "the skies' fades");
  instruction(main, 0xdb1c, [0x2d70, 0x0000, 0x005a], "its fade's start (move.l to $5a)");
  const [bytes] = instruction(main, 0xef82, [0x3d7c, null, 0x0054], "its fade's bytes (move.w to $54)");
  const [step] = instruction(main, 0xefe2, [0x046e, null, 0x0054], "a tick's bytes (subi.w)");
  instruction(main, 0xef9c, [0x7403], 'four longs a tick (moveq #3)');
  instruction(main, 0xefa4, [0x0c79, BOTH_FADE_STAGE, 0x000f, 0x011a], 'the stage whose fade both layers take');
  if (bytes !== LAST_SKY_SET * SKY_SET_BYTES || step !== 16)
    throw romDiffers(`A sky's fade lays ${bytes} bytes by ${step}`);
  return Object.freeze({
    at: long(main, starts + 4 * stage),
    ticks: bytes / step,
    layers: Object.freeze(stage === BOTH_FADE_STAGE ? [0, 1] : [0]) as readonly (0 | 1)[],
  });
}

/**
 * The layer whose sky the screen shows: the second road's, layer 1, which the board draws over the first's with pen 15
 * clear ([Its two layers](../../../docs/cisco-heat-road-data.md#its-rows-run-on-its-code)). MAME shows it: STAGE 1's sky
 * keeps layer 1's first set past its fade, which lays over layer 0 alone.
 */
export const SHOWN_SKY_LAYER = 1;

/** A stage's sky's fade as its screen shows it: where it begins before `end` and lays over the shown layer; else none. */
export function shownSkyFade(main: Uint8Array, stage: number, end: number): SkyFade | null {
  const fade = skyFade(main, stage);
  return fade.at < end && fade.layers.includes(SHOWN_SKY_LAYER) ? fade : null;
}

/** A colour change along a stage: its list, its kind, its position and the address of its colours. */
export interface ColourChange {
  /** `position` where the car's position passing its own takes it (M 0xF21C), `corner` where a right angle does (M 0xF03C). */
  readonly list: 'position' | 'corner';
  readonly kind: number;
  readonly position: number;
  readonly colours: number;
}

/** A colour change's record: a word its kind, a long its position, a long its colours' address. */
const CHANGE_BYTES = 10;
/** A corner list's end: its kind's word. */
const CHANGES_END = 0xffff;
/** The most records a list may hold before its end is taken as not found. */
const MOST_CHANGES = 64;

/**
 * Stage `stage`'s colour changes (M 0xF00A, each tick: `bsr` its fade, then its position list's, then its corners'),
 * each list's 10-byte records (`addi.l #$a` past one taken, M 0xF3E4, M 0xF20C):
 * - its position list (M 0xF21C), its list's at M 0xDC7E from its second long (M 0xEDF0: `addi.l #4`), each taken once
 *   the car's position reaches its own (M 0xF244: `cmp.l $2(a0)`), to the record whose position's top bit is set (M
 *   0xF236: `tst.l`, `bmi`);
 * - its corners' list (M 0xDB3E, a long a stage, M 0xEDD2), one a right angle in its order, taken as the car turns it
 *   (M 0xF03C) and as the turn ends (M 0xF0B4), to the record whose kind is 0xFFFF.
 * Each list passes STAGE 3 over (M 0xF01C, M 0xF226: `cmpi.w #2`) only while `$f0022` is 0 (M 0xF012, M 0xF21C:
 * `tst.w`, `bne`). It is 0 in the attract demo and never in a race, so that a race takes both lists in every stage.
 */
export function colourChanges(main: Uint8Array, stage: number): readonly ColourChange[] {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES))
    throw new RangeError(`CISCO HEAT has no stage ${stage}`);
  instruction(main, 0xf00a, [0x6100, null, 0x6100, null], 'its fade and its position list each tick (bsr)');
  for (const [at, list] of [
    [0xf012, 'its corners'],
    [0xf21c, 'its position list'],
  ] as const)
    instruction(
      main,
      at,
      [0x4a79, 0x000f, 0x0022, 0x6600, 0x000e, 0x0c79, MORE_ENTRIES_STAGE, 0x000f, 0x011a],
      `${list} in a race in every stage (tst.w $f0022, bne, cmpi.w)`,
    );
  const positions = leaAt(main, 0xedce, "the stages' colors");
  const [disp] = instruction(main, 0xedd2, [0x43fa, null], "the stages' corners' colors (lea pc)");
  const corners = 0xedd4 + ((disp << 16) >> 16);
  instruction(main, 0xedf0, [0x06b9, 0x0000, 0x0004, 0x000f, 0x4ca0], 'its position list from its second long');
  instruction(main, 0xf236, [0x4aa8, 0x0002, 0x6b00], "its position list's end (tst.l, bmi)");
  instruction(main, 0xf244, [0xb0a8, 0x0002], "a record's position (cmp.l $2(a0))");
  instruction(main, 0xf3e4, [0x06ae, 0x0000, CHANGE_BYTES, 0x0020], 'past a position record (addi.l #$a)');
  instruction(main, 0xf20c, [0x06ae, 0x0000, CHANGE_BYTES, 0x002a], 'past a corner record (addi.l #$a)');
  const read = (list: ColourChange['list'], from: number, ends: (at: number) => boolean) => {
    const changes: ColourChange[] = [];
    for (let at = from; !ends(at); at += CHANGE_BYTES) {
      if (changes.length === MOST_CHANGES) throw romDiffers(`STAGE ${stage + 1}'s ${list} colour changes do not end`);
      changes.push(
        Object.freeze({ list, kind: word(main, at), position: long(main, at + 2), colours: long(main, at + 6) }),
      );
    }
    return changes;
  };
  return Object.freeze([
    ...read('position', long(main, positions + 4 * stage) + 4, (at) => long(main, at + 2) >= 0x80000000),
    ...read('corner', long(main, corners + 4 * stage), (at) => word(main, at) === CHANGES_END),
  ]);
}

/** A step of a stage's road colors: from road position `at`, its two layers' palettes as its colour changes leave them. */
export interface ColourStep {
  readonly at: number;
  readonly palettes: readonly [LayerPalette, LayerPalette];
}

/** A stage's colour changes (`colourChanges`) laid as steps, and those of them the car takes before its end. */
export interface ColourSteps {
  readonly changes: readonly ColourChange[];
  readonly steps: readonly ColourStep[];
  readonly taken: readonly ColourChange[];
}

/** How far ahead of the car a right angle's mark puts the car in its turn, positions (M 0x61F6: `addi.l #$4e20`). */
const TURN_REACH = 0x4e20;
/** The tick of a turn from which its corners' record lays its first colors (M 0xF068: `subi.w #$e`). */
const TURN_DELAY = 14;
/** A change's colors laid in all: 0x930 bytes, 84 colors (M 0xF264, M 0xF0E2), or kind 2's 0x188, 14 (M 0xF286). */
const COLOURS = 0x930 / (2 * STAGE_PENS);
const SHORT_COLOURS = 0x188 / (2 * STAGE_PENS);
/** The kind whose colors are few, and the corners' kind laid over entries 43 to 56 (M 0xF12E: `cmpi.w #1`). */
const SHORT_KIND = 2;
const MORE_KIND = 1;
/** The first entry of a round of a kind's entries: 1, or 43 for those over entries 43 to 56. */
const FIRST_ENTRY = 1;
const MORE_ENTRY = 3 * STAGE_ENTRIES + 1;

/**
 * Stage `stage`'s colour changes (`colourChanges`) laid as steps, the car at `speed` positions a tick from position 0,
 * its right angles' marks `marks` in their order, its steps those before `end`. The original lays a change's colors
 * one or two a tick, each from its address on, 28 bytes a color, entry after entry; a round of its entries, the step
 * its last lays, is one change at once, its colors those it leaves (K, 2026-12-09):
 * - its position list (M 0xF21C), from the tick its car reaches its record's position: kind 0 and 2 an entry a second
 *   tick, its color over entry e in both layers and, the tick after, made over layer 1's entry e + 14 (as entries 15 to
 *   28 are) and layer 0's e + 28 (as 29 to 42 are), from entry 1 round entries 1 to 14 (M 0xF2CA to 0xF394): kind 0's
 *   84 colors six rounds, 168 ticks, kind 2's 14 one round; any other kind's 84 colors a tick over entries 43 to 56 in
 *   both layers (M 0xF398), six rounds of 14;
 * - its corners' list (M 0xF03C, 0xF0B4), a record a right angle in its order: the car in its turn from where its mark
 *   lies `TURN_REACH` ahead (M 0x6260) to its mark, from its turn's fourteenth tick its first 14 colors over layer 0's
 *   entries 1 to 14, a tick each (M 0xF070); once its turn ends, its colors two a tick over both layers' entries 1 to
 *   14, or kind 1's 43 to 56 (M 0xF136, 0xF19C), kind 2's 14 one round, every other kind's 84 six rounds of seven ticks.
 *   Its next record waits for it to end (M 0xF214).
 *
 * A step stands where its position, or its turn's start or end, lies plus its ticks at `speed`, the tick that lays its
 * last included. A step leaving every color as it was is none.
 */
export function colourSteps(
  main: Uint8Array,
  stage: number,
  marks: readonly number[],
  speed: number,
  end: number,
): ColourSteps {
  if (!(speed > 0)) throw new RangeError(`A car's speed of ${speed} positions a tick takes it nowhere`);
  const changes = colourChanges(main, stage);
  const taken = new Set<ColourChange>();
  const steps: ColourStep[] = [];
  for (const [at, what] of [
    [0xf068, [0x0441, TURN_DELAY]],
    [0x6260, [0x33fc, 0x0001, 0x000f, 0x025e]],
    [0x61f6, [0x0680, 0x0000, TURN_REACH]],
    [0xf264, [0x3d7c, 0x0930, 0x0024]],
    [0xf286, [0x3d7c, 0x0188, 0x0024]],
    [0xf12e, [0x0c47, MORE_KIND]],
  ] as const)
    instruction(main, at, [...what], "a colour change's colors and ticks");
  const layers = stagePalettes(main, stage).map((layer) => layer.map((pens) => [...pens]));
  const colourAt = (change: ColourChange, k: number) => words(main, change.colours + 2 * STAGE_PENS * k, STAGE_PENS);
  const lay = (layer: 0 | 1, entry: number, pens: readonly number[]) => {
    layers[layer]![entry] = [...pens, ...layers[layer]![entry]!.slice(STAGE_PENS)];
  };
  const frozen = () =>
    Object.freeze(layers.map((layer) => Object.freeze(layer.map((pens) => Object.freeze([...pens]))))) as unknown as [
      LayerPalette,
      LayerPalette,
    ];
  let last = JSON.stringify(layers);
  const step = (at: number) => {
    const now = JSON.stringify(layers);
    if (now === last || !(at < end)) return;
    last = now;
    steps.push(Object.freeze({ at, palettes: frozen() }));
  };
  const positions = changes.filter((c) => c.list === 'position');
  const corners = changes.filter((c) => c.list === 'corner');
  if (corners.length > marks.length)
    throw romDiffers(`STAGE ${stage + 1} has more corners' colour changes than right angles`);
  // A step's place: where its record's position, or its turn's start or end, lies, and its ticks at `speed` from the
  // tick the car first reaches it to the one that lays its last, that tick included.
  const placed = (from: number, tick: number) => from + (tick - Math.ceil(from / speed) + 1) * speed;
  const colours = (change: ColourChange) => (change.kind === SHORT_KIND ? SHORT_COLOURS : COLOURS);
  // The change its position list lays: its record, its colors laid, its entry and the ticks it has laid them.
  let byPosition: { change: ColourChange; laid: number; entry: number; ticks: number } | null = null;
  let nextPosition = 0;
  // Its corners' list: its record, its turn's ticks, whether its first colors are laid, and once its turn ends its
  // colors laid and its entry.
  let corner = 0;
  let turned = 0;
  let waiting = false;
  let ending: { laid: number; entry: number } | null = null;
  const turning = (car: number) => marks.some((m) => m - TURN_REACH <= car && car < m);
  for (let tick = 0; tick * speed < end; tick++) {
    const car = tick * speed;
    const next = positions[nextPosition];
    if (!byPosition && next && car >= next.position) {
      taken.add(next);
      const entry = next.kind === 0 || next.kind === SHORT_KIND ? FIRST_ENTRY : MORE_ENTRY;
      byPosition = { change: next, laid: 0, entry, ticks: 0 };
    }
    if (byPosition) {
      const job = byPosition;
      const pens = colourAt(job.change, job.laid);
      const first = job.entry;
      if (job.change.kind !== 0 && job.change.kind !== SHORT_KIND) {
        lay(0, job.entry, pens);
        lay(1, job.entry, pens);
        job.laid++;
        job.entry++;
      } else if (job.ticks++ % 2 === 0) {
        lay(0, job.entry, pens);
        lay(1, job.entry, pens);
      } else {
        lay(1, job.entry + STAGE_ENTRIES, secondEntry(pens));
        lay(0, job.entry + 2 * STAGE_ENTRIES, thirdEntry(pens));
        job.laid++;
        job.entry++;
      }
      const round = job.entry === (first >= MORE_ENTRY ? MORE_ENTRY : FIRST_ENTRY) + STAGE_ENTRIES;
      if (round) {
        job.entry -= STAGE_ENTRIES;
        step(placed(job.change.position, tick));
      }
      if (job.laid === colours(job.change)) {
        byPosition = null;
        nextPosition++;
      }
    }
    const record = corners[corner];
    if (!record) continue;
    const mark = marks[corner]!;
    if (waiting && !turning(car)) {
      waiting = false;
      taken.add(record);
      ending = { laid: 0, entry: record.kind === MORE_KIND ? MORE_ENTRY : FIRST_ENTRY };
    }
    if (ending) {
      const first = record.kind === MORE_KIND ? MORE_ENTRY : FIRST_ENTRY;
      for (const k of [0, 1]) {
        const pens = colourAt(record, ending.laid + k);
        lay(0, ending.entry + k, pens);
        lay(1, ending.entry + k, pens);
      }
      ending.laid += 2;
      ending.entry += 2;
      if (ending.entry === first + STAGE_ENTRIES) {
        ending.entry = first;
        step(placed(mark, tick));
      }
      if (ending.laid === colours(record)) {
        ending = null;
        corner++;
        turned = 0;
      }
      continue;
    }
    if (waiting || !turning(car)) continue;
    const k = ++turned - TURN_DELAY;
    if (k < 0) continue;
    if (k === STAGE_ENTRIES) {
      waiting = true;
      continue;
    }
    lay(0, FIRST_ENTRY + k, colourAt(record, k));
    if (k === STAGE_ENTRIES - 1) step(placed(mark - TURN_REACH, tick));
  }
  return Object.freeze({ changes, steps: Object.freeze(steps), taken: Object.freeze([...taken]) });
}
