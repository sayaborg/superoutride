import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * TOP SPEED REJOINED's forks and merges by stage, from its course as converted: each fork the side its road takes and
 * the side its road not taken leaves by, and each merge the side its road comes in by, + right and - left.
 */
function stagesOf(road) {
  const { sections } = JSON.parse(
    readFileSync(new URL(`../../content/originals/courses/top-speed-${road}-rejoined.course.json`, import.meta.url)),
  );
  const side = (section, road) => {
    const at = (id) => section.boundaries.find((b) => b.id === `${road}-${id}`).knots[0].lateral;
    return Math.sign(at('outer') - at('centre'));
  };
  const roads = (section, kind) => [
    ...new Set(
      section.boundaries.filter((b) => b.id.startsWith(`${kind}-`)).map((b) => b.id.replace(/-(centre|outer)$/, '')),
    ),
  ];
  const stages = [{ forks: [], merges: [] }];
  sections.forEach((section, k) => {
    const stage = stages.at(-1);
    if (section.parting) {
      // The road not taken's edges are its own, its P and its outer side.
      const [leaving] = roads(section, 'leaving');
      assert.deepEqual(section.parting.roadNotTaken, [`${leaving}-centre`, `${leaving}-outer`]);
      stage.forks.push({ takes: section.parting.side === 'right' ? 1 : -1, leaves: side(section, leaving) });
    }
    // A merging road's last Section, where it comes in.
    for (const joining of roads(section, 'joining'))
      if (!sections[k + 1].boundaries.some((b) => b.id.startsWith(`${joining}-`)))
        stage.merges.push({ from: side(section, joining), lanes: sections[k + 1].lanes.map((l) => l.id).join('') });
    if (section.gates.some((g) => g.kind === 'checkpoint')) stages.push({ forks: [], merges: [] });
  });
  return stages;
}

// Each course's word, the side it takes at each of a stage's forks, STAGE 2 to 5 (K, 2026-12-03).
const WORDS = {
  a: ['L', 'L', 'LL', 'LL'],
  b: ['L', 'L', 'LR', 'LR'],
  c: ['R', 'RL', 'RL', 'RL'],
  d: ['R', 'RR', 'RR', 'RR'],
};
const sign = (letter) => (letter === 'R' ? 1 : -1);

for (const [road, word] of Object.entries(WORDS))
  test(`TOP SPEED ${road.toUpperCase()} REJOINED: each merge is its fork in a mirror, its road coming in from the side not taken`, () => {
    const stages = stagesOf(road);
    assert.equal(stages.length, 5);
    // Its start is stage 4's end (K, 2026-12-21): no fork, and stage 4's merges.
    stages.forEach((stage, s) => {
      const takes = [...word[s === 0 ? 2 : s - 1]].map(sign);
      // At each fork it takes its word's side, and the road not taken leaves by the other.
      assert.deepEqual(stage.forks, s === 0 ? [] : takes.map((t) => ({ takes: t, leaves: -t })));
      // The roads that split last merge first: each merge's road comes in by the side not taken at the fork it mirrors,
      // its lanes then the course's own, on that side of P.
      assert.deepEqual(
        stage.merges.map((m) => m.from),
        [...takes].reverse().map((t) => -t),
      );
      for (const m of stage.merges) assert.match(m.lanes, m.from > 0 ? /cde/ : /bcd/);
    });
  });

// Where each road merges, a joining names the courses whose road it is (K, 2026-12-21): those that took the other side
// at the fork it mirrors, having taken this course's sides at that stage's forks before it; on its lane one out from P's
// nearest on the side it comes in by; mirroring that fork's parting, or at the start none.
for (const [road, word] of Object.entries(WORDS))
  test(`TOP SPEED ${road.toUpperCase()} REJOINED: each joining names the courses whose road comes in there, and the fork it mirrors`, () => {
    const { sections } = JSON.parse(
      readFileSync(new URL(`../../content/originals/courses/top-speed-${road}-rejoined.course.json`, import.meta.url)),
    );
    let stage = 0;
    const partings = [[], [], [], [], []];
    const joinings = [[], [], [], [], []];
    for (const section of sections) {
      if (section.parting) partings[stage].push(section.id);
      joinings[stage].push(...section.gates.filter((g) => g.kind === 'joining'));
      if (section.gates.some((g) => g.kind === 'checkpoint')) stage += 1;
    }
    joinings.forEach((stageJoinings, s) => {
      const w = s === 0 ? 2 : s - 1;
      const own = word[w];
      // The roads that split last merge first.
      const expected = [...own].map((letter, i) => ({
        lane: letter === 'R' ? 'b' : 'e',
        parting: s === 0 ? null : partings[s][i],
        courses: Object.entries(WORDS)
          .filter(
            ([other, theirs]) => other !== road && theirs[w].slice(0, i) === own.slice(0, i) && theirs[w][i] !== letter,
          )
          .map(([other]) => `top-speed-${other}-rejoined`),
      }));
      assert.deepEqual(
        stageJoinings.map(({ lane, parting, courses }) => ({ lane, parting, courses })),
        expected.reverse(),
      );
    });
  });
