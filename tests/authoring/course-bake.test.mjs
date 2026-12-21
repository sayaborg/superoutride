import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import {
  bakeCoursePieces,
  bakeRefusal,
  combinationName,
  combinationPalettes,
  findBakeEntries,
  unbakeCoursePieces,
} from '../../tools/authoring/course-bake.ts';
import { alignBakePieces } from '../../tools/graphics/sprite-bake-align.ts';

const directory = new URL('../../content/originals/courses/', import.meta.url);
const courses = await Promise.all(
  (await readdir(directory))
    .filter((name) => name.endsWith('.course.json'))
    .map(async (name) => ({ name, document: JSON.parse(await readFile(new URL(name, directory), 'utf8')) })),
);
const at = (document, pointer) =>
  pointer
    .split('/')
    .slice(1)
    .reduce((value, key) => value[key], document);

test('a placement holding more than its picture (a tread) is never a piece to bake', () => {
  let pieces = 0;
  for (const { name, document } of courses)
    for (const entry of findBakeEntries(document))
      for (const site of entry.sites)
        for (const piece of site.pieces) {
          pieces++;
          const placement = at(document, piece.pointer);
          assert.equal(placement.tread, undefined, `${name} ${piece.pointer}`);
        }
  assert.ok(pieces > 0);
});

test('baking and putting back keeps every placement: its fields, order and place', () => {
  let baked = 0;
  for (const { name, document } of courses) {
    // The first entry that bakes whole (its pieces side by side at every site).
    const entry = findBakeEntries(document).find(
      (e) =>
        !bakeRefusal(
          e,
          e.sites[0].pieces.map(() => true),
        ),
    );
    if (!entry) continue;
    baked++;
    const included = entry.sites[0].pieces.map(() => true);
    const first = entry.sites[0].pieces[0];
    const made = bakeCoursePieces(document, entry, included, 'product-round-trip', 0.25, 0.5);
    assert.ok(made.ok, name);
    const pieces = entry.sites[0].pieces.map((piece) => ({
      image: piece.image,
      across: Math.round((piece.offset - first.offset - 0.25) * 1e9) / 1e9,
      up: Math.round((piece.groundOffset - 0.5) * 1e9) / 1e9,
    }));
    const back = unbakeCoursePieces(made.document, 'product-round-trip', pieces);
    assert.ok(back.ok, name);
    assert.deepEqual(back.document, document, name);
  }
  assert.ok(baked > 0);
});

test('a baked placement given more since is not put back', () => {
  const bakes = (e) =>
    !bakeRefusal(
      e,
      e.sites[0].pieces.map(() => true),
    );
  const { document } = courses.find(({ document }) => findBakeEntries(document).some(bakes));
  const entry = findBakeEntries(document).find(bakes);
  const baked = bakeCoursePieces(
    document,
    entry,
    entry.sites[0].pieces.map(() => true),
    'product-x',
    0,
    0,
  );
  const list = at(baked.document, entry.sites[0].list);
  const index = list.findIndex((element) => element.image === 'product-x');
  list[index] = { ...list[index], tread: { material: 'SAND' } };
  const pieces = entry.sites[0].pieces.map((piece) => ({ image: piece.image, across: 0, up: 0 }));
  assert.equal(unbakeCoursePieces(baked.document, 'product-x', pieces).ok, false);
});

const sprite = (image, palette, lateral) => ({
  kind: 'sprite',
  image,
  palette,
  at: 10,
  lateral,
  groundOffset: 0,
  body: null,
});
const course = (...sprites) => ({ sections: [{ sprites }] });

test('a baked picture’s palette names one combination of its pieces’ palettes, or the bake and its revert refuse', () => {
  assert.deepEqual(combinationPalettes(combinationName(['p1', 'p2'])), ['p1', 'p2']);
  const pieces = [
    { image: 'a', across: 0, up: 0 },
    { image: 'b', across: 0.5, up: 0 },
  ];
  const plain = course(sprite('a', 'p1', 1), sprite('b', 'p2', 1.5));
  const [entry] = findBakeEntries(plain);
  assert.equal(bakeRefusal(entry, [true, true]), null);
  const baked = bakeCoursePieces(plain, entry, [true, true], 'ab', 0, 0);
  assert.ok(baked.ok);
  assert.equal(baked.document.sections[0].sprites[0].palette, 'p1+p2');
  assert.deepEqual(unbakeCoursePieces(baked.document, 'ab', pieces).document, plain);

  // A placement colored by a combination is no piece: its name and another's would make three palettes of two pieces.
  assert.deepEqual(findBakeEntries(course(sprite('ab', 'p1+p2', 1), sprite('c', 'p3', 1.5))), []);
  // A placement whose palette is not a combination of as many pieces refuses the revert, not passes it by.
  const reverted = unbakeCoursePieces(course(sprite('ab', 'p1', 1)), 'ab', pieces);
  assert.equal(reverted.ok, false);
  assert.match(reverted.reason, /putting its pieces back would lose/);
});

test('Align pieces tells the anchor, a matched seam, an unmatched one and an unjudged piece apart', () => {
  const block = (width, height, slot) => ({ width, height, indices: new Uint8Array(width * height).fill(slot) });
  const piece = (frame, colors, across) => ({
    frame: { ...frame, anchorX: 0, anchorY: frame.height - 1 },
    colors,
    across,
    up: 0,
    moved: { x: 0, y: 0 },
  });
  const grey = [0, 0x4210],
    white = [0, 0x7fff],
    black = [0, 0];
  const { pieces } = alignBakePieces([
    piece(block(8, 8, 1), grey, 0),
    piece(block(4, 8, 1), grey, 8 / 40),
    piece(block(4, 8, 1), white, -4 / 40),
    piece(block(2, 2, 1), black, 2),
  ]);
  assert.deepEqual(
    pieces.map(({ outcome }) => outcome),
    ['anchor', 'matched', 'unmatched', 'unjudged'],
  );
  assert.equal(pieces[3].difference, null);
});
