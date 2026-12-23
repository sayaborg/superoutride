import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bigRunDescriptors,
  bigRunObjects,
  faceZoom,
  ownCar,
  spritePalette,
} from '../../tools/originals/big-run/big-run-objects.ts';
import { rgb555Of } from '../../tools/originals/jaleco/palette.ts';
import { writer } from './program-writer.mjs';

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
  assert.deepEqual(bigRunDescriptors(main)(1980), {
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
  assert.ok(Math.abs(ownCar(main, pen).width - (58 * 85) / 128 / 0.5) < 1e-9);
});
