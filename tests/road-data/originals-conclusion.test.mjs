import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { concludeOriginals, originalsContent } from '../../tools/road-data/original-outputs.ts';

// An isolated originals' place: a course whose new bytes differ from the committed ones, a picture as committed, and a
// file no conversion writes. It goes with its test `t`.
async function place(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'originals-'));
  t.after(() => rm(directory, { recursive: true }));
  const originals = path.join(directory, 'originals');
  const at = (file) => path.join(originals, file);
  await mkdir(path.dirname(at('courses/a.course.json')), { recursive: true });
  await mkdir(path.dirname(at('images/x.json')), { recursive: true });
  await writeFile(at('courses/a.course.json'), 'old');
  await writeFile(at('images/x.json'), 'x');
  await writeFile(at('images/gone.json'), 'gone');
  const files = async () =>
    Object.fromEntries(
      await Promise.all(
        (await readdir(originals, { recursive: true, withFileTypes: true }))
          .filter((entry) => entry.isFile())
          .map(async (entry) => {
            const file = path.join(entry.parentPath, entry.name);
            return [path.relative(originals, file), await readFile(file, 'utf8')];
          }),
      ),
    );
  /** A raise concluded there as its command does: for a check read alone, else opened to write. */
  const conclude = async (given, check, judged) => {
    using content = await originalsContent('originals', check, pathToFileURL(`${directory}/`));
    return await concludeOriginals(given, content, judged);
  };
  return { originals, files, conclude };
}

const raised = (overrides = {}) => ({
  failed: [],
  writers: new Map([
    ['courses/a.course.json', ['a-course']],
    ['images/x.json', ['a-course']],
  ]),
  writes: new Map([['courses/a.course.json', new TextEncoder().encode('new')]]),
  drawn: new Set(['x']),
  changed: ['a'],
  ...overrides,
});

const committed = { 'courses/a.course.json': 'old', 'images/x.json': 'x', 'images/gone.json': 'gone' };

test('a raise a check would fail on, but for what writing mends, writes nothing', async (t) => {
  const { files, conclude } = await place(t);
  // K's table judging a picture none draws, two conversions writing one file, a conversion failing: each a fault.
  for (const [fault, given, judged] of [
    ['a stale judgement', raised(), ['x', 'y']],
    ['two writers', raised({ writers: new Map([['courses/a.course.json', ['a-course', 'b-course']]]) }), ['x']],
    ['a failure', raised({ failed: ['b-course'] }), ['x']],
  ])
    for (const check of [false, true]) {
      const result = await conclude(given, check, judged);
      assert.equal(result.ok, false, `${fault}, check ${check}`);
      assert.equal(result.written, false, `${fault}, check ${check}`);
      assert.deepEqual(await files(), committed, `${fault}, check ${check}`);
    }
});

test('a sound raise is written whole, or with a check named where the place differs', async (t) => {
  const { files, conclude } = await place(t);
  const checked = await conclude(raised(), true, ['x']);
  assert.deepEqual([checked.ok, checked.written, checked.extra], [false, false, ['images/gone.json']]);
  assert.deepEqual(await files(), committed);
  const written = await conclude(raised(), false, ['x']);
  assert.deepEqual([written.ok, written.written], [true, true]);
  assert.deepEqual(await files(), { 'courses/a.course.json': 'new', 'images/x.json': 'x' });
  const again = await conclude(raised({ writes: new Map() }), true, ['x']);
  assert.deepEqual([again.ok, again.written], [true, false]);
});

test('a sound raise makes a place that is not there', async (t) => {
  const { originals, files, conclude } = await place(t);
  await rm(originals, { recursive: true });
  const checked = await conclude(raised(), true, ['x']);
  assert.deepEqual([checked.ok, checked.written, checked.extra], [false, false, []]);
  const written = await conclude(raised(), false, ['x']);
  assert.deepEqual([written.ok, written.written], [true, true]);
  assert.deepEqual(await files(), { 'courses/a.course.json': 'new' });
});

test('a course a raise only removes asks for the measuring again', async (t) => {
  const { originals, files, conclude } = await place(t);
  await writeFile(path.join(originals, 'courses/gone.course.json'), 'gone');
  const given = raised({ writes: new Map(), changed: [] });
  const checked = await conclude(given, true, ['x']);
  assert.deepEqual([checked.changedCourses, checked.measure], [['gone'], null]);
  const written = await conclude(given, false, ['x']);
  assert.deepEqual([written.changedCourses, written.measure], [['gone'], 'npm run measure -- generate']);
  assert.equal((await files())['courses/gone.course.json'], undefined);
});
