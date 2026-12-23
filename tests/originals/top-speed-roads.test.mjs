import assert from 'node:assert/strict';
import test from 'node:test';
import { rejoinedStages, TOP_SPEED_REJOINED_ROUTES } from '../../tools/originals/top-speed/top-speed-rejoined.ts';
import { courseSections, stagePaths, TOP_SPEED_ROUTES } from '../../tools/originals/top-speed/top-speed-road.ts';

const GOAL = 15;
/** TOP SPEED's five stages by their sections' next, the left and the right: one number where the road does not split. */
const NEXT = [
  { 0: 1, 1: 3, 3: 7 },
  { 0: [1, 2], 1: 3, 3: 7, 2: 5, 5: 11 },
  { 0: [1, 2], 1: 3, 3: 7, 2: [5, 6], 5: 11, 6: 13 },
  { 0: [1, 2], 1: [3, 4], 3: [7, 8], 4: [7, 8], 2: [5, 6], 5: 11, 6: [13, 14] },
  { 0: [1, 2], 1: [3, 4], 3: 7, 4: 9, 2: [5, 6], 5: [11, 12], 6: 13 },
];
const stages = NEXT.map((next) => ({
  sections: Array.from({ length: GOAL }, (_, section) => {
    const n = next[section] ?? GOAL;
    return { records: [], next: Array.isArray(n) ? n : [n, n] };
  }),
  goals: new Map(Array.from({ length: GOAL - 7 }, (_, k) => [7 + k, []])),
}));

const roadsOf = (stages, routes) =>
  new Map(
    routes.map((route) => {
      const sections = courseSections(stages, route.forks).filter((s) => s.section !== GOAL);
      return [
        route.id,
        NEXT.map((_, s) =>
          sections
            .filter((x) => x.stage === s)
            .map((x) => x.section)
            .join('-'),
        ),
      ];
    }),
  );
const roads = roadsOf(stages, TOP_SPEED_ROUTES);

test("TOP SPEED's courses run the sections of their words, the word's k-th letter at a stage's k-th fork", () => {
  assert.deepEqual(Object.fromEntries(roads), {
    'top-speed-a': ['0-1-3-7', '0-1-3-7', '0-1-3-7', '0-1-3-7', '0-1-3-7'],
    'top-speed-b': ['0-1-3-7', '0-1-3-7', '0-1-3-7', '0-1-4-8', '0-1-4-9'],
    'top-speed-c': ['0-1-3-7', '0-2-5-11', '0-2-5-11', '0-2-5-11', '0-2-5-11'],
    'top-speed-d': ['0-1-3-7', '0-2-5-11', '0-2-6-13', '0-2-6-14', '0-2-6-13'],
  });
});

test("TOP SPEED's courses leave unrun only stage 4's section 13 and stage 5's section 12", () => {
  const unrun = stages.flatMap((stage, s) => {
    const run = new Set([...roads.values()].flatMap((road) => road[s].split('-').map(Number)));
    const sections = new Set(stagePaths(stage).flat());
    return [...sections].filter((section) => !run.has(section)).map((section) => `${s + 1}:${section}`);
  });
  assert.deepEqual(unrun, ['4:13', '5:12']);
});

test('TOP SPEED REJOINED runs every road of its stages, stage 5 C on section 12', () => {
  const rejoined = rejoinedStages(stages);
  const run = roadsOf(rejoined, TOP_SPEED_REJOINED_ROUTES);
  assert.deepEqual(Object.fromEntries(run), {
    'top-speed-a-rejoined': ['0-1-3-7', '0-1-3-7', '0-1-3-7', '0-1-3-7', '0-1-3-7'],
    'top-speed-b-rejoined': ['0-1-3-7', '0-1-3-7', '0-1-3-7', '0-1-4-8', '0-1-4-9'],
    'top-speed-c-rejoined': ['0-1-3-7', '0-2-5-11', '0-2-5-11', '0-2-5-11', '0-2-5-12'],
    'top-speed-d-rejoined': ['0-1-3-7', '0-2-5-11', '0-2-6-13', '0-2-6-14', '0-2-6-13'],
  });
  rejoined.forEach((stage, s) => {
    const roads = new Set([...run.values()].map((road) => road[s]));
    assert.deepEqual(new Set(stagePaths(stage).map((p) => p.join('-'))), roads);
  });
});
