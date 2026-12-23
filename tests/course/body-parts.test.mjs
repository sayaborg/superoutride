import assert from 'node:assert/strict';
import test from 'node:test';
import { savedCourse, savedImage } from './saved-course.mjs';

const FUJI = 'pole-position-ii-fuji';
const course = await savedCourse(FUJI);
// Its first solid placement.
const [at, index] = course.document.sections
  .map((s, i) => [i, s.sprites.findIndex((e) => e.kind === 'sprite' && e.body?.length === 1)])
  .find(([, k]) => k >= 0);
const { id: sectionId, sprites } = course.document.sections[at];
const { image } = sprites[index];

/** The course compiled with that placement's body made `body` of its old one, its picture's saved document `picture`. */
const compiled = async (body, picture = null) =>
  (picture ? await savedCourse(FUJI, { images: { [image]: picture } }) : course).compile(({ sections }) => {
    const placement = sections[at].sprites[index];
    placement.body = body(placement.body);
  });

test("a body of two parts gives two solid objects, each its part's middle and width", async () => {
  const before = await course.compile();
  const after = await compiled(([part]) => [
    { ...part, across: -0.25, width: part.width / 2 },
    { ...part, across: 0.25, width: part.width / 2 },
  ]);
  assert.ok(before.ok && after.ok);
  // The objects one compile has and the other lacks: the placement's one part, and its two.
  const objects = (r) => {
    const section = r.value.sections.find((s) => s.id === sectionId);
    return section.objects.map((o, i) =>
      JSON.stringify([o.s, o.l, o.width, o.bottom, o.top, section.appearance.objectPictures[i]]),
    );
  };
  const [was, now] = [objects(before), objects(after)];
  const only = (a, b) => a.filter((o) => !b.includes(o)).map((o) => JSON.parse(o));
  const [[s, l, width, bottom, top, sprite]] = only(was, now);
  assert.deepEqual(
    only(now, was),
    [-0.25, 0.25].map((across) => [s, l + across, width / 2, bottom, top, sprite]),
  );
  assert.equal(now.length, was.length + 1);
});

test('a movable body is one part on its lateral, and a part stands within its picture', async () => {
  const movable = { launchDegrees: 30, near: null };
  const walking = await compiled(([part]) => [{ ...part, movable }, part]);
  assert.equal(walking.ok, false);
  assert.deepEqual(
    walking.diagnostics.map((d) => [d.code, d.path.replace(/^.*\/body/, '/body')]),
    [['invalid_placement', '/body/0/movable']],
  );
  const result = await compiled(([part]) => [{ ...part, across: 50 }]);
  assert.equal(result.ok, false);
  assert.deepEqual(
    result.diagnostics.map((d) => [d.code, d.path.replace(/^.*\/body/, '/body')]),
    [['invalid_placement', '/body/0/across']],
  );
});

test("a movable object's picture shows something and stands: else its placement is refused, by its place", async () => {
  const breaks = ([part]) => [{ ...part, movable: { launchDegrees: 30, near: null } }];
  assert.ok((await compiled(breaks)).ok);
  for (const change of [
    (saved) => saved.indices.fill(0),
    (saved) => Object.assign(saved, { lies: true, anchorY: -0.5 }),
    (saved) => (saved.anchorY = saved.height - 1.5),
  ]) {
    const picture = await savedImage(image);
    change(picture);
    const result = await compiled(breaks, picture);
    assert.equal(result.ok, false);
    assert.deepEqual(
      result.diagnostics.map((d) => [d.code, d.path.replace(/^\/sections\/\d+\/sprites\/\d+/, '')]),
      [['invalid_placement', '/image']],
    );
  }
});
