import assert from 'node:assert/strict';
import test from 'node:test';
import {
  colourSteps,
  LAST_SKY_SET,
  rowEntries,
  SHOWN_SKY_LAYER,
  shownSkyFade,
  skyFade,
  stagePalettes,
} from '../../tools/road-data/cisco-heat/cisco-heat-road-colours.ts';
import { rgb555Of } from '../../tools/road-data/jaleco/palette.ts';
import { writer } from './program-writer.mjs';

/** A road CPU's program with its rows' stripes at the addresses CISCO HEAT's has, its table at 0x2000. */
function roadProgram() {
  const road = new Uint8Array(0x4000);
  const { put } = writer(road);
  put(0x161e, [0x2003, 0x80fc, 0x01fe, 0x4840, 0x33c0, 0x000c, 0x0084]); // road 1's divu.w #$1fe
  put(0x160e, [0x2003, 0x80fc, 0x01fe, 0x4840, 0x33c0, 0x000c, 0x0084]); // road 2's
  put(0x19ac, [0x41f9, 0, 0x2000, 0x322a, 0x001a, 0xd279, 0x000c, 0x0084, 0x0281, 0x0000, 0xfffe, 0x3230, 0x1800]);
  put(0x19c6, [0x302a, 0x0018, 0x0240, 0x00ff, 0xd041]);
  // The stripes: word k is k.
  put(
    0x2000,
    Array.from({ length: 0x800 }, (_, k) => k & 0x1f),
  );
  return road;
}

test("a row's entry is its stripe's word at its record's stripes and its phase, plus its variant's low byte, bits 0 to 5", () => {
  const road = roadProgram();
  const record = {
    start: 1000,
    radius: 0,
    side: 'left',
    heading: 0,
    x: 0,
    y: 0,
    kind: 14,
    variant: 0x8043,
    stripes: 6,
  };
  // Position 1000 + 7: its phase 1007 mod 510 = 497, the byte 6 + 497 to an even one, 502: word 251, 27.
  assert.equal(rowEntries(road, 1)(record, 1007), (0x43 + (251 & 0x1f)) & 0x3f);
  assert.equal(rowEntries(road, 2)(record, 1007 + 510), rowEntries(road, 1)(record, 1007));
  road[0x1621] = 0xff;
  assert.throws(() => rowEntries(road, 1)(record, 1007), /divu/);
});

const BASE = 0x10000;
const LIST = 0x11000;
const COLORS = 0x12000;
const THIRD = 0x13000;
const SKIES = 0x14000;
const STARTS = 0x15000;
/**
 * A raw palette word for a place, its colour unique: its bits 1 to 15, all a colour's (RRRRGGGGBBBBRGBx), the place's
 * table, entry (a sky's set × 8 + its entry, up to 127) and pen; so a layer, a set or a stage taken for another shows.
 * The tables: 0 the base, 1 to 5 the stages' colors, 7 STAGE 3's, 8 to 12 the stages' skies (`SKY` and the stage).
 */
const SKY = 8;
const raw = (where, entry, pen) => (((where & 15) << 11) | ((entry & 0x7f) << 4) | (pen & 15)) << 1;

/** A main program with its road layers' palettes and its sky's fade where CISCO HEAT's main has them. */
function mainProgram() {
  const main = new Uint8Array(0x20000);
  const { put, long } = writer(main);
  put(0x2730, [0x41f9, BASE >>> 16, BASE & 0xffff]);
  put(0x2736, [0x43f9, 0x000b, 0xb800, 0x45f9, 0x000b, 0xc800, 0x303c, 0x01ff, 0x22d0, 0x24d8]);
  put(0xedce, [0x41fa, LIST - 0xedd0]);
  put(0xedfa, [0x2070, 0x0000, 0x2050]);
  put(0xee00, [0x0c79, 0x0002, 0x000f, 0x011a]);
  put(0xee0e, [0x45f9, 0x000b, 0xbd60]);
  put(0xee3e, [0x41f9, THIRD >>> 16, THIRD & 0xffff]);
  put(0xee48, [0x45f9, 0x000b, 0xb820, 0x47f9, 0x000b, 0xc820]);
  const pair = [0x24d0, 0x26d8];
  const next = [0x584a, 0x584b];
  put(0xee54, [...Array(7).fill(pair).flat(), ...next]);
  put(0xee7c, [
    0x3028,
    0x000c,
    ...Array(4).fill(pair).flat(),
    0x34d0,
    0x36d8,
    ...Array(5).fill(0x34c0),
    ...Array(5).fill(0x36c0),
    0xd0fc,
    0x000a,
    ...next,
  ]);
  put(0xeeb8, [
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
    ...Array(3).fill(pair).flat(),
    ...next,
  ]);
  put(0xed52, [0x41fa, SKIES - 0xed54]);
  put(0xeda2, [0x43f9, 0x000b, 0xbf20, 0x45f9, 0x000b, 0xcf20]);
  put(0xeefe, [...Array(8).fill([0x24d0, 0x22d8]).flat(), 0x4e75]);
  put(0xdb16, [0x41fa, STARTS - 0xdb18]);
  put(0xdb1c, [0x2d70, 0x0000, 0x005a]);
  put(0xef82, [0x3d7c, 0x0600, 0x0054]);
  put(0xef9c, [0x7403]);
  put(0xefa4, [0x0c79, 0x0004, 0x000f, 0x011a]);
  put(0xefe2, [0x046e, 0x0010, 0x0054]);
  // The base: 64 entries of 16 pens; each stage's colors, 14 entries of 14 pens; STAGE 3's entries 1 to 42; nine sets of
  // the sky's six entries a stage; each stage's fade's start.
  for (let e = 0; e < 64; e++)
    put(
      BASE + 32 * e,
      Array.from({ length: 16 }, (_, p) => raw(0, e, p)),
    );
  for (let s = 0; s < 5; s++) {
    long(LIST + 4 * s, LIST + 0x100 + 4 * s);
    long(LIST + 0x100 + 4 * s, COLORS + 0x200 * s);
    for (let k = 0; k < 14; k++)
      put(
        COLORS + 0x200 * s + 28 * k,
        Array.from({ length: 14 }, (_, p) => raw(1 + s, k, p)),
      );
    long(SKIES + 4 * s, SKIES + 0x100 + 0x800 * s);
    for (let set = 0; set <= 8; set++)
      for (let e = 0; e < 6; e++)
        put(
          SKIES + 0x100 + 0x800 * s + 192 * set + 32 * e,
          Array.from({ length: 16 }, (_, p) => raw(SKY + s, 8 * set + e, p)),
        );
    long(STARTS + 4 * s, 100000 * (s + 1));
  }
  for (let k = 0; k < 14; k++)
    put(
      THIRD + 28 * k,
      Array.from({ length: 14 }, (_, p) => raw(7, k, p)),
    );
  return main;
}

test("a stage's palettes are the base, its 14 colors made into entries 1 to 42, and its sky's set", () => {
  const main = mainProgram();
  const [layer0, layer1] = stagePalettes(main, 1);
  const c = (k, p) => rgb555Of(raw(2, k, p));
  // Entries 1 to 14 its colors' pens 0 to 13, pens 14 and 15 the base's.
  assert.equal(layer0[1][3], c(0, 3));
  assert.equal(layer0[14][13], c(13, 13));
  assert.equal(layer0[1][14], rgb555Of(raw(0, 1, 14)));
  // 15 to 28: pens 0 to 8 its colors', 9 to 13 their pen 6.
  assert.equal(layer0[15][8], c(0, 8));
  assert.equal(layer0[15][10], c(0, 6));
  // 29 to 42: pens 2 to 5 and 7 their pen 6, the others their own.
  assert.deepEqual(
    layer0[30].slice(0, 14),
    [0, 1, 6, 6, 6, 6, 6, 6, 8, 9, 10, 11, 12, 13].map((p) => c(1, p)),
  );
  // The others the base's; the sky's entries its first set; both layers alike.
  assert.equal(layer0[43][0], rgb555Of(raw(0, 43, 0)));
  assert.equal(layer0[57][5], rgb555Of(raw(SKY + 1, 0, 5)));
  assert.deepEqual(layer1, layer0);
  // STAGE 3: entries 1 to 42 from its own table, its list's colors as entries 43 to 56.
  const [third] = stagePalettes(main, 2);
  assert.equal(third[2][4], rgb555Of(raw(7, 1, 4)));
  assert.equal(third[44][4], rgb555Of(raw(3, 1, 4)));
  // Its fade's last set over layer 0, and in STAGE 5 over both.
  const [faded0, faded1] = stagePalettes(main, 1, LAST_SKY_SET);
  assert.equal(faded0[58][0], rgb555Of(raw(SKY + 1, 8 * 8 + 1, 0)));
  assert.equal(faded1[58][0], rgb555Of(raw(SKY + 1, 1, 0)));
  assert.notEqual(faded0[58][0], faded1[58][0]);
  const [, fifth] = stagePalettes(main, 4, LAST_SKY_SET);
  assert.equal(fifth[58][0], rgb555Of(raw(SKY + 4, 8 * 8 + 1, 0)));
  assert.throws(() => stagePalettes(main, 5), RangeError);
  assert.throws(() => stagePalettes(main, 0, 9), RangeError);
});

test("a stage's sky fades from its position over 96 ticks, over layer 0 and in STAGE 5 both", () => {
  const main = mainProgram();
  assert.deepEqual(skyFade(main, 0), { at: 100000, ticks: 96, layers: [0] });
  assert.deepEqual(skyFade(main, 4), { at: 500000, ticks: 96, layers: [0, 1] });
  // The screen shows layer 1's sky: STAGE 1's fade, over layer 0 alone, is no change of it; STAGE 5's is, before its end.
  assert.equal(SHOWN_SKY_LAYER, 1);
  assert.equal(shownSkyFade(main, 0, 200000), null);
  assert.deepEqual(shownSkyFade(main, 4, 600000), skyFade(main, 4));
  assert.equal(shownSkyFade(main, 4, 500000), null);
  writer(main).put(0xef82, [0x3d7c, 0x0500, 0x0054]);
  assert.throws(() => skyFade(main, 0), /fade/);
});

test("a right angle's colors follow its own mark, where the next one's turn begins before it", () => {
  const main = mainProgram();
  const { put, long } = writer(main);
  const [stage, corners, colors] = [4, 0x10800, 0x18000];
  put(0xf00a, [0x6100, 0xef62 - 0xf00c + 0x10000, 0x6100, 0xf21c - 0xf010]);
  put(0xedd2, [0x43fa, corners - 0xedd4]);
  put(0xedf0, [0x06b9, 0x0000, 0x0004, 0x000f, 0x4ca0]);
  for (const at of [0xf012, 0xf21c]) put(at, [0x4a79, 0x000f, 0x0022, 0x6600, 0x000e, 0x0c79, 2, 0x000f, 0x011a]);
  put(0xf236, [0x4aa8, 0x0002, 0x6b00]);
  put(0xf244, [0xb0a8, 0x0002]);
  put(0xf3e4, [0x06ae, 0x0000, 10, 0x0020]);
  put(0xf20c, [0x06ae, 0x0000, 10, 0x002a]);
  put(0xf068, [0x0441, 14]);
  put(0x6260, [0x33fc, 0x0001, 0x000f, 0x025e]);
  put(0x61f6, [0x0680, 0x0000, 0x4e20]);
  put(0xf264, [0x3d7c, 0x0930, 0x0024]);
  put(0xf286, [0x3d7c, 0x0188, 0x0024]);
  put(0xf12e, [0x0c47, 1]);
  // No position list; two corners' records, each its own color throughout.
  long(LIST + 0x100 + 4 * stage + 4 + 2, 0x80000000);
  long(corners + 4 * stage, corners + 0x100);
  for (const k of [0, 1]) {
    put(corners + 0x100 + 10 * k, [0]);
    long(corners + 0x100 + 10 * k + 6, colors + 0x1000 * k);
    put(colors + 0x1000 * k, Array(84 * 14).fill(raw(9 + k, 0, 0)));
  }
  put(corners + 0x100 + 20, [0xffff]);
  // The marks 14,000 positions apart, less than the 20,000 a turn begins ahead of its mark.
  const [first, second] = [40000, 54000];
  const { steps, taken } = colourSteps(main, stage, [first, second], 160, 100000);
  assert.equal(taken.length, 2);
  const shown = (at) => steps.findLast((s) => s.at <= at).palettes.map((layer) => layer[1][0]);
  const [one, two] = [9, 10].map((k) => rgb555Of(raw(k, 0, 0)));
  // Each over both layers once its own turn has ended; the next's over layer 0 alone while its turn runs.
  assert.deepEqual(shown(first + 42 * 160), [one, one]);
  assert.deepEqual(shown(second - 160), [two, one]);
  assert.deepEqual(shown(second + 42 * 160), [two, two]);
});
