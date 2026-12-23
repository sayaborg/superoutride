import assert from 'node:assert/strict';
import test from 'node:test';
import { createCourseRoute, routePosition } from '../../src/course/course-route.js';
import { createCourseRouteReaders } from '../../src/course/course-route-readers.js';
import { pictureDepthAt } from '../../src/image/picture-camera.js';
import { savedCourse, savedImage } from './saved-course.mjs';

const { document, compile } = await savedCourse('pole-position-ii-fuji');

/** The course compiled with `tread` given to the first placement of `image` (POLE POSITION II's puddle, lying). */
async function compiled(image, tread) {
  const [section, index] = document.sections
    .map((s, i) => [i, s.sprites.findIndex((e) => e.kind === 'sprite' && e.image === image)])
    .find(([, k]) => k >= 0);
  const result = await compile(({ sections }) => {
    // Every other tread taken away, so that this one is the course's only one (or none).
    for (const s of sections) for (const e of s.sprites) for (const x of e.elements ?? [e]) delete x.tread;
    if (tread) sections[section].sprites[index].tread = tread;
  });
  return { result, section: document.sections[section].id };
}

/** What a tire at `(s, l)` of a Section of `course` stands on, from the whole road laid. */
function footingIn(course, id) {
  const { route, hold } = createCourseRoute(course.sections[0]);
  hold(0, course.sections.reduce((sum, section) => sum + section.coordinates.domain.end, 0)); // prettier-ignore
  const { surfaces } = createCourseRouteReaders(route);
  const occurrence = route.occurrences.find((o) => o.section.id === id);
  return (s, l) => {
    const at = routePosition(occurrence, s, l);
    const out = { material: null, tread: null };
    surfaces.read(at.s, at.l, out);
    return out;
  };
}

test("a tread is its picture's opaque lying texels, in its material, over the ground", async () => {
  const { result, section } = await compiled('polepos2-150a', { material: 'WATER' });
  assert.ok(result.ok);
  const compiledSection = result.value.sections.find((s) => s.id === section);
  const { height, anchorY = height - 0.5 } = await savedImage('polepos2-150a');
  // The placement's station and lateral, as its compiled ground reads them.
  const plain = await compiled('polepos2-150a', null);
  const plainFooting = footingIn(plain.result.value, section),
    footing = footingIn(result.value, section);
  const length = compiledSection.coordinates.domain.end;
  let found = null;
  for (let s = 0; s < length && !found; s += 0.05)
    for (let l = -10; l <= 10 && !found; l += 0.05) {
      const { tread } = footing(s, l);
      if (tread) found = { s, l, tread };
    }
  assert.ok(found, 'the puddle is found');
  assert.equal(found.tread.material.id, 'WATER');
  assert.equal(footing(found.s, found.l).material.id, 'WATER');
  assert.notEqual(plainFooting(found.s, found.l).material?.id, 'WATER');
  assert.equal(plainFooting(found.s, found.l).tread, null);
  // What a tire observes of it is its material and color alone, no Section, so a run's observations are plain data.
  assert.deepEqual(Object.keys(found.tread), ['material', 'color']);
  assert.deepEqual(JSON.parse(JSON.stringify(found.tread)), found.tread);
  // It lies no farther along than its picture's rows, where the picture camera, 6 m behind, saw them.
  let near = found.s;
  while (near > 0 && footing(near - 0.01, found.l).tread) near -= 0.01;
  let far = found.s;
  while (far < length && footing(far + 0.01, found.l).tread) far += 0.01;
  assert.ok(far - near <= pictureDepthAt(-anchorY - 0.5, 6) - pictureDepthAt(height - anchorY - 0.5, 6) + 0.02);
});

test("a picture's treads share one shape, which no reader of theirs can write", async () => {
  const { value } = (await compiled('polepos2-150a', { material: 'WATER' })).result;
  const twice = await compile(({ sections }) => {
    for (const section of sections)
      section.sprites = section.sprites.flatMap((e) =>
        e.kind === 'sprite' && e.image === 'polepos2-150a' ? [e, { ...e, tread: { material: 'SNOW' } }] : [],
      );
  });
  assert.ok(twice.ok);
  const placed = [value, twice.value].flatMap((course) => course.sections.flatMap((s) => s.ground.treads.placed));
  assert.ok(placed.length > 2);
  assert.equal(new Set(placed.map((tread) => tread.shape)).size, 1);
  const { shape } = placed[0];
  assert.ok(Object.isFrozen(shape) && Object.isFrozen(shape.rows));
  assert.ok(shape.rows.every((row) => typeof row === 'string'));
});

test('a tread lies, and its material is known', async () => {
  const standing = document.sections
    .flatMap((s) => s.sprites)
    .find((e) => e.kind === 'sprite' && e.image !== 'polepos2-150a' && e.body === null);
  const { result } = await compiled(standing.image, { material: 'WATER' });
  assert.equal(result.ok, false);
  assert.deepEqual(
    result.diagnostics.map((d) => [d.code, d.path.replace(/^.*\/tread/, '/tread')]),
    [['invalid_placement', '/tread']],
  );
  const unknown = await compiled('polepos2-150a', { material: 'LAVA' });
  assert.equal(unknown.result.ok, false);
  assert.deepEqual(
    unknown.result.diagnostics.map((d) => [d.code, d.path.replace(/^.*\/tread/, '/tread')]),
    [['unresolved_reference', '/tread/material']],
  );
});
