import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  applyCleaning,
  applyCourseChanges,
  joinCandidates,
  unneededKnotCandidates,
} from '../../tools/authoring/course-cleaning.ts';

const tsukuba = JSON.parse(
  await readFile(new URL('../../content/courses/tsukuba.course.json', import.meta.url), 'utf8'),
);

/** TSUKUBA with PVIs 0.6 m apart at the start of its first Section: a bump shorter than any sampling interval. */
function bumped() {
  const document = structuredClone(tsukuba);
  const at = (offset, y) => ({ at: { joint: 'home-a', offset }, y, curveLength: 0 });
  document.sections[0].profile.splice(1, 0, at(0.4, 0.0064), at(1, 0.0285), at(1.6, 0.0106));
  return document;
}

test('a knot whose removal changes the road height, however short the change, is needed', () => {
  const document = bumped();
  const scope = { pointers: ['/sections/0/profile/2'] };
  assert.deepEqual(unneededKnotCandidates(document, { tolerance: 0, scope }), []);
  // Within a tolerance above the bump's 2 cm it is not needed, and its move is measured as it is.
  const [found] = unneededKnotCandidates(document, { tolerance: 0.05, scope });
  assert.ok(found?.exact);
  assert.ok(Math.abs(found.shift - 0.02) < 0.001, `${found.shift}`);
});

test('candidates that change what another changes or takes are not applied together', () => {
  const candidate = (id, changes) => ({
    id,
    operation: 'x',
    pointer: '/sections/0',
    description: '',
    shift: 0,
    exact: true,
    changes,
  });
  const result = applyCleaning(tsukuba, [
    candidate('a', [{ pointer: '/sections/0/profile/1/y', before: 0.04, after: 0.041 }]),
    candidate('b', [{ pointer: '/sections/0/profile/1', before: null, after: undefined }]),
  ]);
  assert.equal(result.ok, false);
  // Near Positions each taking the other's (a join found both ways round) are never applied together.
  const joins = joinCandidates(tsukuba, { tolerance: 0.1 });
  const pair = joins.find((a) =>
    joins.some((b) => b.id === a.id.replace(/^join (\S+) to (\S+)$/, 'join $2 to $1') && b !== a),
  );
  assert.ok(pair, 'TSUKUBA has near Positions');
  const back = joins.find((b) => b.id === pair.id.replace(/^join (\S+) to (\S+)$/, 'join $2 to $1'));
  assert.equal(applyCleaning(tsukuba, [pair, back]).ok, false);
});

test('removals from one array go last first by index, /10 before /2', () => {
  const next = applyCourseChanges({ list: Array.from({ length: 12 }, (_, i) => i) }, [
    { pointer: '/list/2', before: 2, after: undefined },
    { pointer: '/list/10', before: 10, after: undefined },
  ]);
  assert.deepEqual(next.list, [0, 1, 3, 4, 5, 6, 7, 8, 9, 11]);
});
