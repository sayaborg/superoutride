import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  bigRunDescriptor,
  bigRunObjects,
  faceZoom,
  objectPriority,
  ownCarUnits,
  spritePalette,
} from '../../tools/road-data/big-run/big-run-objects.ts';
import { assembleBigRunMain, BIG_RUN_ROMS } from '../../tools/road-data/big-run/big-run-rom.ts';
import { readZip } from '../../tools/road-data/shared/zip.ts';
import { RomSet } from '../../tools/road-data/shared/rom-set.ts';
import { rgb555Of } from '../../tools/road-data/jaleco/palette.ts';

const writer = (bytes) => {
  const put = (at, words) =>
    words.forEach((w, i) => ((bytes[at + 2 * i] = (w >> 8) & 0xff), (bytes[at + 2 * i + 1] = w & 0xff)));
  return { put, long: (at, v) => put(at, [(v >>> 16) & 0xffff, v & 0xffff]) };
};

/**
 * A main program with the objects' routine's instructions at BIG RUN's addresses, its stage 1 list `records` ({
 * position, descriptor, kind, lateral, height, flags }).
 */
function program(records) {
  const main = new Uint8Array(0x140000);
  const { put, long } = writer(main);
  put(0x9874, [0x41fa, 0x9770 - 0x9876]);
  put(0xb07a, [0x43f9, 0x0012, 0x7e00]);
  // The routine's place and zoom (M 0xB096 to 0xB27E).
  put(0xb096, [0x0806, 0x0007, 0x6618]);
  put(0xb09e, [0x43f9, 0x0008, 0x83be, 0x45f9, 0x0008, 0x85be]);
  put(0xb0b4, [0x43f9, 0x0008, 0xc3be, 0x45f9, 0x0008, 0xc5be]);
  put(0xb0c6, [0x0806, 0x000e, 0x6708, 0x4e71, 0x43f9, 0x0008, 0x83be]);
  put(0xb196, [0x3412, 0x3a22]);
  put(0xb1a4, [0x3a28, 0x000a, 0xda79, 0x000f, 0x604a, 0x4243, 0x3006, 0x6a20, 0x4e71, 0x0240, 0x3000, 0x660a]);
  put(0xb1be, [0xe245, 0x3605, 0x6010]);
  put(0xb1c6, [0x0c40, 0x3000, 0x6708, 0x4e71, 0x3605, 0xe643, 0x9a43]);
  put(0xb1d4, [0xcbc7, 0xda85, 0x4845, 0xd445, 0xd443]);
  put(0xb208, [0x0806, 0x000e, 0x6746, 0x4e71, 0x0806, 0x0007, 0x663e]);
  put(0xb218, [0x3002, 0x3412, 0x946a, 0x4000, 0x0c42, 0x01ff, 0x6506, 0x4e71, 0x343c, 0x01ff, 0x3a02, 0xe242]);
  put(0xb230, [0x0c42, 0x0080, 0x6530]);
  put(0xb238, [0x4440, 0x0640, 0x00f0, 0x6b26, 0x4e71, 0x9a40, 0x6b20, 0x4e71, 0x0245, 0x00f0, 0x9b6d, 0x0000]);
  put(0xb266, [0x0241, 0xff00, 0x302c, 0x0002]);
  put(0xb27e, [0xe15a, 0x3b42, 0x0002]);
  put(0xab12, [0x3628, 0x000c]);
  put(0xab16, [0x0c42, 0x1800, 0x650a, 0x4e71, 0x0803, 0x000a, 0x6600, 0x0b76]);
  put(0xab3e, [0x3c03]);
  put(
    0xb52a,
    [0x0806, 0x0009, 0x671c, 0x4e71, 0x006d, 0x1000, 0x000e, 0x0806, 0x000a, 0x670e, 0x4e71, 0x4eb9, 0x0001, 0x2cb6],
  );
  // Its priority (M 0xB284 to 0xB51E): its words, the stages and the windows' positions.
  put(0xb284, [0x3006, 0x0240, 0x003f, 0x3b40, 0x000e, 0x0806, 0x000e, 0x6600]);
  put(0xb296, [0x3413, 0x6700, 0x0118, 0xb46e, 0x000a, 0x6400]);
  put(0xb2a4, [0x3a3c, 0x0200, 0x4a6b, 0x0002, 0x6700]);
  put(0xb2b0, [0x4a79, 0x0008, 0x87be, 0x6b00]);
  put(0xb2ba, [0x4a6b, 0x000c, 0x6600]);
  put(0xb2c2, [0x0806, 0x0007, 0x6600]);
  put(0xb2ca, [0x4a68, 0x0008, 0x6b3e]);
  put(0xb33a, [0x0806, 0x0007, 0x6628, 0x4e71, 0x3a3c, 0x0400, 0x0c6d, 0xff00, 0x0002]);
  put(0xb350, [0x3a3c, 0x0300, 0x0c79, 0x0025, 0x000f, 0x0416]);
  put(0xb37a, [0x0c79, 0x00c0, 0x000f, 0x0488]);
  put(0xb396, [0x0c79, 0xff40, 0x000f, 0x0488]);
  put(0xb3b2, [0x3a3c, 0x0100, 0x4a6e, 0x0016]);
  put(0xb3ca, [0x4a79, 0x000f, 0x047e]);
  put(0xb468, [0x4a79, 0x0008, 0x87be]);
  put(0xb4e4, [0x0645, 0x0200]);
  put(0xb510, [0x0c90, 0x0002, 0x2500, 0x6506, 0x4e71, 0x3a3c, 0x0500]);
  put(0xb51e, [0xdb6d, 0x000e]);
  for (const [at, stage] of [
    [0xb2d2, 1],
    [0xb2fe, 2],
    [0xb30e, 1],
    [0xb3be, 1],
    [0xb458, 2],
    [0xb472, 1],
    [0xb4e8, 2],
  ])
    put(at, [0x0c79, stage, 0x000f, 0x012a]);
  for (const [at, p] of [
    [0xb4d6, 0x186a0],
    [0xb36c, 0x24dd8],
    [0xb4f4, 0x20b00],
    [0xb502, 0x21900],
    [0xb2de, 0x1a518],
    [0xb2ec, 0x1bf30],
    [0xb31a, 0x322bc],
    [0xb328, 0x38e28],
    [0xb3d4, 0x3efd0],
    [0xb3e2, 0x3fa16],
    [0xb3fc, 0x1a518],
    [0xb40a, 0x1bf30],
    [0xb430, 0x21a48],
    [0xb43e, 0x21fd4],
    [0xb488, 0x24c48],
    [0xb496, 0x26160],
    [0xb4a8, 0x29bf8],
    [0xb4b6, 0x2a3c8],
  ])
    put(at, [0x0cb9, p >>> 16, p & 0xffff, 0x000f, 0x2a26]);
  long(0x9770 + 4, 0x20000);
  records.forEach((r, k) => {
    long(0x20000 + 16 * k, r.position);
    put(0x20004 + 16 * k, [r.descriptor ?? 0, r.kind ?? 0, r.lateral & 0xffff, r.height ?? 0, r.flags]);
  });
  long(0x20000 + 16 * records.length, 0xffffffff);
  return main;
}

test("a stage's objects are its records in order, each on road 1 where its flags' bit 7 is set", () => {
  const main = program([
    { position: 100, descriptor: 1980, lateral: -217, height: 72, flags: 0xa7 },
    { position: 300, descriptor: 2148, lateral: 231, height: 0, flags: 0x27 },
  ]);
  assert.deepEqual(
    bigRunObjects(main, 1).map((o) => [o.position, o.descriptor, o.road, o.lateral, o.height, o.color]),
    [
      [100, 1980, 1, -217, 72, 0x27],
      [300, 2148, 2, 231, 0, 0x27],
    ],
  );
  // A descriptor: its scales down (+0) and across (+2), size, tile and attribute.
  writer(main).put(0x127e00 + 1980, [0x7649, 0x5821, 0x42, 0xc0a, 0x14a, 0x1de0]);
  assert.deepEqual(bigRunDescriptor(main, 1980), {
    tile: 0xc0a,
    across: 3,
    down: 5,
    xScale: 0x58,
    yScale: 0x76,
    attribute: 0x1de0,
  });
  // A program whose routine differs is refused.
  main[0xb21d] = 0x2a;
  assert.throws(() => bigRunObjects(main, 1), /difference/);
});

test('bit 14 lays a road 2 object between the roads and a road 1 object across from road 2; bit 15 its height', () => {
  const objects = bigRunObjects(
    program([
      { position: 100, flags: 0x7220 },
      { position: 200, flags: 0x729e },
      { position: 300, flags: 0x8000 },
      { position: 400, flags: 0x9000 },
      { position: 500, flags: 0xb000 },
      { position: 600, flags: 0x3000 },
    ]),
    1,
  );
  assert.deepEqual(
    objects.map((o) => [o.face, o.faceFrom, o.faceTo, o.acrossFromOtherRoad, o.unshrunkHeight]),
    [
      [true, 2, 1, false, 0],
      [false, null, null, true, 0],
      [false, null, null, false, 1 / 2],
      [false, null, null, false, 1 / 8],
      [false, null, null, false, 0],
      [false, null, null, false, 0],
    ],
  );
  // A face's zoom down is half its roads' rows' difference, at most 0x1FF; a negative difference reads as more.
  assert.deepEqual([faceZoom(0x40), faceZoom(0x1ff), faceZoom(0x300), faceZoom(-1)], [0x20, 0xff, 0xff, 0xff]);
});

test("an object's priority is its stage's and position's where they decide, else what it rests on", () => {
  const main = program([]);
  const priority = objectPriority(main);
  const object = (o) => ({ position: 0x20000, lateral: 0, height: 0, ...o });
  // A face on road 2: 0x400 at its most zoom down, else 0x300, or 0x200 where $f0416 is 0x25.
  assert.deepEqual(priority(object({ road: 2, flags: 0x4000 }), 0, 0), {
    test: 'faceAtMost',
    yes: 0x400,
    no: { test: 'word416Is25', yes: 0x200, no: 0x300 },
  });
  // Across from road 2 on road 1: raised before 0x24DD8 (but in stage 0 before 0x186A0); past it, by the car's side.
  const across = object({ road: 1, flags: 0x4080, lateral: -323 });
  assert.equal(priority(across, 0, 0x10000), 0x200);
  assert.equal(priority(across, 0, 0x20000), 0x400);
  // Left of road 2's centre, it stands in front where the car is right of it, behind elsewhere.
  assert.deepEqual(priority(across, 1, 0x30000), { test: 'carRightOf', yes: 0x100, no: 0x200 });
  assert.deepEqual(priority({ ...across, lateral: 170 }, 1, 0x30000), {
    test: 'carRightOf',
    yes: 0x200,
    no: { test: 'carLeftOf', yes: 0x100, no: 0x200 },
  });
  // Stage 2's last window: 0x500 where its record lies at 0x22500 or on.
  const near = priority(object({ road: 2, flags: 0, position: 0x22600 }), 2, 0x21000);
  assert.equal(near.yes.yes, 0x500); // its road's word below it, that road's word 2 on clear: raised
});

/** BIG RUN's zip, where it lies at its place (`reference-media/big-run/rom/bigrun.zip`); none in CI. */
const ZIP = new URL('../../reference-media/big-run/rom/bigrun.zip', import.meta.url);

test(
  "its records of bit 14 and 15 are the audit's, by stage, road, descriptor and place",
  { skip: !existsSync(ZIP) },
  async () => {
    const set = new RomSet(BIG_RUN_ROMS.sets[0], [await readZip(new Uint8Array(readFileSync(ZIP)), 'bigrun.zip')]);
    const main = assembleBigRunMain(set);
    const of = (stage, keep) => {
      const objects = bigRunObjects(main, stage).filter(keep);
      const laterals = [...new Set(objects.map((o) => o.lateral))].sort((a, b) => a - b);
      const descriptors = [...new Set(objects.map((o) => o.descriptor))];
      return objects.length
        ? [objects.length, objects[0].position, objects.at(-1).position, laterals, descriptors]
        : [0];
    };
    const faces = (stage) => of(stage, (o) => o.face);
    const across = (stage) => of(stage, (o) => o.acrossFromOtherRoad);
    const ownRule = (stage) => of(stage, (o) => o.unshrunkHeight > 0 || (o.flags & 0x8000) !== 0);
    assert.deepEqual(faces(0), [45, 138400, 156000, [-232], [0xfa8]]);
    // The audit's table puts SPECIAL STAGE 1's from 157,000, its stage's first record of bit 14; its faces' is 158,400.
    assert.deepEqual(faces(1), [250, 158400, 280900, [-232, 140], [0xfa8]]);
    assert.equal(
      bigRunObjects(main, 1).filter((o) => o.face && o.position >= 158400 && o.position <= 183000).length,
      112,
    );
    assert.deepEqual(across(1), [26, 157000, 163000, [-323, 170], [0x564]]);
    assert.deepEqual(faces(2), [80, 213400, 229000, [-323, 200], [0x1e30]]);
    for (const stage of [3, 4, 5]) assert.deepEqual([faces(stage), across(stage)], [[0], [0]]);
    for (const stage of [0, 2]) assert.deepEqual(across(stage), [0]);
    assert.deepEqual(ownRule(1).slice(0, 3), [244, 291400, 339800]);
    assert.deepEqual(ownRule(1)[4], [0x990]);
    assert.deepEqual(ownRule(2).slice(0, 3), [31, 264500, 313000]);
    for (const stage of [0, 3, 4, 5]) assert.deepEqual(ownRule(stage), [0]);
  },
);

test("the sprites' palette is its boot table's first 24 entries and its stage's list from entry 25", () => {
  const main = new Uint8Array(0x140000);
  const { put, long } = writer(main);
  put(0x179c, [0x41f9, 0x0010, 0x0000, 0x43f9, 0x0009, 0xe800, 0x303c, 0x00bf]);
  put(0xb884, [0x41fa, 0x978c - 0xb886]);
  put(0xb894, [0x45f9, 0x0010, 0x0000]);
  put(0x100000 + 32 * 3, [0x1230]);
  long(0x978c + 8, 0x30000);
  put(0x30000, [1, 0x400, 0x420]); // two entries: from 0x100400 and 0x100420
  put(0x100420, [0x4560]);
  const palette = spritePalette(main, 2);
  assert.equal(palette[3][0], rgb555Of(0x1230));
  assert.equal(palette[26][0], rgb555Of(0x4560));
  assert.equal(palette[24], null);
  assert.equal(palette[27], null);
});

test("the own car's width is its frame's colored columns at its zoom over the road's pixels a unit, at any distance", () => {
  const main = new Uint8Array(0x140000);
  const { put, long } = writer(main);
  put(0x12200, [0x43f9, 0x0013, 0xb000]);
  put(0x122c4, [0x43fa, 0x1242a - 0x122c6]);
  long(0x1242a, 0x12a470);
  put(0x12a470 + 4, [0x23, 0x4000]);
  // The zoom 102,000 ÷ (d + 600) at d = 600: 85.
  put(0x13b000 + 2 * 600, [0x5555]);
  // Columns 3 to 60 colored: pen 1 there, pen 15 elsewhere.
  const pen = (tile, x) => {
    const column = ((tile - 0x4000) % 4) * 16 + x;
    return column >= 3 && column < 61 ? 1 : 15;
  };
  assert.ok(Math.abs(ownCarUnits(main, pen) - (58 * 85) / 128 / 0.5) < 1e-9);
});
