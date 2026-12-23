import assert from 'node:assert/strict';
import test from 'node:test';
import { createRoadSky } from '../../src/view/route-sky.js';
import { createCourseRoute } from '../../src/course/course-route.js';
import { createCourseRouteVisualReaders } from '../../src/view/course-route-visual-readers.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { savedCourse } from '../course/saved-course.mjs';

/** A lap of Sections end to end, each `[length, [[station, color, transition], ...]]`. */
function lapOf(sections, circuit) {
  const starts = [0];
  for (const [length] of sections) starts.push(starts.at(-1) + length);
  const { length: count } = sections,
    length = starts.pop();
  return {
    circuit,
    length,
    sections: sections.map(([, environments]) => ({
      segments: [{ start: { heading: 0 } }],
      appearance: {
        environments: environments.map(([s, color, transition]) => ({ at: { s }, background: { color }, transition })),
      },
    })),
    startOf: (ordinal) => Math.floor(ordinal / count) * length + starts[ordinal - Math.floor(ordinal / count) * count],
    occurrence: () => ({ lapHeading: 0 }),
  };
}

test('the sky at a station is its last knot’s, and its change the last begun, across Section borders and lap lines', () => {
  // A change of 30 m begun 10 m before a border runs on into the next Section, which begins with the same sky; on a
  // circuit the last Section's 25 m change runs on over the line.
  const sections = [
    [70.1, [[0, 1, 0], [60.1, 2, 30]]], // prettier-ignore
    [40.3, [[0, 2, 0], [25, 3, 5], [35.2, 4, 0]]], // prettier-ignore
    [50, [[0, 4, 0], [40, 1, 25]]], // prettier-ignore
  ];
  for (const circuit of [false, true]) {
    const lap = lapOf(sections, circuit);
    const sky = createRoadSky(lap);
    const knots = (circuit ? [-1, 0, 1, 2] : [0]).flatMap((n) =>
      sections.flatMap(([, environments], k) =>
        environments.map(([s, color, transition]) => ({
          ...{ s: lap.startOf(n * sections.length + k) + s, background: { color }, transition },
        })),
      ),
    );
    const from = circuit ? 0 : -20,
      to = circuit ? 2 * lap.length : lap.length + 20;
    for (const near of [...knots.map((k) => k.s), 55, 65, 69, 180])
      for (const s of [near - 5, near - 1e-9, near, near + 1e-9, near + 2].filter((s) => s >= from && s <= to)) {
        const i = Math.max(
          0,
          knots.findLastIndex((k) => k.s <= s),
        );
        assert.deepEqual(sky.skyAt(s).to, knots[i].background, `s ${s}`);
        // The knots whose color is a new one begin a change.
        const j = knots.findLastIndex(
          (k, n) => n > 0 && k.s <= s && k.background.color !== knots[n - 1].background.color,
        );
        const share = j < 0 || knots[j].transition === 0 ? 1 : Math.min(1, (s - knots[j].s) / knots[j].transition);
        assert.equal(sky.shareAt(s), share, `s ${s}`);
        assert.deepEqual(sky.skyAt(s).from, share < 1 ? knots[j - 1].background : null, `s ${s}`);
      }
  }
});

test('the sky at a station is the same whatever stretch of the road is held, and has been', async () => {
  // The first Section red, the rest blue from the second's start over 1500 m.
  const { compile } = await savedCourse('outrun-a');
  const [red, blue] = [0x7c00, 0x001f];
  const course = requireLoaded(
    await compile(({ sections }) =>
      sections.forEach((section, k) => {
        section.environments = [
          { ...section.environments[0], background: { color: k ? blue : red }, window: null, transition: k ? 1500 : 0 },
        ];
        // No color pair: they lie within the saved environments.
        section.strips = section.strips.map((strip) => (strip.color?.from === undefined ? strip : { ...strip, color: strip.color.to })); // prettier-ignore
      }),
    ),
  );
  const { route, hold } = createCourseRoute(course.sections[0]);
  hold(0, Infinity);
  const [, second, third] = route.occurrences;
  const whole = createCourseRouteVisualReaders(route),
    kept = createCourseRouteVisualReaders(route);
  const stations = [second.start - 1, second.start + 150, second.start + 1400, third.start + 1];
  const read = (readers) => stations.map((s) => readers.read().skyAt(s));
  const expected = read(whole);
  assert.deepEqual(expected[1], { from: { color: red }, to: { color: blue }, p: 0.1 });
  // Forward, back a Section at a time, and across; by readers that have read all along and by new ones.
  for (const from of [third.start, second.start, 0, third.start, 0]) {
    hold(from, Infinity);
    assert.deepEqual(read(kept), expected, `held from ${from} m`);
    assert.deepEqual(read(createCourseRouteVisualReaders(route)), expected, `first read held from ${from} m`);
  }
});
