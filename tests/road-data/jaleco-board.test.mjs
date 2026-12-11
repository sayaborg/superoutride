import assert from 'node:assert/strict';
import test from 'node:test';
import { rgb555Of } from '../../tools/road-data/jaleco/palette.ts';
import { tilePen } from '../../tools/road-data/jaleco/ms1-tiles.ts';
import { boardScenes, boardSky, scenePicture, SKY_MIDDLE, skyRamp } from '../../tools/road-data/jaleco/ms1-skies.ts';
import { lineRuns, paintedRuns, roadPictureOf } from '../../tools/road-data/jaleco/road-lines.ts';
import { roadTables, TURN_UNITS } from '../../tools/road-data/jaleco/road-tables.ts';
import { twoRoadPlan } from '../../tools/road-data/jaleco/road-plan.ts';
import { spritePen } from '../../tools/road-data/jaleco/zoom-sprites.ts';
import { boardUses, zoomBoards } from '../../tools/road-data/jaleco/zoom-boards.ts';
import { TRANSPARENT } from '../../tools/road-data/shared/sky-baking.ts';
import { lanesOverTwoRoads } from '../../tools/road-data/shared/two-roads.ts';

const writer = (bytes) => {
  const put = (at, words) =>
    words.forEach((w, i) => ((bytes[at + 2 * i] = (w >> 8) & 0xff), (bytes[at + 2 * i + 1] = w & 0xff)));
  return { put, long: (at, v) => put(at, [(v >>> 16) & 0xffff, v & 0xffff]) };
};

test('a palette word is each channel’s four high bits then its low bit, put in RGB555’s places', () => {
  // Red 0b10101, green 0b01110, blue 0b11001: RRRR 1010, GGGG 0111, BBBB 1100, R 1, G 0, B 1, x.
  const word = (0b1010 << 12) | (0b0111 << 8) | (0b1100 << 4) | (1 << 3) | (0 << 2) | (1 << 1);
  assert.equal(rgb555Of(word), (0b10101 << 10) | (0b01110 << 5) | 0b11001);
});

test("a 16 × 16 tile is four 8 × 8 tiles, the left column's upper and lower, then the right's, high nibble first", () => {
  const rom = new Uint8Array(32 * 8);
  // Tile 1's four small tiles are 4 to 7: each one's first byte its pens 1 and 2 plus its order.
  for (let k = 0; k < 4; k++) rom[(4 + k) * 32] = ((k + 1) << 4) | (k + 2);
  assert.deepEqual(
    [
      [0, 0],
      [0, 8],
      [8, 0],
      [8, 8],
    ].map(([x, y]) => tilePen(rom, 1, x, y)),
    [1, 2, 3, 4],
  );
  assert.equal(tilePen(rom, 1, 1, 0), 2);
  // A tile past the ROM is the one its address lines reach: tile 3 of a ROM of two is tile 1.
  assert.equal(tilePen(rom, 3, 0, 8), 2);
});

/** Where a board's programs read its skies in the programs below: plane 0's scenes at 0x9274, plane 1's at 0x8E20. */
const SKIES = Object.freeze({
  scenes: [0x9274, 0x8e20],
  sizes: [0x92f6, 0x8ec8],
  planeRam: [0x9c000, 0x94000],
  rows: 0xeb8,
  entryBits: 5,
});

/** A main program with a stage's scenes for plane 1 and none for plane 0, where `SKIES` reads them. */
function program({ start = 1000, y = -32, entries = 1 } = {}) {
  const main = new Uint8Array(0x140000);
  const { put, long } = writer(main);
  // lea $8c3e(pc), a0 at 0x8e20; addi.l #$26, $6(a6) at 0x8ec8; lea $8c56(pc), a0 at 0x9274; addi.l #$28 at 0x92f6.
  put(0x8e20, [0x41fa, 0x8c3e - 0x8e22]);
  put(0x8ec8, [0x06ae, 0x0000, 0x0026, 0x0006]);
  put(0x9274, [0x41fa, (0x8c56 - 0x9276) & 0xffff]);
  put(0x92f6, [0x06ae, 0x0000, 0x0028, 0x0006]);
  // Stage 0's plane 0 scenes at 0x21000: none; its plane 1 scenes at 0x20000: one record, then the end.
  long(0x8c56, 0x21000);
  long(0x21000, 0xffffffff);
  long(0x8c3e, 0x20000);
  long(0x20000, start);
  long(0x20004, 0x30000); // its columns: two of one row each, 4 bytes apart
  put(0x20008, [y & 0xffff, 4, 0]); // its row offset, stride 4, one row (+C 0)
  long(0x2000e, 0x94000 + 2 * 14); // to the plane's row 14
  long(0x20016, 0x30004);
  long(0x20020, 0x31000); // its palette
  put(0x20024, [entries]);
  long(0x20026, 0xffffffff);
  put(0x30000, [0x0001, 0x0001]); // tile 1, entry 0, in both columns
  put(0x31000 + 2 * 3, [0xf000]); // entry 0's pen 3: red 30, green 0, blue 0
  return main;
}

test("a plane's scenes are its table's records, each its columns, place, row offset and palette", () => {
  const [scene, ...rest] = boardScenes(program(), SKIES, 1, 0);
  assert.equal(rest.length, 0);
  assert.deepEqual(
    [scene.start, scene.stride, scene.rows, scene.top, scene.y, scene.palette, scene.entries],
    [1000, 4, 1, 14, -32, 0x31000, 1],
  );
  assert.equal(boardScenes(program(), SKIES, 0, 0).length, 0);
});

test("a scene's picture is its columns side by side, its bottom row its offset below the horizon less 240", () => {
  const main = program();
  const tiles = new Uint8Array(32 * 8);
  tiles[4 * 32] = 0x3f; // tile 1's top-left pixel pen 3, the next pen 15 (not drawn)
  const [scene] = boardScenes(main, SKIES, 1, 0);
  const picture = scenePicture(main, SKIES, tiles, scene);
  assert.equal(picture.width, 32);
  assert.equal(picture.pixels.length, 32 * 15 * 16);
  // Row 14's first pixel row, column 0: pen 3 in entry 0, then pen 15 transparent.
  const at = 14 * 16 * 32;
  assert.equal(picture.pixels[at], 30 << 10);
  assert.equal(picture.pixels[at + 1], TRANSPARENT);
  assert.equal(picture.pixels[0], TRANSPARENT); // above its first row
  assert.equal(picture.bottom, 15 * 16 - -32 - 240);
  assert.equal(picture.middle, SKY_MIDDLE);
  // A tile taking an entry the scene loads none of is refused.
  const none = program({ entries: 0 });
  assert.throws(() => scenePicture(none, SKIES, tiles, boardScenes(none, SKIES, 1, 0)[0]), /entry 0 it loads none of/);
  // A tile word's palette entry is its top bits, as many as its board's planes take: bit 11 is entry 1's of five, but
  // of four (BIG RUN's) no entry's.
  main[0x30000] = 0x08;
  assert.throws(() => scenePicture(main, SKIES, tiles, scene), /entry 1 it loads none of/);
  assert.equal(scenePicture(main, { ...SKIES, entryBits: 4 }, tiles, scene).pixels[at], 30 << 10);
});

test("the sky's ramp is the road layer's rows, a line's band one pen of its entry; a plane with no scene no band", () => {
  const main = program();
  // A road layer's palette: entry 25's pens 0 and 5.
  const palette = Array.from({ length: 64 }, () => new Array(16).fill(0));
  palette[25][0] = rgb555Of(0x00f0);
  palette[25][5] = rgb555Of(0x0f00);
  const road = new Uint8Array(0x10000);
  const { put } = writer(road);
  put(0xeb8, [0x43f9, 0x0000, 0x5000]);
  // Row 0: line 0, scroll 0 (pen 0); row 1: line 1, scroll 256 (pen 5); entry 25.
  put(0x5000, [0, 0, 25, 1, 256, 25]);
  for (let k = 2; k < 224; k++) put(0x5000 + 6 * k, [0, 0, 25]);
  const ramp = skyRamp(road, SKIES, palette);
  assert.equal(ramp.rows.length, 224);
  assert.deepEqual([ramp.rows[0], ramp.rows[1]], [(0 << 10) | (0 << 5) | 30, (0 << 10) | (30 << 5) | 0]);
  put(0x5000, [4, 0, 25]);
  assert.throws(() => skyRamp(road, SKIES, palette), /no single color/);
  put(0x5000, [0, 0, 25]);
  const sky = boardSky(main, SKIES, [new Uint8Array(1024), new Uint8Array(1024)], road, palette, undefined, undefined);
  assert.deepEqual([sky.facing, sky.layers.length], [0, 0]);
});

test("a line's runs are its pens' from its centre, its surface's runs, the lines between and its ends' ground or clear", () => {
  const rom = new Uint8Array(512 * 2);
  // Line 1: clear to −20, edge pen 1 to −10, surface pen 5 with a line of pen 6 at 3 to 6, edge pen 7, ground pen 11.
  const pens = (x) => {
    const d = x - 512;
    return d < -20 ? 15 : d < -10 ? 1 : d < 3 ? 5 : d < 6 ? 6 : d < 10 ? 5 : d < 20 ? 7 : 11;
  };
  for (let x = 0; x < 1024; x += 2) rom[512 + x / 2] = (pens(x) << 4) | pens(x + 1);
  const runs = paintedRuns(lineRuns(rom, 1));
  assert.deepEqual(
    runs.map((r) => [r.from, r.to, r.pen, r.paint]),
    [
      [-512, -20, null, 'clear'],
      [-20, -10, 1, 'edge'],
      [-10, 3, 5, 'surface'],
      [3, 6, 6, 'line'],
      [6, 10, 5, 'surface'],
      [10, 20, 7, 'edge'],
      [20, 512, 11, 'outside'],
    ],
  );
  // Its road picture: the lanes over two roads read their lane lines and edges from it.
  const lanes = lanesOverTwoRoads(roadPictureOf(runs));
  assert.deepEqual([lanes.half, lanes.inside, lanes.outer], [20, 10, 5.5]);
});

/** Where the road CPUs read their tables in the programs below: R1 0x1652, R2 0x1642. */
const TABLES = Object.freeze({ stages: 5, stageTables: [0x1652, 0x1642] });
const LIMITS = Object.freeze({ heading: (0.03 * Math.PI) / 180, position: 14 });

/**
 * A road CPU's program holding stage 1's tables for road `road` where `TABLES` reads them: plan records `plan`
 * ({ start, radius, flag, heading, x, y, kind }) and profile records `profile` ({ start, radius, flag, height, grade }).
 */
function roadProgram(road, plan, profile) {
  const p = new Uint8Array(0x10000);
  const { put, long } = writer(p);
  const lea = TABLES.stageTables[road - 1];
  const table = 0x900;
  put(lea, [0x41fa, (table - lea - 2) & 0xffff, 0xe940, 0xd0c0, 0x2258, 0x2458, 0x2858, 0x2a58]);
  const at = table + 16; // stage 1
  [0x2000, 0x3000, 0x4000, 0x5000].forEach((v, k) => long(at + 4 * k, v));
  plan.forEach((r, k) => {
    long(0x2000 + 4 * k, r.start);
    const a = 0x3000 + 28 * k;
    put(a, [r.flag, r.radius]);
    long(a + 6, r.y);
    long(a + 0xa, r.x);
    put(a + 0xe, [r.heading]);
    put(a + 0x16, [r.kind ?? 0, 0]);
  });
  long(0x2000 + 4 * plan.length, 0xffffffff);
  profile.forEach((r, k) => {
    long(0x4000 + 4 * k, r.start);
    const a = 0x5000 + 24 * k;
    put(a, [r.flag, r.radius]);
    long(a + 6, r.height);
    put(a + 0xe, [r.grade & 0xffff]);
  });
  long(0x4000 + 4 * profile.length, 0xffffffff);
  return p;
}

test("a road's tables are its road CPU's, a flag's top bit an arc to the right, its heading turning right", () => {
  // Straight along heading 0 for 1000, a quarter turn right of radius 2000, then straight on to the right.
  const R = 2000;
  const turn = (Math.PI / 2) * R;
  const plan = [
    { start: 0, radius: 0, flag: 0, heading: 0, x: 0, y: 0, kind: 8 },
    { start: 1000, radius: R, flag: 0x8000, heading: 0, x: 1000, y: 0 },
    { start: 1000 + Math.round(turn), radius: 0, flag: 0, heading: TURN_UNITS / 4, x: 1000 + R, y: R },
  ];
  const profile = [{ start: 0, radius: 0, flag: 0, height: 0, grade: 0 }];
  for (const road of [1, 2]) {
    const tables = roadTables(roadProgram(road, plan, profile), TABLES, road, 1, 9000);
    assert.deepEqual(
      tables.plan.map((r) => [r.start, r.radius, r.side, r.heading, r.x, r.y]),
      plan.map((r) => [r.start, r.radius, r.flag ? 'right' : 'left', r.heading, r.x, r.y]),
    );
    assert.equal(tables.plan[0].kind, 8);
    // Records from `end` on are not read.
    assert.equal(roadTables(roadProgram(road, plan, profile), TABLES, road, 1, 1000).plan.length, 1);
  }
  // Laid by the shared rule its arc turns right, onto the table's next heading and position.
  const tables = roadTables(roadProgram(2, plan, profile), TABLES, 2, 1, 9000);
  const laid = twoRoadPlan(tables.plan, tables.plan, 9000, 0.0162, () => 10, LIMITS);
  assert.ok(Math.abs(laid.p.elements[1].turn + Math.PI / 2) < 1e-3);
  assert.ok(laid.p.fidelity.position < 1 && laid.p.fidelity.heading < LIMITS.heading);
  assert.deepEqual(laid.beside.partings, []);
});

test("a sprite tile's left eight columns lie before its right, four bytes a row, the left pixel the high nibble", () => {
  const rom = new Uint8Array(256);
  rom[128 + 4 * 2] = 0x12; // tile 1, row 2, columns 0 and 1
  rom[128 + 64 + 4 * 2 + 1] = 0x34; // its right half, row 2, columns 10 and 11
  assert.deepEqual(
    [
      [0, 2],
      [1, 2],
      [10, 2],
      [11, 2],
    ].map(([x, y]) => spritePen(rom, 1, x, y)),
    [1, 2, 3, 4],
  );
});

test('a board is its sprite in its palette entry, mirrored as its object asks, pen 15 clear', () => {
  const rom = new Uint8Array(128 * 4).fill(0xff);
  // Tile 2: column 3 pen 5 and column 4 pen 0 in every row, the rest pen 15.
  for (let y = 0; y < 16; y++) rom[2 * 128 + 4 * y + 1] = 0xf5;
  for (let y = 0; y < 16; y++) rom[2 * 128 + 4 * y + 2] = 0x0f;
  const palettes = [{ name: 'p040', colors: Array.from({ length: 16 }, (_, p) => p * 100 + 1) }];
  const sprite = {
    name: 'board-000c',
    tile: 2,
    across: 1,
    down: 1,
    xScale: 1,
    yScale: 1,
    mirrored: false,
    shadows: true,
  };
  const [board] = zoomBoards(rom, [{ ...sprite, palettes }], 0.05, 1);
  assert.equal(board.name, 'board-000c');
  assert.ok(Math.abs(board.colored[0] - 3 * 0.05) < 1e-9 && Math.abs(board.colored[1] - 4 * 0.05) < 1e-9);
  const [mirrored] = zoomBoards(rom, [{ ...sprite, name: 'mirrored', mirrored: true, palettes }], 0.05, 1);
  assert.ok(Math.abs(mirrored.colored[0] - 12 * 0.05) < 1e-9);
  const [half] = zoomBoards(rom, [{ ...sprite, xScale: 0.5, palettes }], 0.05, 1);
  assert.ok(Math.abs(half.colored[0] - 3 * 0.025) < 1e-9);
  // Its pen 0 a color where its use draws no shadow: index 15, in its palette's color 0; a shadow's slot 15 none.
  const [colored] = zoomBoards(rom, [{ ...sprite, name: 'colored', shadows: false, palettes }], 0.05, 1);
  assert.ok(Math.abs(colored.colored[1] - 5 * 0.05) < 1e-9);
  const image = (b) => JSON.parse(new TextDecoder().decode(b.image.bytes));
  assert.equal(image(colored).palettes.p040.colors[15], 1);
  assert.ok(image(colored).indices.includes(15));
  assert.equal(image(board).palettes.p040.colors[15], 0);
  assert.ok(!image(board).indices.includes(15));
});

test("boards' uses keep one palette a set of colors, named by its entry and, where colors differ, its stage", () => {
  const uses = boardUses();
  const sprite = { name: 'b', tile: 0, across: 1, down: 1, xScale: 1, yScale: 1, mirrored: false, shadows: true };
  const red = Array.from({ length: 16 }, () => 1);
  const blue = Array.from({ length: 16 }, () => 2);
  uses.add(sprite, 0, 40, red);
  uses.add(sprite, 1, 40, red);
  uses.add(sprite, 2, 40, blue);
  uses.add(sprite, 2, 41, red);
  assert.deepEqual(
    uses.uses()[0].palettes.map((p) => p.name),
    ['p040', 'p040-2'],
  );
  assert.equal(uses.paletteOf('b', 1, 40), 'p040');
  assert.equal(uses.paletteOf('b', 2, 40), 'p040-2');
  assert.equal(uses.paletteOf('b', 2, 41), 'p040');
});
