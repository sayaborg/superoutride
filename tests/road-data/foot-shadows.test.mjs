import assert from 'node:assert/strict';
import test from 'node:test';
import { footShadow, withoutShadow } from '../../tools/road-data/shared/foot-shadows.ts';

// Index 1 a bright body, 2 a darker body, 3 the shadow's black.
const colors = [0, 0x7fff, 0x2108, 0x0000];

/** A picture from rows of characters: `.` none, `b` the body, `d` the darker body, `s` the shadow's color. */
const picture = (rows) => ({
  width: rows[0].length,
  height: rows.length,
  indices: rows.flatMap((row) => [...row].map((c) => '.bds'.indexOf(c))),
  colors,
});
const at = (p, x, y) => y * p.width + x;

test("a wide ellipse of the darkest color at a picture's feet is its shadow, taken", () => {
  const p = picture([
    '......bbbb......',
    '......bbbb......',
    '......bbbb......',
    '......bbbb......',
    '......bbbb......',
    '......bbbb......',
    '......bbbb......',
    '......bbbb......',
    '......bbbb......',
    '......bbbb......',
    '......bbbb......',
    '......bbbb......',
    '...ssssssssss...',
    '.ssssssssssssss.',
    '...ssssssssss...',
  ]);
  const shadow = footShadow(p);
  assert.equal(shadow.kind, 'taken');
  assert.equal(shadow.pixels.size, 10 + 14 + 10);
  // Taken, its rows below the body go, its base point the body's bottom edge.
  const image = { name: 'p', width: p.width, height: p.height, anchorX: 8, indices: p.indices };
  const taken = withoutShadow(image, shadow.pixels);
  assert.equal(taken.height, 12);
  assert.equal(taken.anchorY, undefined);
});

test("a shadow climbing a trunk's side is cut where the trunk is, and kept as it touches the climb", () => {
  const p = picture([
    '....bbbbbbbb....',
    '....bbbbbbbb....',
    '.......dds......',
    '.......dds......',
    '.......dds......',
    '.......dds......',
    '.......dds......',
    '.......dds......',
    '..ssssssssssss..',
    '..ssssssssssss..',
  ]);
  const shadow = footShadow(p);
  // Only its rows on the ground are the shadow; the climb along the trunk is not.
  assert.deepEqual(
    [...shadow.pixels].map((k) => Math.floor(k / p.width)).sort(),
    new Array(24).fill(0).map((_, k) => (k < 12 ? 8 : 9)),
  );
  assert.equal(shadow.kind, 'kept');
  // K's table may take it all the same.
  assert.equal(footShadow(p, true).kind, 'taken');
});

test("a picture whose body shows the shadow's color beside it keeps its shadow", () => {
  const p = picture([
    '.....bbbbbb.....',
    '.....bbsbbb.....',
    '.....bbsbbb.....',
    '.....bbsbbb.....',
    '.....bbsbbb.....',
    '.....bbsbbb.....',
    '.....bbsbbb.....',
    '.....bbsbbb.....',
    '..ssssssssssss..',
    '..ssssssssssss..',
  ]);
  assert.equal(footShadow(p).kind, 'kept');
  assert.ok(!footShadow(p).pixels.has(at(p, 7, 7)));
});

test('a picture whose darkest color is brighter than a shadow, or whose dark rows are tall, has none', () => {
  const grey = { ...picture(['..bb..', '..bb..', 'ssssss']), colors: [0, 0x7fff, 0, 0x2108] };
  assert.equal(footShadow(grey).kind, 'none');
  const tall = picture(['..bb..', '..bb..', 'ssssss', 'ssssss', 'ssssss', 'ssssss']);
  assert.equal(footShadow(tall).kind, 'none');
});
