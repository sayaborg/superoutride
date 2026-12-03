/**
 * CISCO HEAT's road rows checked against its road CPUs' own code ([Original road
 * data](../../docs/original-road-data.md#rules-of-the-originals), [CISCO HEAT road
 * data](../../docs/cisco-heat-road-data.md#its-road-across)): `row-ticks` runs each road CPU's frame (its two routines
 * its main loop calls) on `cpu-68000` tick by tick, the car at the original's top speed from a stage's start, and
 * compares what its program writes with what this tool reads of it: the layers' palettes its main program loads with
 * `stagePalettes`, its nearest row's line and entry with `nearestLine` and `rowEntry`, the second road's rows with
 * `rowsAt` and every other row's entry with `drawnEntry`; with `--draw` it draws the road layers at the places named as the
 * board shows them. It writes nothing but those pictures, under `reference-media/cisco-heat/research/`.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';
import { Cpu68000 } from './cpu/cpu-68000.js';
import { instruction, sword, word } from './cpu/program-words.js';
import { romDiffers } from './shared/conversion-errors.js';
import { command, readSource, zipOptions, type RoadDataCommands } from './road-data-commands.js';
import { inputError } from '../authoring/authoring-error.js';
import { arcRoad } from './jaleco/road-heights.js';
import { LINE_PIXELS } from './jaleco/road-lines.js';
import { roadTables, type RoadNumber, type RoadPlanRecord } from './jaleco/road-tables.js';
import { STAGES } from './cisco-heat/cisco-heat-backgrounds.js';
import { readCiscoHeatScreen, rowsAt, stageEnd } from './cisco-heat/cisco-heat-screen-frames.js';
import { depthPinhole, SCREEN_ROWS } from './cisco-heat/cisco-heat-camera.js';
import { nearestLine } from './cisco-heat/cisco-heat-road-picture.js';
import { drawnEntry, rowEntry, stagePalettes, type LayerPalette } from './cisco-heat/cisco-heat-road-colours.js';
import { CISCO_HEAT_TABLES, speedometerKmh } from './cisco-heat/cisco-heat-road.js';
import { rgb555Of } from './jaleco/palette.js';
import {
  assembleCiscoHeatMain,
  assembleCiscoHeatRoadCpu,
  assembleCiscoHeatRoadLines,
  CISCO_HEAT_ROMS,
} from './cisco-heat/cisco-heat-rom.js';

/** A road CPU's work RAM, its shared RAM with the main CPU, its road layer's RAM and its watchdog. */
const RAM = 0xc0000;
const RAM_BYTES = 0x4000;
const SHARED = 0x40000;
const LAYER = 0x80000;
const WATCHDOG = 0x100000;
/** Its program's second half, which it addresses from 0x200000. */
const HIGH = 0x200000;
const HALF = 0x40000;
/** Where its main loop copies the main program's words (`$f0202` on, through shared 2) each frame, 0x24 bytes. */
const FROM_MAIN = 0xc00a0;
const MAIN_BYTES = 0x24;
/** Its rows' words, a word a row of its 224 from the screen's row 16: line, scroll, entry and priority. */
const ROW_SCROLL = 0xc1c00;
const ROW_ATTRIBUTE = 0xc1e00;
const ROW_LINE = 0xc2000;
const ROWS = 224;
/** The rows the board shows (MAME's description: rows 16 to 231), its nearest the last. */
const SHOWN = 216;
/** The nearest row's line (`$c21ae`), written before its entry. */
const NEAREST_LINE = 0xc21ae;
/** The lines past a picture's that its program draws: a road off the screen (0x7F9), and a picture of one line. */
const OFF_SCREEN = 0x7f9;
/** A row's entry's bits, of its layer's palette; its priority's (MAME's description: 5 to 7 drawn below the planes). */
const ENTRY_BITS = 0x3f;
const FAR_PRIORITY = 5;
/** The variant from which a row's entry is its variant's alone, its stripes not read (R1 0x243A: cmpi.w #$3F). */
const FIXED_VARIANT = 0x3f;
/** A pen drawn clear where a layer is drawn so. */
const CLEAR = 15;
/** A depth at which its far rows' stripes wrap: they take a depth modulo 1,024 (its table at R1 0x317A). */
const DEPTH_WRAP = 1024;
/** A run's first ticks, which hold what a frame before them would have left, not compared. */
const SETTLING = 2;
/** Ticks run before a place drawn, from a run's start there. */
const LEAD_TICKS = 32;
/** The car's lateral, units right of the second road's centre: the centre of its lane right of the middle. */
const LANE = 71;
/** Where its pictures go. */
const PICTURES = 'reference-media/cisco-heat/research';

/** An instruction this command watches, found at its first road CPU's address or 4 bytes on (the second's). */
function watched(program: Uint8Array, at: number, words: readonly number[], what: string): number {
  for (const shift of [0, 4]) if (words.every((w, k) => word(program, at + shift + 2 * k) === w)) return at + shift;
  throw romDiffers(`The road CPU's program holds no ${what} at 0x${at.toString(16)}`);
}

/** What a row's word holds as the board reads it. */
interface Row {
  readonly line: number;
  readonly scroll: number;
  readonly attribute: number;
}

/** A row of the original's, its entry, as its program writes it at its depth ahead of the car. */
interface WrittenEntry {
  readonly depth: number;
  readonly entry: number;
  /** Whether its record's variant is 0x3F or more, its entry the variant's alone (R1 0x243A, 0x26D2). */
  readonly fixed: boolean;
}

/**
 * A road CPU running its program's frame as its main loop does (R1 0x46E to 0x4D4): the main program's words copied to
 * its RAM, then its two routines; the first frame after its start (R1 0x5DC). Watched: its nearest row's entry (R1
 * 0x19DE), each row's rise as it places it (0x2174) and each row's entry as it writes it (0x24E4 a row alone, 0x2704 and
 * 0x2768 rows between two of its depths).
 */
function roadCpu(image: Uint8Array) {
  const program = image.subarray(0, HALF);
  instruction(program, 0x486, [0x41f9, SHARED >>> 16, 2, 0x43f9, FROM_MAIN >>> 16, FROM_MAIN & 0xffff], 'its copy');
  const [initHigh, initLow] = instruction(program, 0x5dc, [0x4ef9, null, null], 'its start (jmp)');
  const [aHigh, aLow, bHigh, bLow] = instruction(
    program,
    0x4ac,
    [0x4eb9, null, null, 0x4eb9, null, null],
    "its frame's routines (jsr, jsr)",
  );
  const cpu = new Cpu68000(program, new Uint8Array(RAM_BYTES), RAM, [
    { start: SHARED, bytes: new Uint8Array(0x8000) },
    { start: LAYER, bytes: new Uint8Array(0x800) },
    { start: WATCHDOG, bytes: new Uint8Array(2) },
    { start: HIGH, bytes: image.slice(HALF) },
  ]);
  const at = {
    nearest: watched(program, 0x19de, [0x33c0, 0x000c, 0x1fae], "nearest row's entry"),
    place: watched(program, 0x2174, [0x4846, 0x33c6, 0x000c, 0x010e], "row's place"),
    alone: watched(program, 0x24e4, [0x3143, 0x0400, 0x4e75], "row's line, alone"),
    fixed: watched(program, 0x2704, [0x3905, 0x51c8], "row's fixed entry, between depths"),
    striped: watched(program, 0x2768, [0x3903, 0x51c8], "row's striped entry, between depths"),
  };
  const w = (a: number) => cpu.ramRead(a - RAM, 2);
  let started = false;
  return {
    /**
     * A frame with the car at `position`, `lateral` units right of the second road's centre, in `stage`: the main's
     * words all 0 but its road shown ($f020c), its first frame's start ($f020e), the lateral ($f0208, its negative), the
     * position ($f0210) and the stage ($f021a). Its rows, the nearest row's line and entry, each row's rise by its index
     * and each row's entry written.
     */
    frame(stage: number, position: number, lateral: number) {
      for (let k = 0; k < MAIN_BYTES; k += 2) cpu.ramWrite(FROM_MAIN - RAM + k, 2, 0);
      cpu.ramWrite(0xc00a6 - RAM, 2, -lateral & 0xffff);
      cpu.ramWrite(0xc00aa - RAM, 2, 1);
      cpu.ramWrite(0xc00ac - RAM, 2, started ? 0 : 1);
      cpu.ramWrite(0xc00ae - RAM, 4, position >>> 0);
      cpu.ramWrite(0xc00b8 - RAM, 2, stage);
      if (!started) cpu.call(initHigh * 0x10000 + initLow);
      started = true;
      let nearest: { line: number; entry: number } | null = null;
      const rises = new Map<number, number>();
      const entries: WrittenEntry[] = [];
      const watch = new Map<number, (c: Cpu68000) => void>([
        [at.nearest, (c) => void (nearest = { line: w(NEAREST_LINE), entry: c.d[0]! & 0xffff })],
        [at.place, (c) => void rises.set(c.d[6]! >>> 16, (c.d[2]! << 16) >> 16)],
        [
          at.alone,
          (c) =>
            entries.push({
              depth: sword(program, c.a[3]!),
              entry: c.d[0]! & ENTRY_BITS,
              fixed: (word(program, c.a[2]! + 0x18) & 0xff) >= FIXED_VARIANT,
            }),
        ],
        [at.fixed, (c) => entries.push({ depth: c.d[6]! & 0xffff, entry: c.d[5]! & ENTRY_BITS, fixed: true })],
        [at.striped, (c) => entries.push({ depth: c.d[6]! & 0xffff, entry: c.d[3]! & ENTRY_BITS, fixed: false })],
      ]);
      cpu.call(aHigh * 0x10000 + aLow, { watch });
      cpu.call(bHigh * 0x10000 + bLow, { watch });
      const rows: Row[] = Array.from({ length: ROWS }, (_, r) => ({
        line: w(ROW_LINE + 2 * r),
        scroll: w(ROW_SCROLL + 2 * r),
        attribute: w(ROW_ATTRIBUTE + 2 * r),
      }));
      return { rows, nearest: nearest as { line: number; entry: number } | null, rises, entries };
    },
  };
}

/**
 * The road layers' palettes as the main program loads them (M 0x2730 to 0x2752, both layers from M 0x1A27C; M 0xED4A
 * to 0xEDCC, its stage's colors and its sky's first set), run on its own code over its palette RAM (0xB8000), its
 * stage in `$f011a`: the program stopped where its first loop ends (an `rts` put at M 0x2754 in a copy of it).
 */
function loadedPalettes(main: Uint8Array, stage: number): [LayerPalette, LayerPalette] {
  const program = main.slice();
  instruction(program, 0x2754, [0x4eb9, 0x0000, 0xebb0], 'the call after its first loop (jsr)');
  program.set([0x4e, 0x75], 0x2754);
  const palette = new Uint8Array(0x8000);
  const cpu = new Cpu68000(program, new Uint8Array(0x10000), 0xf0000, [
    { start: 0xb8000, bytes: palette },
    { start: 0x82000, bytes: new Uint8Array(0x400) },
  ]);
  cpu.ramWrite(0x11a, 2, stage);
  cpu.call(0x2730);
  cpu.call(0xed4a, { skip: new Set([0xeb9e]) });
  const layer = (base: number): LayerPalette =>
    Array.from({ length: 64 }, (_, e) =>
      Array.from({ length: 16 }, (_, p) => rgb555Of(word(palette, base + 32 * e + 2 * p))),
    );
  return [layer(0x3800), layer(0x4800)];
}

/** The first of each kind of difference found, and how many. */
class Unlike {
  readonly counts: Record<string, number> = {};
  readonly first: Record<string, unknown> = {};
  /** The most a value read departs from the original's, by kind. */
  readonly most: Record<string, number> = {};
  /** Where a value read departs most from the original's, by kind. */
  readonly worst: Record<string, unknown> = {};
  add(kind: string, where: { readonly code: number; readonly read: number; readonly [more: string]: unknown }) {
    this.counts[kind] = (this.counts[kind] ?? 0) + 1;
    this.first[kind] ??= where;
    const by = Math.abs(where.code - where.read);
    if (by > (this.most[kind] ?? -1)) [this.most[kind], this.worst[kind]] = [by, where];
  }
  get none() {
    return Object.keys(this.counts).length === 0;
  }
}

/** A row's difference's kind by its rows: by 1, 2 to 3, 4 to 15, or more. */
const rowsBy = (by: number) => (by <= 1 ? 'rowsBy1' : by <= 3 ? 'rowsBy2to3' : by <= 15 ? 'rowsBy4to15' : 'rowsByMore');

/** The road layers as the board draws them, `rows` of each, in their palettes: a 256 × 216 picture, RGB. */
function drawLayers(lines: Uint8Array, rows: readonly (readonly Row[])[], palettes: readonly LayerPalette[]) {
  const [width, height] = [256, SHOWN];
  const out = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      // Where no layer draws, the tile planes or the background: a check.
      let color = ((x >> 3) + (y >> 3)) & 1 ? [64, 64, 72] : [96, 96, 104];
      for (const layer of [0, 1]) {
        const row = rows[layer]![y]!;
        const px = (x + row.scroll) % LINE_PIXELS;
        const byte = lines[(row.line & 0x7ff) * (LINE_PIXELS / 2) + (px >> 1)]!;
        const pen = px & 1 ? byte & 15 : byte >> 4;
        // MAME's description: the first layer's far rows are drawn opaque, all else with pen 15 clear.
        if (pen === CLEAR && !(layer === 0 && ((row.attribute >> 8) & 7) >= FAR_PRIORITY)) continue;
        const c = palettes[layer]![row.attribute & ENTRY_BITS]![pen]!;
        color = [(c >> 10) & 31, (c >> 5) & 31, c & 31].map((v) => Math.round((v * 255) / 31));
      }
      out.set(color, 3 * (y * width + x));
    }
  return { width, height, out };
}

/** A picture written as a PNG at 3 pixels a row, its pixels 7/6 as wide as high as the board shows them. */
async function writePicture(file: string, picture: ReturnType<typeof drawLayers>) {
  const scale = 3;
  const [width, height] = [Math.round((picture.width * scale * 7) / 6), picture.height * scale];
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = 3 * (Math.floor(y / scale) * picture.width + Math.floor((x * picture.width) / width));
      png.data.set([...picture.out.subarray(from, from + 3), 255], 4 * (y * width + x));
    }
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, PNG.sync.write(png));
}

/** A place named to draw: `<stage>:<position>`, its stage of 1 to 5. */
function places(value: string | undefined) {
  if (value === undefined) return [];
  return value.split(',').map((place) => {
    const [stage, position] = place.split(':').map(Number);
    if (!(Number.isInteger(stage) && stage! >= 1 && stage! <= STAGES && Number.isInteger(position) && position! >= 0))
      throw inputError('/--draw', `A place to draw is <stage 1 to ${STAGES}>:<position>, not ${place}`);
    return { stage: stage! - 1, position: position! };
  });
}

export const ROW_TICKS_COMMANDS: RoadDataCommands = Object.freeze({
  'row-ticks': command(
    { ...zipOptions(CISCO_HEAT_ROMS), '--stage': 'value', '--kmh': 'value', '--lateral': 'value', '--draw': 'value' },
    async function* (options) {
      const { set } = await readSource(CISCO_HEAT_ROMS, options);
      const main = assembleCiscoHeatMain(set);
      const images = [assembleCiscoHeatRoadCpu(set, 0), assembleCiscoHeatRoadCpu(set, 1)] as const;
      const cpus = [images[0].subarray(0, HALF), images[1].subarray(0, HALF)] as const;
      const lines = assembleCiscoHeatRoadLines(set);
      const screen = readCiscoHeatScreen(cpus[0]);
      const sight = Math.max(...screen.depths);
      // A unit of speed gains the road a position a tick: at the speedometer's top, 160 units.
      const kmh = options.has('--kmh') ? Number(options.get('--kmh')) : speedometerKmh(main) * 160;
      const step = Math.round(kmh / speedometerKmh(main));
      const lateral = options.has('--lateral') ? Number(options.get('--lateral')) : LANE;
      if (!(step > 0 && Number.isFinite(lateral))) throw inputError('/--kmh', 'The speed and lateral must be numbers');
      const only = options.has('--stage') ? Number(options.get('--stage')) - 1 : null;
      if (only !== null && !(Number.isInteger(only) && only >= 0 && only < STAGES))
        throw inputError('/--stage', `CISCO HEAT has stages 1 to ${STAGES}`);
      const drawn = places(options.get('--draw'));
      const inputs = { step, kmh, lateral, yaw: 0, pitch: 0, horizon: 0, turn: 0, rightAngle: 0 };
      let failed = false;
      for (let stage = 0; stage < STAGES; stage++) {
        if (only !== null && stage !== only) continue;
        const ats = drawn.filter((d) => d.stage === stage);
        if (drawn.length && !ats.length) continue;
        const end = stageEnd(main, cpus, stage);
        const tables = ([1, 2] as const).map((road) =>
          roadTables(cpus[road - 1]!, CISCO_HEAT_TABLES, road, stage, end + sight),
        );
        const second = arcRoad(tables[1]!.profile, end + sight);
        // The second road with its angle 0, as its program raises its rows where its camera does not tilt.
        const levelled = { height: second.height, run: second.run, angle: () => 0, departure: second.departure };
        const marks = levelMarks(cpus[1], stage);
        const levelAt = (p: number) => marks.filter((m) => m.start <= p).at(-1)?.level ?? false;
        const recordAt = (road: RoadNumber, p: number): RoadPlanRecord => {
          const plan = tables[road - 1]!.plan;
          let k = 0;
          while (k + 1 < plan.length && plan[k + 1]!.start <= p) k++;
          return plan[k]!;
        };
        // The palettes, as the main program's code loads them, against `stagePalettes`.
        const loaded = loadedPalettes(main, stage);
        const read = stagePalettes(main, stage);
        const unlike = new Unlike();
        loaded.forEach((layer, l) =>
          layer.forEach((pens, e) =>
            pens.forEach((c, p) => {
              if (c !== read[l]![e]![p])
                unlike.add('palette', { layer: l, entry: e, pen: p, code: c, read: read[l]![e]![p]! });
            }),
          ),
        );
        const compared = { nearest: 0, rows: 0, levelRows: 0, entries: 0 };
        const unread = {
          scroll: [Infinity, -Infinity],
          priorities: {} as Record<number, number>,
          fixedRows: 0,
          farRows: 0,
        };
        const runs = ats.length
          ? ats.map((a) => ({ from: Math.max(0, a.position - LEAD_TICKS * step), to: a.position, draw: true }))
          : [{ from: 0, to: end, draw: false }];
        let ticks = 0;
        for (const run of runs) {
          const roads = [roadCpu(images[0]), roadCpu(images[1])];
          let shown: Row[][] = [];
          for (let p = run.from, tick = 0; ; p = Math.min(p + step, run.to), tick++) {
            const frames = roads.map((r) => r.frame(stage, p, lateral));
            shown = frames.map((f) => f.rows);
            ticks++;
            // Its first frames hold what the frame before left (the pitch's and the rise's last values): not compared.
            if (tick >= SETTLING)
              frames.forEach((f, k) => {
                const road = (k + 1) as RoadNumber;
                const where = { stage: stage + 1, road, position: p, tick };
                const record = recordAt(road, p);
                if (f.nearest && f.nearest.line !== OFF_SCREEN) {
                  compared.nearest++;
                  const line = nearestLine(cpus[k]!, record.kind);
                  if (f.nearest.line !== line)
                    unlike.add('nearestLine', { ...where, kind: record.kind, code: f.nearest.line, read: line });
                  const entry = rowEntry(cpus[k]!, road, record, p);
                  if ((f.nearest.entry & ENTRY_BITS) !== entry && f.nearest.entry !== 0x500)
                    unlike.add('nearestEntry', {
                      ...where,
                      variant: record.variant,
                      code: f.nearest.entry & ENTRY_BITS,
                      read: entry,
                    });
                }
                for (const e of f.entries) {
                  compared.entries++;
                  const at = p + e.depth;
                  const entry = drawnEntry(cpus[k]!, road, recordAt(road, at), at);
                  if (e.fixed) unread.fixedRows++;
                  if (e.depth >= DEPTH_WRAP) unread.farRows++;
                  if (e.entry !== entry)
                    unlike.add(e.fixed ? 'entryFixed' : e.depth >= DEPTH_WRAP ? 'entryFar' : 'entry', {
                      ...where,
                      depth: e.depth,
                      variant: recordAt(road, at).variant,
                      code: e.entry,
                      read: entry,
                    });
                }
                for (const row of f.rows.slice(0, SHOWN)) {
                  if (row.line === 0 && row.scroll === 0 && row.attribute === 0) continue;
                  unread.scroll = [Math.min(unread.scroll[0]!, row.scroll), Math.max(unread.scroll[1]!, row.scroll)];
                  const priority = (row.attribute >> 8) & 7;
                  unread.priorities[priority] = (unread.priorities[priority] ?? 0) + 1;
                }
                // The second road's rows against `rowsAt`: the row k up from the nearest at its rise.
                if (road === 2) {
                  const rows = rowsAt(screen, second, p);
                  // As its program draws them: its camera tilted by the road's angle under the car only where the
                  // car's profile record is not marked level.
                  const level = levelAt(p);
                  if (level) compared.levelRows++;
                  const drawn = level ? rowsAt(screen, levelled, p) : rows;
                  for (const [k, up] of f.rises) {
                    // A row the original shows: its nearest row's, less its index and its rise, within its screen.
                    if (!(SHOWN - 1 - k - up >= 0 && SHOWN - 1 - k - up < SHOWN)) continue;
                    compared.rows++;
                    const model = SCREEN_ROWS - 1 - k - rows[k - 1]!;
                    if (up !== model)
                      unlike.add(rowsBy(Math.abs(up - model)), { ...where, level, row: k, code: up, read: model });
                    const unmarked = SCREEN_ROWS - 1 - k - drawn[k - 1]!;
                    if (up !== unmarked)
                      unlike.add(`level${rowsBy(Math.abs(up - unmarked)).replace(/^r/, 'R')}`, {
                        ...where,
                        level,
                        row: k,
                        code: up,
                        read: unmarked,
                      });
                  }
                }
              });
            if (p >= run.to) break;
          }
          if (run.draw) {
            const file = path.join(PICTURES, `row-ticks-${stage + 1}-${run.to}.png`);
            await writePicture(file, drawLayers(lines, shown, loaded));
            yield { picture: file, stage: stage + 1, position: run.to };
          }
        }
        failed ||= !unlike.none;
        yield {
          stage: stage + 1,
          ticks,
          compared,
          unlike: unlike.counts,
          most: unlike.most,
          worst: unlike.worst,
          first: unlike.first,
          unread: { ...unread, lineOffsets: lineOffsets(cpus[0]) },
        };
      }
      yield { ok: !failed, inputs };
    },
    [CISCO_HEAT_ROMS],
  ),
});

/**
 * The second road's profile records' level marks in stage `stage`, from its road CPU's program `program`: a record whose
 * +0x16 has its top bit set (R2 0x17D8, R1 0x15DC: `tst.w $16(a5)`, `bmi`) is one under which neither road CPU tilts its
 * camera by the road's angle, its rows raised by the road's height ahead alone (R1 0x2126: `$c009a` set).
 */
function levelMarks(program: Uint8Array, stage: number) {
  instruction(program, 0x17d8, [0x4a6d, 0x0016, 0x6b00], "the second road's level mark (tst.w $16(a5), bmi)");
  const at = CISCO_HEAT_TABLES.stageTables[1];
  const [disp] = instruction(program, at, [0x41fa, null], "the second road's stage tables (lea pc)");
  const table = at + 2 + ((disp << 16) >> 16) + 16 * stage;
  const [starts, records] = [8, 12].map((k) => word(program, table + k) * 0x10000 + word(program, table + k + 2));
  const marks: { start: number; level: boolean }[] = [];
  for (let k = 0; ; k++) {
    const start = word(program, starts! + 4 * k) * 0x10000 + word(program, starts! + 4 * k + 2);
    if (start === 0xffffffff || (k > 0 && start <= marks.at(-1)!.start)) break;
    marks.push({ start, level: (word(program, records! + PROFILE_BYTES * k + 0x16) & 0x8000) !== 0 });
  }
  return marks;
}

/** A profile record's bytes. */
const PROFILE_BYTES = 24;

/**
 * Which line of a picture a row draws, unread by the conversion: its kind's first line (R1 0x2848) plus its word of
 * the table at R1 0x23A0E at its depth (a word each two positions), 294 at the nearest; how far from 294 times the
 * pinhole's scale at that depth it lies.
 */
function lineOffsets(road1: Uint8Array) {
  const [high, low] = instruction(road1, 0x2474, [0x41f9, null, null], "a row's line by its depth (lea.l)");
  const table = high * 0x10000 + low;
  const { behind } = depthPinhole(road1);
  let most = 0;
  for (let z = 0; z < 4096; z += 2) {
    const offset = word(road1, table + z);
    most = Math.max(most, Math.abs(offset - (294 * behind) / (behind + z)));
  }
  return { table, nearest: word(road1, table), farthest: word(road1, table + 4094), mostFromScale: +most.toFixed(2) };
}
