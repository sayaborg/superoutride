import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/** A sprite's images, its group's elements' its own. */
const imagesOf = (sprite) => (sprite.elements ? sprite.elements.flatMap(imagesOf) : sprite.image ? [sprite.image] : []);

const COURSES = ['brazil', 'america', 'france', 'monaco', 'germany', 'spain', 'mexico', 'japan'];
const images = new Set(
  COURSES.flatMap((id) =>
    JSON.parse(
      readFileSync(
        new URL(`../../content/originals/courses/continental-circus-${id}.course.json`, import.meta.url),
        'utf8',
      ),
    ).sections.flatMap((s) => s.sprites.flatMap(imagesOf)),
  ),
);

test("CONTINENTAL CIRCUS's things standing side by side are each their own picture", () => {
  // A palm, a tree, a cactus or a building beside a board, lowest rows clear but its cells on the ground.
  for (const address of ['2889a', '2af84', '2b062', '2f234', '29d42', '280be', '280f8']) {
    assert.ok(images.has(`contcirc-${address}`), address);
    assert.ok(![...images].some((name) => name.startsWith(`contcirc-joined-${address}`)), address);
  }
});

test("CONTINENTAL CIRCUS's start gantry, its banner floating over its posts, stays one picture", () => {
  assert.ok(images.has('contcirc-joined-2809c'));
  assert.equal([...images].filter((name) => name.startsWith('contcirc-joined-')).length, 8 + 3);
});
