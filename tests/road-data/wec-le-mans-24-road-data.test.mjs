import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { roadsideTypes } from '../../tools/road-data/wec-le-mans-24/wec-le-mans-24-objects.ts';
import { raceEnd } from '../../tools/road-data/wec-le-mans-24/wec-le-mans-24-race.ts';
import { LAP, LINE } from '../../tools/road-data/wec-le-mans-24/wec-le-mans-24-road.ts';
import { timedBands } from '../../tools/road-data/wec-le-mans-24/wec-le-mans-24-road-picture.ts';
import { writer } from './program-writer.mjs';

// Road data readers on hand-made bytes: CI holds no ROM.

test('two bands alike at one time of day alone stay two at every time, each in its own colors', () => {
  const runs = [0, 1, 2].map((pen) => ({ from: 10 * pen, to: 10 * pen + 9, pen }));
  // Pens 0 and 1 share day's color alone, pens 1 and 2 every time's.
  const colors = { day: [5, 5, 5], night: [1, 2, 2] };
  const bands = timedBands(
    runs,
    ['day', 'night'],
    (pen, time) => [colors[time][pen]],
    () => 'ASPHALT',
    (x) => x,
  );
  const shape = (time) => bands(time).map((b) => [b.left, b.right, b.colors[0]]);
  assert.deepEqual(shape('day'), [
    [0, 10, 5],
    [10, 30, 5],
  ]);
  assert.deepEqual(shape('night'), [
    [0, 10, 1],
    [10, 30, 2],
  ]);
});

test("a race ends where the straight its finish lies on does, over the lap's end or not, and a lap of no arc is refused", () => {
  const record = (position, radius) => ({ position, radius, right: false, angle: 0, heading: 0 });
  assert.equal(
    raceEnd([record(0, 0), record(0x1000, 0)].concat(record(LINE + 0x2000, 9)), LINE + LAP),
    LAP + LINE + 0x2000,
  );
  // An arc before the line alone: the straight runs on into the next lap, to the arc.
  assert.equal(raceEnd([record(0, 0), record(0x100, 9), record(0x200, 0)], LINE + LAP), 2 * LAP + 0x100);
  assert.throws(() => raceEnd([record(0, 0), record(0x1000, 0)], LINE + LAP), /no arc/);
});

/** A main program with one roadside type, 1, its start's routine the words `routine`. */
const program = (routine) => {
  const main = new Uint8Array(0x30000);
  const { put, long } = writer(main);
  put(0x82b4, [0x2479, 0x0002, 0x4004, 0x1215, 0xd241, 0xc27c, 0x00fe, 0x3232, 0x1000, 0xccc1]);
  put(0x807e, [0x2079, 0x0002, 0x4008, 0x2070, 0x0004]);
  put(0x8960, [0x2079, 0x0000, 0x9ad4, 0x3230, 0x0000, 0x0801, 0x0000, 0x6706, 0x2b70, 0x0002, 0x0030]);
  put(0x9a70, [0x2479, 0x0000, 0x9ad4]);
  put(0x9aa8, [0x0832, 0x0001, 0x1001]);
  put(0x9ab4, [0x3628, 0x0030, 0x0828, 0x0000, 0x000b, 0x6702, 0x4443, 0x9443, 0x9440, 0x6a02, 0x4442]);
  put(0x9aca, [0xb468, 0x0032]);
  long(0x24004, 0x25000);
  put(0x25002, [0x0160]);
  long(0x24008, 0x26000);
  long(0x2600c, 0x20000);
  long(0x9ad4, 0x27000);
  put(0x27008, [3, 4, 20]);
  put(0x20000, routine);
  return main;
};
const day = { lap: 0, time: 0 };

test("a roadside type's routine is read once, for its records either side of the road and at every lap", () => {
  const mirroring = [0x1b7c, 0x0012, 0x000a, 0x3b7c, 0x0034, 0x0008];
  const main = program([...mirroring, 0x302d, 0x0002, 0x6b06, 0x1b7c, 0x0001, 0x000b, 0x4e75]);
  const type = roadsideTypes(main, [{ position: 0, lateral: 0, type: 1 }])(1);
  // Read already: the program's bytes no longer matter.
  main.fill(0);
  const pieces = (lateral) => type.pieces({ lateral, type: 1 }, day);
  assert.equal(type.scale, 0x160);
  assert.deepEqual(pieces(5), [
    { picture: 0x34, lateral: 5, height: 0, code: 0x12, mirrored: true, hit: { centre: 4, half: 20 } },
  ]);
  assert.equal(pieces(-5)[0].mirrored, false);
});

test('a type drawn on one lap alone puts nothing on the others, and a routine of no form known is refused', () => {
  const records = [{ position: 0, lateral: 0, type: 1 }];
  // Drawn on lap 4 (bne.w to its end, 0x20010); what it then draws is no form known.
  const gate = [0x302e, 0x0408, 0xb07c, 0x0004, 0x6600, 0x0006, 0x4e71, 0x4e71, 0x4295, 0x4e75];
  const type = roadsideTypes(program(gate), records)(1);
  for (const lap of [0, 1, 2, 3]) assert.deepEqual(type.pieces(records[0], { lap, time: 0 }), []);
  assert.throws(() => type.pieces(records[0], { lap: 4, time: 0 }), /no form/);
  assert.throws(() => roadsideTypes(program([0x4e71]), records), /no form/);
});

test("the kerbs' stripes begin again at each lap's start, alike past every crossing of the line", async () => {
  const file = 'content/originals/courses/wec-le-mans-24-le-mans.course.json';
  const { sections } = JSON.parse(await readFile(file, 'utf8'));
  // The Sections from the line's first three crossings: its colours apart, each one's kerb changes where the others' do.
  const past = [1, 5, 9].map((k) =>
    sections[k].strips
      .flatMap((s) => (s.kind === 'repeat' ? s.elements.map((e) => [s.every, e]) : [[0, s]]))
      .filter(([every, e]) => every > 0 && e.start.joint === sections[k].plan[0].id)
      .map(([every, e]) => [every, e.start.offset, e.end.offset]),
  );
  assert.ok(past[0].length > 0);
  assert.deepEqual(past[1], past[0]);
  assert.deepEqual(past[2], past[0]);
});
