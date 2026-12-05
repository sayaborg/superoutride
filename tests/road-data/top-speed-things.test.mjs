import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { RECORD_METRES } from '../../tools/road-data/top-speed/top-speed-plan.ts';
import { POSITION_METRES } from '../../tools/road-data/top-speed/top-speed-road.ts';

const COURSES = ['a', 'b', 'c', 'd'].map((c) => `top-speed-${c}`);
/** Where the car stands at GO, positions into its first record (S 0x13EE0). */
const GO_POSITIONS = 0x260;
/** A cloud bank's step, 0x1000 positions. */
const BANK_METRES = RECORD_METRES / 2;

const course = (id) =>
  JSON.parse(readFileSync(new URL(`../../content/originals/courses/${id}.course.json`, import.meta.url), 'utf8'));

/** A course's sprites, repeats expanded, each at its distance from the course's start. */
const sprites = (id) => {
  let start = 0;
  return course(id).sections.flatMap((section) => {
    const joints = new Map();
    let length = 0;
    for (const piece of section.plan) {
      joints.set(piece.id, length);
      length += piece.length;
    }
    joints.set('end', length);
    const s = (at) => start + joints.get(at.joint) + at.offset;
    const placed = section.sprites.flatMap((sprite) =>
      sprite.kind === 'repeat'
        ? Array.from({ length: sprite.count }, (_, k) =>
            sprite.elements.map((e) => ({ ...e, s: s(e.at) + k * sprite.every })),
          ).flat()
        : [{ ...sprite, s: s(sprite.at) }],
    );
    const grid = section.gates.find((g) => g.kind === 'start')?.grid[0];
    const go = grid ? s(grid.at) : undefined;
    start += length;
    return placed.map((p) => ({ ...p, go }));
  });
};

test("TOP SPEED's start puts out no thing of record 5", () => {
  for (const id of COURSES) {
    const all = sprites(id);
    // The first record, from the car's place at GO.
    const record0 = all.find((p) => p.go !== undefined).go - GO_POSITIONS * POSITION_METRES;
    const from = record0 + 5 * RECORD_METRES;
    const to = record0 + 6 * RECORD_METRES;
    const eps = 1e-3;
    assert.ok(
      all.some((p) => p.s >= from - RECORD_METRES - eps && p.s < from - eps),
      `${id} has record 4's things`,
    );
    assert.ok(
      all.some((p) => p.s >= to - eps && p.s < to + RECORD_METRES),
      `${id} has record 6's things`,
    );
    assert.deepEqual(
      all.filter((p) => p.s >= from - eps && p.s < to - eps).map((p) => `${p.image} ${p.s.toFixed(2)}`),
      [],
      `${id} puts out record 5's things`,
    );
  }
});

test("TOP SPEED B's banks of its fifth stage's section 9 take section 9's color set from its second record", () => {
  // The last stretch of banks, one every 0x1000 positions: the two its section's first record puts out are in the
  // section before's color set 8 (code 0x80C8, descriptor 140), the rest in set 9 (0x80C9, descriptor 141).
  const banks = sprites('top-speed-b')
    .filter((p) => /^topspeed-1(3[2-9]|4[01])-across$/.test(p.image))
    .sort((x, y) => x.s - y.s);
  let first = banks.length - 1;
  while (first > 0 && Math.abs(banks[first].s - banks[first - 1].s - BANK_METRES) < 1e-3) first -= 1;
  const stretch = banks.slice(first).map((p) => p.image.match(/^topspeed-(\d+)/)[1]);
  assert.deepEqual(stretch.slice(0, 3), ['140', '140', '141']);
  assert.ok(stretch.slice(2).every((d) => d === '141'));
});
