import assert from 'node:assert/strict';
import test from 'node:test';
import { crc32, deflateRawSync } from 'node:zlib';
import { readZip } from '../../tools/originals/shared/zip.ts';
import { assemblePrograms } from '../../tools/originals/outrun/outrun-rom.ts';
import { RomSet } from '../../tools/originals/shared/rom-set.ts';
import { interleave } from '../../tools/originals/cpu/program-words.ts';
import {
  OUTRUN_HEIGHT_TABLES,
  readSceneryType,
  readStage,
  stageLength,
} from '../../tools/originals/outrun/outrun-road.ts';
import {
  paletteRgb555,
  pathTurn,
  readHeightTable,
  roadWidths,
} from '../../tools/originals/out-run-hardware/road-tables.ts';
import { anchorPoint, OUTRUN_SPRITES, spritePixels, spriteWords } from '../../tools/originals/sega-16/sprite-pixels.ts';
import { driveTable, smooth } from '../../tools/originals/out-run-hardware/height-procedure.ts';
import { rowsOf } from '../../tools/originals/out-run-hardware/hills.ts';
import { centreLaneAt, drivenLanes, UNIT_METRES } from '../../tools/originals/outrun/outrun-cross-section.ts';
import { composite } from '../../tools/originals/shared/two-roads.ts';
import { stageSpan } from '../../tools/originals/outrun/outrun-pieces.ts';
import { goalFigurePlacements } from '../../tools/originals/outrun/outrun-goal-figures.ts';
import { outrunRoad, routeName, stationOf } from '../../tools/originals/outrun/outrun-layout.ts';
import { readScenery, roadObjects } from '../../tools/originals/outrun/outrun-scenery.ts';
import { standsFrom } from '../../tools/originals/turbo-outrun/turbo-outrun-scenery.ts';
import { phaseUnit, positionMetres } from '../../tools/originals/out-run-hardware/clock.ts';
import { writtenCourse } from '../../tools/originals/shared/conversion.ts';
import { VECTOR_RESOLUTION } from '../../tools/originals/shared/shared-constants.ts';
import { normalizeCoursePositions } from '../../tools/authoring/course-joints.ts';
import { readCourseDocument } from '../../src/course/course-document.ts';
import { OUTRUN_ROUTES } from '../../tools/originals/outrun/outrun-constants.ts';
import { OUTRUN_ROAD } from '../../tools/originals/outrun/outrun-constants.ts';
import { writer } from './program-writer.mjs';

// Road data readers on hand-made bytes: CI holds no ROM.

/**
 * OUTRUN's clock as its program holds it ([The programs' clock](../../docs/original-road-data.md#the-programs-clock)), with
 * its heights' procedure's counts ([Hills](../../docs/original-road-data.md#hills)).
 */
const CLOCK = {
  step: 0x12f,
  frames: 2,
  lines: 512,
  heights: {
    gain: 12,
    end: 255,
    rampEnd: 254,
    slide: 4,
    slideEntries: 6,
    restart: 1,
    level: 0x240,
    bottomRow: 223,
    rowWords: 16,
  },
};
const POSITION_METRES = positionMetres(CLOCK);

/** A zip archive of `files` ({name, data, deflate}), as an archiver writes one. */
function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data, deflate } of files) {
    const body = deflate ? deflateRawSync(data) : Buffer.from(data);
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, body);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, directory, end]));
}

test('a zip archive is read, stored and deflated, each file checked against its CRC-32', async () => {
  const a = new Uint8Array([1, 2, 3, 4]),
    b = new Uint8Array(1000).map((_, i) => i % 7);
  const files = await readZip(
    zip([
      { name: 'outrun/a.bin', data: a },
      { name: 'b.bin', data: b, deflate: true },
    ]),
  );
  assert.deepEqual(
    files.map(({ name, data }) => [name, data]),
    [
      ['a.bin', a],
      ['b.bin', b],
    ],
  );
  const broken = zip([{ name: 'a.bin', data: a }]);
  broken[30 + 'a.bin'.length] ^= 0xff;
  await assert.rejects(() => readZip(broken), /CRC-32/);
  // Two files of one name in two folders are both read: a ROM is found by its CRC-32, not its name.
  const twice = zip([
    { name: 'outrun/a.bin', data: a },
    { name: 'other/a.bin', data: b },
  ]);
  assert.deepEqual(
    (await readZip(twice)).map((f) => f.data),
    [a, b],
  );
});

test('a program interleaves its even and odd ROMs, and a ROM set of other CRCs is refused', () => {
  assert.deepEqual(interleave(new Uint8Array([1, 3]), new Uint8Array([2, 4])), new Uint8Array([1, 2, 3, 4]));
  const files = [{ name: 'epr-10380b.133', crc: 0, data: new Uint8Array(0x10000) }];
  assert.throws(
    () => assemblePrograms(new RomSet('outrun', [files])),
    /The ROM set has no epr-10380b\.133 of MAME outrun \(CRC 1f6cadad, 65536 bytes\)/,
  );
});

test('a palette word is RGB555: four bits a channel over its shared low bit', () => {
  // Grey 148, 156 and 247 in 8-bit levels: 18, 19 and 30 a channel.
  assert.equal(paletteRgb555(0x0999), (18 << 10) | (18 << 5) | 18);
  assert.equal(paletteRgb555(0x7999), (19 << 10) | (19 << 5) | 19);
  assert.equal(paletteRgb555(0x0fff), (30 << 10) | (30 << 5) | 30);
  assert.equal(paletteRgb555(0x1003), (7 << 10) | 0);
});

/** Hand-made programs holding one stage, 0x3C, its path and height table 211. */
function programs() {
  const main = new Uint8Array(0x40000),
    sub = new Uint8Array(0x40000);
  const m = writer(main),
    s = writer(sub);
  const block = 0x30000;
  m.long(0xe528 + 0x3c * 4, block);
  // Colors: sky, centre line, lane lines, edges, surface, ground.
  const colorTables = [0x30100, 0x30110, 0x30120, 0x30130, 0x30140, 0x30150];
  colorTables.forEach((address, k) => m.long(block + 4 * k, address));
  m.put(0x30140, [0x7999, 0x0999, 0x7999, 0x0999]);
  m.put(0x30120, [0x7999, 0x0fff, 0x7999, 0x0fff]);
  m.long(block + 24, 0x30200);
  m.long(block + 28, 0x30300);
  m.long(block + 32, 0x30400);
  // Curves: straight from 0, left R60 from 100, straight from 300, then the end mark.
  [
    [0, 0, 1],
    [100, 60, 3],
    [300, 0, 1],
  ].forEach((record, i) => m.put(0x30200 + 6 * i, record));
  m.put(0x30200 + 18, [0xffff]);
  // A width toward 300 at speed −8, a height of table 211, then the end mark.
  [
    [50, 1, 300, -8],
    [120, 0, 211, 0],
  ].forEach((point, i) => m.put(0x30300 + 8 * i, point));
  m.put(0x30300 + 16, [0x7fff]);
  // Scenery: three objects of type 5 from position 10.
  m.put(0x30400, [10]);
  main[0x30402] = 3;
  main[0x30403] = 5;
  m.put(0x30404, [0x7fff]);
  // The path, its bytes in the word before it: straight ahead to 100, then turning left by 1/60 rad a position.
  s.long(0x1224 + 0x3c * 4, 0x10000);
  s.put(0x10000 - 2, [4 * 0x904]);
  for (let i = 0; i < 0x904; i++) {
    const angle = i <= 100 ? 0 : Math.min(i - 100, 200) / 60;
    s.put(0x10000 + 4 * i, [Math.round(4096 * Math.cos(angle)), Math.round(4096 * Math.sin(angle))]);
  }
  // Height table 211: kind 0, step 3, factors 2 and 1, entries [0 ×6, 576, 576, −576 ×3, 0 ×6], then −1.
  s.long(OUTRUN_HEIGHT_TABLES + 211 * 4, 0x20000);
  sub.set([0, 3, 2, 1], 0x20000);
  s.put(0x20004, [0, 0, 0, 0, 0, 0, 576, 576, -576, -576, -576, 0, 0, 0, 0, 0, 0, -1]);
  // Scenery type 5: frequency 0b1010…, two entries.
  m.long(0x1a43c + 5 * 4, 0x30500);
  m.put(0x30500, [0xaaaa, 8]);
  main.set([0x03, 0xf0, 0x01, 0x00, 7, 42, 9, 3], 0x30504);
  main.set([0x10, 0x20, 0xff, 0x80, 0, 43, 0, 4], 0x3050c);
  // Every stage's length, the program's comparison of the road position: 1948.
  m.put(0x870a, [0x0c79, 0x079c, 0x0026, 0x0006]);
  return { main, sub };
}

test("a stage's block is read: colors, curves, widths and heights, scenery and its road path", () => {
  const p = programs();
  const stage = readStage(p, 0x3c);
  assert.equal(stage.block, 0x30000);
  assert.deepEqual(stage.colors.surface.words, [0x7999, 0x0999, 0x7999, 0x0999]);
  assert.deepEqual(
    stage.colors.laneLines.rgb555.map((c) => c & 31),
    [19, 30, 19, 30],
  );
  assert.deepEqual(stage.curves, [
    { position: 0, radius: 0, kind: 1 },
    { position: 100, radius: 60, kind: 3 },
    { position: 300, radius: 0, kind: 1 },
  ]);
  assert.deepEqual(stage.widthsHeights, [
    { position: 50, kind: 1, value: 300, speed: -8 },
    { position: 120, kind: 0, value: 211, speed: 0 },
  ]);
  assert.deepEqual(stage.scenery, [{ position: 10, count: 3, type: 5 }]);
  assert.equal(stage.path.x.length, 0x904);
  // The path turns left 1/60 rad a position over the curve: its radius is 60 positions.
  assert.ok(Math.abs(pathTurn(stage.path, 0, 100)) < 1e-9);
  assert.ok(Math.abs(pathTurn(stage.path, 100, 300) - 200 / 60) < 1e-3);
});

test('a height table is read by its kind, and an unknown kind is refused', () => {
  const p = programs();
  assert.deepEqual(readHeightTable(p.sub, 211, OUTRUN_HEIGHT_TABLES), {
    address: 0x20000,
    kind: 0,
    step: 3,
    descent: 2,
    ascent: 1,
    entries: [0, 0, 0, 0, 0, 0, 576, 576, -576, -576, -576, 0, 0, 0, 0, 0, 0],
  });
  p.sub[0x20000] = 9;
  assert.throws(() => readHeightTable(p.sub, 211, OUTRUN_HEIGHT_TABLES), /unknown kind 9/);
});

test("a scenery type's entries are read up to its last entry's offset", () => {
  const type = readSceneryType(programs().main, 5);
  assert.equal(type.frequency, 0xaaaa);
  assert.deepEqual(type.entries, [
    { flags: 0x03, x: -16, y: 0x0100, unknown: [7, 9], sprite: 42, palette: 3 },
    { flags: 0x10, x: 32, y: -128, unknown: [0, 0], sprite: 43, palette: 4 },
  ]);
});

test('a scenery type that brings out nothing is refused', () => {
  const { main } = programs();
  writer(main).put(readSceneryType(main, 5).address, [0]);
  assert.throws(() => readSceneryType(main, 5), /brings out nothing/);
});

test('an object at a line the approach table never advances is refused, not waited for', () => {
  assert.throws(() => standsFrom(new Uint8Array(0x100000), 1, CLOCK), /never reaches the car/);
});

test("a stage's length is read from the program's comparison of the road position, which is checked", () => {
  const main = new Uint8Array(0x10000);
  const w = writer(main);
  w.put(0x870a, [0x0c79, 0x079c, 0x0026, 0x0006]);
  assert.equal(stageLength(main), 1948);
  w.put(0x870a, [0x4e71]);
  assert.throws(() => stageLength(main), /does not compare/);
});

/** `table` run alone at 293 km/h from the level road, and the road's rows at each of `positions` past its start. */
function drivenRows(table, positions) {
  const { windows, ...run } = driveTable(
    9,
    () => table,
    CLOCK,
    () => 293,
    CLOCK.heights.level,
    positions,
  );
  return { ...run, rows: windows.map((w) => rowsOf(w, CLOCK.heights)) };
}

test("the original's hills: level road tops at row 151, a crest's window raises it, and holds count down by tick", async () => {
  const { roadTop, tableRuns } = await import('../../tools/originals/out-run-hardware/hills.ts');
  // Level: 223 − 512 × 576 × 16 / 65536.
  assert.equal(roadTop(CLOCK, CLOCK.heights.level, [], 0), 151);
  // A raised horizon of 864: 223 − 108.
  assert.equal(roadTop(CLOCK, 864, [], 0), 115);
  // Kind 1's entry of −192 on every segment: the road falls away ahead, its top at row 172.1.
  assert.ok(Math.abs(roadTop(CLOCK, CLOCK.heights.level, Array(6).fill(16 * -192), 0) - 172.12) < 0.01);
  // A kind 1 table of step 20 rises over ceil((254 × 20 − 1) / 12) = 424 phase units; at 293 km/h a tick advances
  // 1.3547 positions and the phase word 13 or 14, counting a wait of 255 down by 7 or 8 from a carry of 0, held through
  // the tick that takes it below 0: 34 ticks.
  const valley = { kind: 1, step: 20, wait: 255, entries: [-192, -192] };
  const [run] = tableRuns([{ position: 1, kind: 0, value: 9, speed: 0 }], new Map([[9, valley]]), () => 293, CLOCK);
  assert.ok(Math.abs(run.rise - 1 - 424 * phaseUnit(CLOCK)) < 1e-12);
  assert.ok(Math.abs(run.holdEnd - run.rise - 34 * ((293 * 0x12f) / 65536)) < 1e-9);
  // At 1 km/h a tick gains the phase word 0 or 1, 12 of the count, under the step of 20: the wait is never counted down,
  // and the run is refused rather than left to run without end.
  assert.throws(
    () => tableRuns([{ position: 1, kind: 0, value: 9, speed: 0 }], new Map([[9, valley]]), () => 1, CLOCK),
    RangeError,
  );
  // A kind 0 table [0 ×6, 576, 576, −576 ×3, 0 ×6]: its crest at row 112.5 near 40 positions on; level after.
  const crest = {
    kind: 0,
    step: 3,
    descent: 3,
    ascent: 3,
    entries: [0, 0, 0, 0, 0, 0, 576, 576, -576, -576, -576, 0, 0, 0, 0, 0, 0],
  };
  const positions = Array.from({ length: 800 }, (_, i) => i / 4);
  const tops = drivenRows(crest, positions).rows.map((rows) => Math.min(...rows));
  const least = Math.min(...tops);
  assert.ok(Math.abs(least - 112.5) < 0.1);
  assert.ok(Math.abs(positions[tops.indexOf(least)] - 39.5) <= 0.5);
  assert.equal(tops.at(-1), 151);
  // A point reached while a table runs is dropped, and one naming table 0 asks for nothing.
  const taken = tableRuns(
    [
      { position: 0.5, kind: 0, value: 0, speed: 0 },
      { position: 1, kind: 0, value: 211, speed: 0 },
      { position: 50, kind: 0, value: 1, speed: 0 },
    ],
    new Map([
      [211, crest],
      [1, valley],
    ]),
    () => 293,
    CLOCK,
  );
  assert.deepEqual(
    taken.map(({ number, start }) => [number, start]),
    [[211, 1]],
  );
});

test("the hills' kinds 1 to 3 as the original's windows, each segment's slope held at one row a line", async () => {
  const { roadTop, SLOPE_LIMIT } = await import('../../tools/originals/out-run-hardware/hills.ts');
  const positions = Array.from({ length: 1600 }, (_, i) => i / 4);
  // A window's rows from its seven segments' slopes (16.16 rows a line), nearest first: each line's word the slopes
  // summed × 16 ÷ 65536, its row 223 − the word ÷ 16. At the share 0x100 the segments are 255, 128, 64, 32, 16, 8 and
  // 9. The 63 nearest lines are smoothed, and so are those about each segment whose slope is not the one before it
  // (counted from the far end, 0x200 less the lines before it plus its number, an eighth of it either way, no fewer than
  // 6 lines): the others are the window's as they are.
  const isWindow = (rows, slopes) => {
    const smoothed = new Set(Array.from({ length: 63 }, (_, line) => line)),
      raw = [];
    let sum = 0;
    [255, 128, 64, 32, 16, 8, 9].forEach((lines, k) => {
      const index = 512 - raw.length + k,
        half = index >> 3;
      if (k > 0 && slopes[k] !== slopes[k - 1] && half >= 6)
        for (let line = 511 - index - half; line <= 511 - index + half; line++) smoothed.add(line);
      for (let n = 0; n < lines; n++) {
        sum += slopes[k];
        raw.push(223 - Math.floor((sum * 16) / 65536) / 16);
      }
    });
    const plain = raw.map((_, line) => line).filter((line) => !smoothed.has(line));
    assert.ok(plain.length > 250);
    assert.deepEqual(
      plain.map((line) => rows[line]),
      plain.map((line) => raw[line]),
    );
  };
  // Kind 3: its first six entries slid in, each its share run to 255 over 4 whatever its step, as a kind 0 table of
  // step 4 slides them: six × ceil((255 × 4 − 1) / 12) = 510 phase units; then its hold and return, then level.
  const entries = [16, -32, 48, -64, 80, -96, 112, 112, 112, 112, 112, 0, 112];
  const hill = { kind: 3, step: 20, value: 255, entries };
  const { rows, end } = drivenRows(hill, positions);
  const slid = drivenRows({ kind: 0, step: 4, descent: 1, ascent: 1, entries: entries.slice(0, 12) }, positions).rows;
  const slide = 510 * phaseUnit(CLOCK);
  positions.forEach((p, n) => {
    if (p < slide) assert.deepEqual(rows[n], slid[n]);
    else if (p >= end) isWindow(rows[n], Array(7).fill(16 * CLOCK.heights.level));
  });
  // Kind 1 holding: its entry 1 × the full share ÷ 16 (96 × 255 >> 4 = 1530) added to every segment's slope in turn.
  const valley = { kind: 1, step: 20, wait: 255, entries: [-192, 96] };
  const k1 = drivenRows(valley, positions);
  const holding = positions.findIndex((p) => p > k1.holdStart && p < k1.holdEnd);
  isWindow(
    k1.rows[holding],
    Array.from({ length: 7 }, (_, k) => Math.min(16 * CLOCK.heights.level + 1530 * k, SLOPE_LIMIT)),
  );
  // Its smoothed lines, worked apart from the program: about the window's near end, and about its first three corners.
  assert.deepEqual(
    [5, 31, 222, 271, 365, 366, 437, 449].map((line) => k1.rows[holding][line]),
    [222.25, 218.5625, 191.1875, 184.25, 168.9375, 168.75, 155.9375, 153.5625],
  );
  // Kind 2 holding: segment 0's slope alone, carried on: the level road of a base raised by 1530 ÷ 16; it holds as kind
  // 1 does.
  const k2 = drivenRows({ ...valley, kind: 2 }, positions);
  isWindow(k2.rows[holding], Array(7).fill(16 * CLOCK.heights.level + 1530));
  assert.equal(k2.holdEnd - k2.holdStart, k1.holdEnd - k1.holdStart);
  // A segment's slope past one row a line is held there, the next increment added to it. A falling one is not held:
  // falling 1.5 rows a line over segment 0's 255 lines, the road climbs back at most a row a line over the other 257,
  // its top the nearest line's row (held at a row a line, it would end 2 rows above it).
  const steep = 16 * CLOCK.heights.level;
  assert.equal(roadTop(CLOCK, (-1.5 * SLOPE_LIMIT) / 16, [4 * SLOPE_LIMIT, 0, 0, 0, 0, 0], 0), 223);
  assert.equal(
    roadTop(CLOCK, CLOCK.heights.level, [SLOPE_LIMIT, 0, 0, 0, 0, -SLOPE_LIMIT / 2], 0),
    roadTop(CLOCK, CLOCK.heights.level, [SLOPE_LIMIT - steep, 0, 0, 0, 0, -SLOPE_LIMIT / 2], 0),
  );
});

test('a corner of the window is smoothed into four straight runs through thirds of its neighbours', () => {
  // 1 a line to line 255, then 4: smoothed about 256 from the far end, 32 lines either way in runs of 16. Its five
  // points, far to near, are 383, 319, 255, 239 and 223, the inner three drawn at thirds (× 0x5555 ÷ 0x10000, floored):
  // of 383 + 255 + 223, 286; of 319 + 383 + 286, 329; of 239 + 223 + 286, 249. A run's steps are in quarters, floored:
  // (383 − 329) × 4 ÷ 16 = 13, then 10, 9 and 6.
  const words = Int16Array.from({ length: 512 }, (_, line) => line + Math.max(0, 3 * (line - 255)));
  const smoothed = smooth(words, [256]);
  assert.deepEqual(
    [288, 287, 286, 285, 272, 271, 270, 256, 255, 254, 240, 239, 238, 224, 223].map((line) => smoothed[line]),
    [387, 383, 379, 376, 334, 331, 328, 293, 291, 288, 257, 255, 253, 232, 223],
  );
});

/** A path of `length` positions whose heading turns by `rates[p]` radians at each position, as 4096-long words. */
function pathOf(length, rate) {
  const x = [],
    y = [];
  let heading = Math.PI / 2;
  for (let p = 0; p < length; p++) {
    x.push(Math.round(4096 * Math.cos(heading)));
    y.push(Math.round(4096 * Math.sin(heading)));
    heading += rate(p);
  }
  return { address: 0, x, y };
}

test("a stage's road width follows its points", () => {
  // The road width falls from 450 to 300 at 30 × 16 / 303 units a position from 50.
  const width = [{ position: 50, kind: 1, value: 300, speed: 30 }];
  assert.deepEqual(roadWidths(width, 300, 450, CLOCK), [
    [0, 450],
    [50, 450],
    [144.6875, 300],
    [300, 300],
  ]);
});

test("two roads' picture: surfaces over lines, the left road's lines over the right's; the lanes driven", () => {
  // Each line or edge band shown, as [from, to] units across from the roads' middle.
  const shown = (w) =>
    composite([-w, w], [OUTRUN_ROAD, OUTRUN_ROAD]).map((i) => [
      i.paint,
      Math.round(((i.left.road ? w : -w) + i.left.at) * 100) / 100,
      Math.round(((i.right.road ? w : -w) + i.right.at) * 100) / 100,
    ]);
  // Three lanes: lines about ±71 and ±212.
  assert.deepEqual(shown(0).slice(1, 3), [
    ['line', -218, -206],
    ['line', -75, -67],
  ]);
  // Four lanes: the middle line 6 wide, the next 7.
  assert.deepEqual(shown(72).slice(3, 5), [
    ['line', -3, 3],
    ['line', 139, 146],
  ]);
  // Five, the middle wide: the left road's edge band shows 1 between the right road's surface and its line.
  assert.deepEqual(shown(162).slice(3, 6), [
    ['line', -95, -87],
    ['edge', 87, 88],
    ['line', 88, 95],
  ]);
  // Six equal lanes: the two outer lines one line 12 wide; apart beyond 250, ground between the edge bands.
  assert.deepEqual(shown(212)[4], ['line', -6, 6]);
  assert.deepEqual(shown(260).slice(5, 7), [
    ['edge', -32, -10],
    ['edge', 10, 32],
  ]);
  // The lanes driven: a and f always an outer lane, 141 units, b and e a middle lane, 142; c and d from the lane lines'
  // middle 71 to the roads' middle, the median only where the ground shows, from 250; b's centre is the plan's.
  const [outer, lane] = [141, 142];
  const near = (lanes, expected) => {
    for (const [id, width] of Object.entries(expected))
      assert.ok(Math.abs(lanes[id] - width) < 1e-9, `${id}: ${lanes[id]}`);
  };
  near(drivenLanes(300), { a: outer, b: lane, c: outer, m: 176, d: outer, e: lane, f: outer });
  near(drivenLanes(0), { a: outer, b: lane / 2, c: 0, m: 0, d: 0, e: lane / 2, f: outer });
  near(drivenLanes(162), { b: lane, c: 162 - lane / 2, m: 0 });
  near(drivenLanes(240), { b: lane, c: 240 - lane / 2, m: 0 });
  near(drivenLanes(270), { b: lane, c: 500 - lane / 2 - 270, m: 80 });
  assert.equal(centreLaneAt(300), -300);
  assert.equal(centreLaneAt(72), -72);
  assert.ok(Math.abs(centreLaneAt(50) + (50 + lane / 2) / 2) < 1e-12);
});

test('a last stage and its goal become a course: lanes, plan as its path, finish and profile', () => {
  // A stage straight but for a left arc, and a goal stretch as the original's: straight to 182, left R80 to 312.
  const stagePath = pathOf(2308, (p) => (p >= 400 && p < 500 ? 1 / 60 : 0));
  const goalPath = pathOf(624, (p) => (p >= 182 && p < 312 ? 1 / 80 : 0));
  const grey = (light, dark) => ({ address: 0, words: [], rgb555: [light, dark, light, dark] });
  const stage = {
    number: 1,
    length: 1948,
    curves: [
      { position: 0, radius: 0, kind: 1 },
      { position: 400, radius: 60, kind: 3 },
      { position: 500, radius: 0, kind: 1 },
    ],
    widthsHeights: [{ position: 600, kind: 1, value: 0, speed: 30 }],
    scenery: [],
    path: stagePath,
    groundStripes: [29528, 30585],
    colors: {
      surface: grey(20083, 19026),
      centreLine: grey(20083, 19026),
      laneLines: grey(20083, 31710),
      edges: grey(31710, 19026),
    },
  };
  const goal = {
    curves: [
      { position: 0, radius: 0, kind: 1 },
      { position: 182, radius: 80, kind: 3 },
      { position: 312, radius: 0, kind: 1 },
    ],
    widthsHeights: [
      { position: 0, kind: 0, value: 0, speed: 0 },
      { position: 182, kind: 0, value: 0, speed: 0 },
      { position: 5, kind: 1, value: 0, speed: 256 },
    ],
    scenery: [],
  };
  const flat = { kind: 0, step: 1, descent: 1, ascent: 1, entries: [0, 0, 0, 0, 0, 0, 0] };
  const span = stageSpan(stage, {
    start: 212,
    fork: null,
    goal: { stretch: goal, path: goalPath, parting: { parts: 182, spread: 8, apart: 0x300 } },
    clock: CLOCK,
  });
  const prepared = outrunRoad([{ span, id: 'stage', leaves: 'b', starts: true }], {
    id: 'test',
    name: 'TEST',
    tables: new Map([[0, flat]]),
    kmh: 293,
    cameraDistance: 6,
    farColors: [],
    objects: () => ({ placements: [], checkpoints: [], report: null }),
    sky: () => ({ image: 'coast-sky', horizonY: 320 }),
    stageName: () => 'TEST',
  });
  const road = prepared.place(prepared.objects.placements, {});
  // P turns as the path does: its arcs at the stage's 60 and the goal's 80 positions' radius, the plan within the
  // table's resolution held over the road.
  // The ground as OUTRUN's courses have it: the car's limit, 500 units from its road's centre, 288 beyond its lanes.
  const document = road.write(288 * UNIT_METRES);
  const radii = document.sections.flatMap((s) => s.plan.filter((e) => e.kind === 'arc').map((e) => e.radius));
  for (const positions of [60, 80])
    assert.ok(
      radii.some((r) => Math.abs(r / (positions * POSITION_METRES) - 1) < 0.005),
      `${positions}: ${radii}`,
    );
  for (const { heading, beyond } of road.fidelity)
    assert.ok(!beyond.length && heading <= VECTOR_RESOLUTION * (1 + 1e-9), `${heading}`);
  const read = readCourseDocument(normalizeCoursePositions(writtenCourse(document)).document);
  assert.ok(read.ok, JSON.stringify(read.diagnostics));
  const [section] = document.sections;
  // Three lanes each side at the start, 141, 142 and 141 units, 3.57, 3.6 and 3.57 m (road width 212, the median 0 and
  // left out).
  assert.deepEqual(
    section.lanes.slice(0, 3).map((l) => (typeof l.width === 'number' ? l.width : l.width[0].width)),
    [3.574648, 3.6, 3.574648],
  );
  // The finish at the stage's end, by its station along P past the road's entry, the camera's 6 m behind the car grid's
  // last slot, 180 m behind GO; the road closed level at 0.
  const finish = section.gates.find((g) => g.kind === 'finish');
  assert.equal(finish.id, 'TEST-GOAL');
  const go = 186 / POSITION_METRES;
  assert.ok(Math.abs(stationOf(road.laid[0], go) - 186) < 1e-9);
  assert.ok(Math.abs(finish.at.offset - stationOf(road.laid[0], 1948 + go)) < 1e-6);
  assert.ok(Math.abs(road.profile.height(road.end)) < 1e-9);
  // The car grid from the car's place at GO back to the camera's distance from the entry; the road behind GO's 6 m laid
  // on back so far: straight, level, its start's lanes.
  const start = section.gates.find((g) => g.kind === 'start');
  assert.deepEqual([start.grid[0].at.offset, start.grid.at(-1).at.offset], [186, 6]);
  assert.equal(start.bikeGrid.length, 16);
  assert.ok(section.plan[0].kind === 'straight' && section.plan[0].length >= 180);
  for (const s of [0, 60, 120, 180]) assert.ok(Math.abs(road.profile.height(s)) < 1e-12, `${s}`);
  for (const lane of section.lanes)
    if (typeof lane.width !== 'number')
      for (const knot of lane.width.filter((k) => k.at.offset <= 180)) assert.equal(knot.width, lane.width[0].width);
});

test("a sprite's pixels and its anchor", () => {
  // A set's four ROMs give a word's bytes from the least significant: .9's byte is its low byte, .12's its high one.
  const roms = [[0x78], [0x56], [0x34], [0x12]].map((bytes) => Uint8Array.from(bytes));
  assert.deepEqual([...spriteWords(roms)], [0x12345678]);
  // Rows of three words, its pixels from each word's high bits: 1, 2, 15 (transparent), 3, then 0s; the next word, whose
  // bits 4–7 are 15, ends the row, and the third word is not drawn.
  const words = new Uint32Array(0x40000);
  words[5] = 0x12f30000;
  words[6] = 0x400000f0;
  words[7] = 0x55555555;
  const pixels = spritePixels(words, { width: 24, height: 1, stride: 3, bank: 0, offset: 5 }, OUTRUN_SPRITES);
  assert.deepEqual([...pixels], [1, 2, 0, 3, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, ...Array(8).fill(0)]);
  // Bottom middle, and the right edge at the object's x.
  assert.deepEqual(anchorPoint(8, 10, 20, OUTRUN_SPRITES), { x: 4.5, y: 19.5 });
  assert.deepEqual(anchorPoint(10, 10, 20, OUTRUN_SPRITES), { x: 9.5, y: 19.5 });
});

/** A program whose objects approach by the table at 0x28000 (col × line × 0x400) and whose scenery types 1 to 5 each
 * bring out drawing 6 or 2 by their frequency word. */
function approaching() {
  const main = new Uint8Array(0x40000);
  const m = writer(main);
  // The roads apart past the word at 0xE308 (280), the scenery's slots the word at 0xF204 (79), as their instructions read them.
  m.put(0x3d7a, [0xb079, 0x0000, 0xe308]);
  m.put(0x3cc2, [0x3239, 0x0000, 0xf204]);
  m.put(0xe308, [280]);
  m.put(0xf204, [79]);
  // An object's first lines, its passing line and the start's width, as their instructions hold them.
  m.put(0x3c76, [0x2e3c, 0x0001, 0x0400]);
  m.put(0x3ca2, [0x2e3c, 0x0001, 0x0000]);
  m.put(0x40c8, [0x0c40, 0x0200, 0x6c00, 0x4648 - 0x40ce]);
  for (const at of [0x8402, 0xb4e4]) m.put(at, [0x33fc, 0x01c2, 0x0026, 0x0314]);
  // The drawings' handlers, drawings 0 to 6 after their table, each setting its routine, byte 7 and anchor: drawing
  // 2's routine (the clouds') approaches by half its step, the others' (the left banner's) by their step.
  m.put(0x3d98, [0x45f9, 0x0000, 0x3da2, 0x4ef2, 0x0000]);
  for (let drawing = 0; drawing < 7; drawing++) {
    const entry = 0x3da2 + 4 * drawing,
      handler = 0x3da2 + 4 * 7 + 0x14 * drawing,
      routine = drawing === 2 ? 0x4144 : 0x4774;
    m.put(entry, [0x6000, handler - entry - 2]);
    m.put(handler, [0x217c, 0x0000, routine, 0x0002, 0x117c, 0x0003, 0x0007, 0x0028, 0x0008, 0x0009]);
  }
  // Each ends; the left banner's grants the time as it passes the car (`move.w #$FFFF, $60B62.l`) and draws at half
  // its line's scale (`asr.w #1, d0`, `move.b d0, $8(a5)`); the clouds choose their size of those at 0x4246 by the
  // table at 0x30900, by their line (`move.b (a0, d6.w), d0`, `move.l (a1, d0.w), $18(a5)`), the nearest its first,
  // and draw at half its scale (`asr.w #1, d6`, `move.b d6, $8(a5)`).
  const clouds = [0x2030, 0x0000, 0xe280, 0xd1ad, 0x0024, 0x0c46, 0x0080, 0xdc46, 0x41f9, 0x0003, 0x0900];
  clouds.push(0x43f9, 0x0000, 0x4246, 0x1030, 0x6000, 0x2b71, 0x0000, 0x0018, 0x2b79, 0x0000, 0x4246, 0x0018);
  clouds.push(0xe246, 0x1b46, 0x0008, 0x4e75);
  for (const [routine, words] of [
    [0x4144, clouds],
    [0x4774, [0x2030, 0x0000, 0xd1ad, 0x0024, 0x33fc, 0xffff, 0x0006, 0x0b62, 0xe240, 0x1b40, 0x0008, 0x4e75]],
  ])
    m.put(routine, words);
  for (let col = 0; col < 16; col++)
    for (let line = 0; line < 512; line++) m.long(0x28000 + (col << 11) + 4 * line, col * line * 0x400);
  m.put(0x2b6e, [0]);
  [
    [1, 0x8000, 0x60],
    [2, 0x4000, 0x60],
    [3, 0x8000, 0x20],
    [4, 0xffff, 0x60],
    [5, 0xffff, 0x20],
  ].forEach(([type, frequency, flags], k) => {
    const address = 0x30000 + 16 * k;
    m.long(0x1a43c + 4 * type, address);
    m.put(address, [frequency, 0]);
    main[address + 4] = flags;
  });
  return main;
}

/** The objects `points` bring out over a kilometre from GO, the road one width all the way. */
const objectsOf = (main, points, resets = []) =>
  roadObjects(readScenery(main, [1, 2, 3, 4, 5], []), points, {
    go: 0,
    end: 1000,
    resets,
    width: () => 212,
    originalWidth: () => 212,
    startRoad: -450,
    startDepth: () => Infinity,
    clock: CLOCK,
  });

test('objects pass the car where their depth, stepped once a phase unit from GO, reaches line 512, the clouds at half the rate', () => {
  const main = approaching();
  const unit = phaseUnit(CLOCK);
  // Where each object stands: a checkpoint banner's (drawing 6) or a cloud's (drawing 2).
  const at = (type, position) => objectsOf(main, [{ position, count: 1, type }]).placements.map((o) => o.position);
  // The units of advance from depth `from` (16.16 lines) to line 512 by the test's table, a step of line × 0x400 for an
  // advance of 1.
  const units = (from, half = false) => {
    let [depth, n] = [from, 0];
    for (; depth >>> 16 < 512; n++) depth += half ? ((depth >>> 16) * 0x400) >> 1 : (depth >>> 16) * 0x400;
    return n;
  };
  // Taken where the road reaches 0: the first turn's object (at 0x10400), the second's (0x10000), and a cloud.
  assert.deepEqual(at(1, 0), [units(0x10400) * unit]);
  assert.deepEqual(at(2, 0), [units(0x10000) * unit]);
  assert.deepEqual(at(3, 0), [units(0x10400, true) * unit]);
  assert.ok(Math.abs(unit - 303 / 3072) < 1e-12);
});

test("a stretch's end ends the point it was running, and objects find no slot past the program's", () => {
  const main = approaching();
  // Two objects a position from 100 to 110 of 60: the stretch ending at 110 leaves the other 38 unshown.
  const ended = objectsOf(main, [{ position: 100, count: 60, type: 4 }], [110]);
  assert.equal(ended.placements.length, 22);
  assert.equal(ended.ended.objects, 38);
  // 100 clouds two a position, each living more than the 50 positions they come in: as many as the program has slots (79)
  // are shown, and the rest, brought out while every slot is taken, are not.
  const crowd = [{ position: 0, count: 100, type: 5 }];
  for (const slots of [78, 79, 80]) {
    writer(main).put(0xf204, [slots]);
    const { placements, dropped } = objectsOf(main, crowd);
    assert.deepEqual([placements.length, dropped], [slots, 100 - slots], `${slots} slots`);
    // The first come are those shown: two a position, the last in the slot before the first not shown.
    const last = objectsOf(main, [{ ...crowd[0], count: slots }]);
    assert.equal(last.dropped, 0);
    assert.deepEqual(placements, last.placements);
  }
});

test("OUTRUN's roads are named by their goal, C's two by the side they begin by", () => {
  assert.deepEqual(
    OUTRUN_ROUTES.map((route) => [route.id, routeName(route, OUTRUN_ROUTES)]),
    [
      ['outrun-a', 'OUTRUN A'],
      ['outrun-b', 'OUTRUN B'],
      ['outrun-c-left', 'OUTRUN C LEFT'],
      ['outrun-c-right', 'OUTRUN C RIGHT'],
      ['outrun-d', 'OUTRUN D'],
      ['outrun-e', 'OUTRUN E'],
    ],
  );
});

test("OUTRUN's six roads run 18 of its 20 fork pieces, two through each stage of the third row", () => {
  // The original's map, each row's stages from the left: a fork's left leads to the next row's stage at the same
  // place, its right to the one after it.
  const map = [
    ['COCONUT BEACH'],
    ['GATEWAY', "DEVIL'S CANYON"],
    ['DESERT', 'ALPS', 'CLOUDY MOUNTAIN'],
    ['WILDERNESS', 'OLD CAPITAL', 'WHEAT FIELD', 'SEASIDE TOWN'],
  ];
  const run = new Set();
  const third = new Map();
  for (const { forks } of OUTRUN_ROUTES) {
    let column = 0;
    [...forks].forEach((side, row) => {
      run.add(`${map[row][column]} ${side}`);
      if (side === 'R') column++;
      if (row === 1) third.set(map[2][column], (third.get(map[2][column]) ?? 0) + 1);
    });
    // No road changes sides more than once.
    assert.ok([...forks].filter((side, k) => k > 0 && side !== forks[k - 1]).length <= 1, forks);
  }
  const all = map.flatMap((row) => row.flatMap((stage) => [`${stage} L`, `${stage} R`]));
  assert.equal(all.length, 20);
  assert.equal(run.size, 18);
  assert.deepEqual(
    all.filter((fork) => !run.has(fork)),
    ['WILDERNESS R', 'SEASIDE TOWN L'],
  );
  assert.deepEqual(
    map[2].map((stage) => third.get(stage)),
    [2, 2, 2],
  );
});

test("a goal's figures stand across from the left road's centre where the car stops", () => {
  const figure = { use: { frame: 0, routine: 0, palette: 0, mirrored: false, shadows: false }, x: 3, y: 0, line: 510 };
  const [placed] = goalFigurePlacements(
    { main: new Uint8Array(16) },
    [{ figures: [figure], reads: [] }],
    401,
    [{ position: 1000, number: 0 }],
    { width: (position) => position / 2, ahead: () => 7 },
  );
  assert.equal(placed.position, 1408);
  assert.equal(placed.x, 3 - 1401 / 2);
});
