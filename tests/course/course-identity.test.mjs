import assert from 'node:assert/strict';
import test from 'node:test';
import { savedCourse, savedImage } from './saved-course.mjs';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { withOtherRoundings } from '../content/inexact-math.mjs';

const FUJI = 'pole-position-ii-fuji';
const { document: source } = await savedCourse(FUJI);

/** A course's identity (POLE POSITION II FUJI's) with `edit` applied to its document and the picture documents `images`. */
async function identity(edit = () => {}, images = {}, id = FUJI) {
  const { compile } = await savedCourse(id, { images });
  return requireLoaded(await compile(edit)).identity.buildSha256;
}

/** `name`'s saved picture changed by `change`, as `identity` takes it. */
async function pictured(name, change) {
  const image = await savedImage(name);
  change(image);
  return { [name]: image };
}

/** Every opaque color of a picture another. */
const recolor = (image) => {
  for (const palette of Object.values(image.palettes))
    palette.colors = palette.colors.map((color, i) => (i ? color ^ 1 : color));
};

const sprites = source.sections.flatMap((section) => section.sprites);
const tread = sprites.find((sprite) => sprite.tread)?.image;
const drawn = sprites.find((sprite) => !sprite.tread && sprite.body === null && sprite.image !== tread)?.image;

test("a course's identity is what runs read of it: a tread's shape counts, a color does not", async () => {
  assert.ok(tread && drawn, 'FUJI has a tread and a drawn-only picture');
  const base = await identity();
  // The tread's lying texels all opaque: the ground a tire reads changes (P0-02).
  assert.notEqual(
    await identity(undefined, await pictured(tread, (image) => (image.indices = image.indices.map(() => 1)))),
    base,
  );
  // A picture only drawn, given other colors; the road's Strips, given another color.
  assert.equal(await identity(undefined, await pictured(drawn, recolor)), base);
  assert.equal(
    await identity((document) => {
      for (const strip of document.sections[0].strips) if (strip.kind === 'strip') strip.color ^= 1;
    }),
    base,
  );
  // The tread in another material.
  assert.notEqual(
    await identity((document) => {
      for (const section of document.sections)
        for (const sprite of section.sprites) if (sprite.tread) sprite.tread.material = 'SAND';
    }),
    base,
  );
});

test("what drives and treads counts, its color does not: a crossing car's and a tread's", async () => {
  const crossing = (palette, meters) => (document) =>
    document.sections[0].crossings.push({
      vehicle: 'CHEVROLET_NOVA_1975',
      palette,
      at: { joint: document.sections[0].plan[0].id, offset: 1 },
      lateral: 0,
      to: 20,
      near: { meters, along: 0, across: 5, up: 0 },
    });
  const red = await identity(crossing('red', 40));
  assert.equal(await identity(crossing('blue', 40)), red);
  assert.notEqual(await identity(crossing('red', 41)), red);
  // The tread's picture in other colors, each texel as opaque as it was.
  assert.equal(await identity(undefined, await pictured(tread, recolor)), await identity());
});

test('a picture only drawn moves no identity wherever it is placed; the order of overlapping treads does', async () => {
  const base = await identity();
  const [index, section] = [...source.sections.entries()].find(([, s]) => s.sprites.length > 1);
  const decoration = { ...structuredClone(section.sprites[1]), body: null, lateral: 15 };
  delete decoration.tread;
  for (const at of [0, 1, section.sprites.length])
    assert.equal(
      await identity((document) => document.sections[index].sprites.splice(at, 0, structuredClone(decoration))),
      base,
      `a decoration at ${at}`,
    );
  // The tread again on itself in another material: under it or over it, a tire treads the one on top.
  const [treadSection, treadIndex] = source.sections
    .flatMap((s, i) => s.sprites.map((sprite, j) => [i, j, sprite]))
    .find(([, , sprite]) => sprite.tread);
  const sand = { ...structuredClone(source.sections[treadSection].sprites[treadIndex]), tread: { material: 'SAND' } };
  const layered = (offset) =>
    identity((document) => document.sections[treadSection].sprites.splice(treadIndex + offset, 0, sand));
  const [under, over] = [await layered(0), await layered(1)];
  assert.notEqual(under, base);
  assert.notEqual(over, base);
  assert.notEqual(under, over);
});

test("a course's identity holds no number an engine rounds: every one an ulp off either way gives the same", async () => {
  // TURBO OUTRUN 1's road comes near itself: its material ends on clip lines worked out from the plan.
  for (const id of [FUJI, 'turbo-outrun-section-1']) {
    const base = await identity(undefined, undefined, id);
    assert.deepEqual(await withOtherRoundings(() => identity(undefined, undefined, id)), [base, base]);
  }
});

test('a picture that breaks counts by the bodies of its pieces, not by its colors', async () => {
  const breaks = (document) => {
    for (const section of document.sections)
      for (const sprite of section.sprites)
        if (sprite.image === drawn)
          sprite.body = [{ across: 0, width: 0.1, movable: { launchDegrees: 45, near: null } }];
  };
  const base = await identity(breaks);
  assert.notEqual(base, await identity());
  const other = async (change) => identity(breaks, await pictured(drawn, change));
  assert.equal(await other(recolor), base);
  // Its upper half clear: its pieces' shares and centres change, its size does not.
  assert.notEqual(
    await other((image) => {
      image.indices = image.indices.map((index, i) => (i < image.indices.length / 2 ? 0 : index));
    }),
    base,
  );
});
