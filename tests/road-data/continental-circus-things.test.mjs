import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/** A sprite and its group's elements, each placing an image. */
const leavesOf = (sprite) => (sprite.elements ? sprite.elements.flatMap(leavesOf) : sprite.image ? [sprite] : []);

const COURSES = ['brazil', 'america', 'france', 'monaco', 'germany', 'spain', 'mexico', 'japan'];
const placed = COURSES.flatMap((id) =>
  JSON.parse(
    readFileSync(
      new URL(`../../content/originals/courses/continental-circus-${id}.course.json`, import.meta.url),
      'utf8',
    ),
  ).sections.flatMap((s) => s.sprites.flatMap(leavesOf)),
);
const images = new Set(placed.map((sprite) => sprite.image));

test("CONTINENTAL CIRCUS's things standing side by side are each their own picture", () => {
  // A palm, a tree, a cactus or a building beside a board, lowest rows clear but its cells on the ground.
  for (const address of ['2889a', '2af84', '2b062', '2f234', '29d42']) {
    assert.ok(images.has(`contcirc-${address}`), address);
    assert.ok(![...images].some((name) => name.startsWith(`contcirc-joined-${address}`)), address);
  }
});

test("CONTINENTAL CIRCUS's start gantry and its CHECK POINT, its halves meeting at an edge, are each one picture", () => {
  assert.ok(images.has('contcirc-joined-2809c'));
  for (const half of ['280be', '280f8']) {
    assert.ok(images.has(`contcirc-joined-${half}`));
    assert.ok(!images.has(`contcirc-${half}`));
  }
  assert.equal([...images].filter((name) => name.startsWith('contcirc-joined-')).length, 8 + 2 + 3);
});

test("CONTINENTAL CIRCUS's things whose cells stand on the ground stand on their lowest colored rows", () => {
  // The crowds under parasols, the crowds in a row, the log cabins and the trees, 7 to 11 rows clear of the ground.
  const grounded = '2811a 28138 28156 2820a 28228 28192 281ec 28246 28264 3023c 3025a 3109e 310c8 310f2 3111c';
  for (const address of grounded.split(' ')) {
    const offsets = placed.filter((sprite) => sprite.image === `contcirc-${address}`).map((s) => s.groundOffset);
    assert.ok(offsets.length && offsets.every((offset) => offset === 0), address);
  }
});
