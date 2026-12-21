import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import {
  bakeCoursePieces,
  bakeRefusal,
  findBakeEntries,
  unbakeCoursePieces,
} from '../../tools/authoring/course-bake.ts';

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
