import assert from 'node:assert/strict';
import test from 'node:test';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { savedCourse } from '../course/saved-course.mjs';
import { createStripGroundSampler, createStripRenderMetrics } from '../../src/view/strip-ground-sampler.js';

const { document, compile } = await savedCourse('super-hang-on-africa');

test('visual Strips can erase all ground without changing material slabs, support or material readings', async () => {
  const original = requireLoaded(await compile());
  const replacement = requireLoaded(
    await compile(({ sections }) => {
      for (const section of sections)
        section.strips = section.strips
          .filter((s) => s.kind === 'strip' && s.material !== null)
          .map((s) => ({ ...s, color: null }));
    }),
  );
  const a = original.sections[0],
    b = replacement.sections[0];
  assert.deepEqual(a.material.slabs, b.material.slabs);
  const surfaceA = a.material;
  const surfaceB = b.material;
  for (const s of [0, 45, 350, 700, a.coordinates.domain.end])
    for (const l of [-100, -8, -3, 0, 3, 8, 100]) assert.deepEqual(surfaceA.sample(s, l), surfaceB.sample(s, l));
  const sampler = createStripGroundSampler([
    { ground: b.appearance.color, start: 0, end: b.coordinates.domain.end, lateralOrigin: 0 },
  ]);
  // Bit 15 is never set in an RGB555 pixel.
  const pixels = new Uint16Array(320).fill(0x8000);
  // Pixel x at lateral -40 + x × 0.25.
  const laterals = { first: 0, k: 1, times: 0.25, minus: 40.125, over: 1 };
  sampler.sampleSpan(pixels, 0, 320, 350, laterals, 0, createStripRenderMetrics());
  assert.ok(
    pixels.every((p) => p === 0x8000),
    'transparent plane must preserve the existing BG/Painter pixels',
  );

  const invalidText = await compile(({ sections: [section] }) => {
    section.strips = [
      {
        kind: 'text',
        at: { joint: section.plan[0].id, offset: 40 },
        lateral: 0,
        height: 7,
        text: 'lowercase',
        color: 32767,
      },
    ];
  });
  assert.equal(invalidText.ok, false);
  assert.match(invalidText.diagnostics[0].path, /^\/sections\/0\/strips\/0\/text/);
});

test('a ground row takes the far color its depth reaches, a nearer row the near color, beneath the other Strips', async () => {
  const [near, middle, far, road] = [0x001f, 0x03e0, 0x7c00, 0x7fff];
  const joint = document.sections[0].plan[0].id;
  const strip = (left, right, color) => ({
    kind: 'strip',
    start: { joint, offset: 0 },
    end: { joint, offset: 40 },
    left,
    right,
    color,
    material: null,
  });
  // The ground with far colors, then the Section's materials alone, then a road over the ground.
  const strips = [
    strip(null, null, {
      near,
      far: [
        { beyond: 50, color: middle },
        { beyond: 120, color: far },
      ],
    }),
    ...document.sections[0].strips
      .filter((s) => s.kind === 'strip' && s.material !== null)
      .map((s) => ({ ...s, color: null })),
    strip(-3, 3, road),
  ];
  // The course with its first Section's Strips `written`.
  const stripped = (written) => compile(({ sections }) => (sections[0].strips = written));
  const compiled = requireLoaded(await stripped(strips));
  const section = compiled.sections[0];
  assert.deepEqual(
    section.appearance.under.map((band) => band.beyond),
    [0, 50, 120],
  );
  const sampler = createStripGroundSampler([
    {
      ground: section.appearance.color,
      under: section.appearance.under,
      start: 0,
      end: section.coordinates.domain.end,
      lateralOrigin: 0,
    },
  ]);
  for (const [depth, color] of [
    [10, near],
    [49.9, near],
    [50, middle],
    [119, middle],
    [120, far],
    [500, far],
  ]) {
    const pixels = new Uint16Array(2);
    sampler.sampleSpan(
      pixels,
      0,
      2,
      20,
      { first: 0, k: 1, times: 10, minus: 5, over: 1 },
      depth,
      createStripRenderMetrics(),
    );
    assert.deepEqual([...pixels], [road, color], `at ${depth} m`);
  }

  const [ground, ...over] = strips;
  const { far: colors } = ground.color;
  const unordered = await stripped([{ ...ground, color: { near, far: colors.toReversed() } }, ...over]);
  assert.equal(unordered.ok, false);
  assert.match(unordered.diagnostics[0].path, /^\/sections\/0\/strips\/0\/color/);
  // A Strip with far colors after one without, or a transparent Strip over them, is refused.
  for (const written of [
    [...over, ground],
    [...strips, strip(-1, 1, 'transparent')],
  ]) {
    const refused = await stripped(written);
    assert.equal(refused.ok, false);
    assert.equal(refused.diagnostics[0].code, 'invalid_strip');
  }
});
