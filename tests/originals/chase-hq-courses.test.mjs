import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { RECORD_METRES } from '../../tools/originals/chase-hq/chase-hq-plan.ts';

const course = (id) =>
  JSON.parse(readFileSync(new URL(`../../content/originals/courses/${id}.course.json`, import.meta.url), 'utf8'));

test("CHASE H.Q.'s fork shows no ground between its road narrowing and the road not taken", () => {
  // Each stage's course, on its side of the stages' R L L L R.
  for (const [s, letter] of [...'RLLLR'].entries()) {
    const side = letter === 'R' ? 'right' : 'left';
    const id = `chase-hq-${s + 1}`;
    const { sections } = course(id);
    const k = sections.findIndex((s) => (s.boundaries ?? []).some((b) => b.id.startsWith('not-taken')));
    assert.ok(k > 0, `${id} draws no road not taken`);
    // The 12.3 m before the fork: the one road the original draws, its body across its full mask in metres.
    const body = sections[k - 1].strips.find((s) => s.material === 'ASPHALT' && s.left < 0 && s.right > 0);
    assert.equal(typeof body.left, 'number');
    assert.equal(typeof body.right, 'number');
    // From the fork's record on, the road not taken starts where that one road's other side was, its inner side at P.
    const first = (id) => sections[k].boundaries.find((b) => b.id === id).knots[0].lateral;
    const [inner, outer] =
      side === 'left' ? ['not-taken-left', 'not-taken-right'] : ['not-taken-right', 'not-taken-left'];
    // A knot's lateral is written to the micrometre.
    assert.equal(first(inner), 0);
    assert.ok(Math.abs(first(outer) - (side === 'left' ? body.right : body.left)) < 1e-6, `${id}: ${first(outer)}`);
  }
});

/** The record the road not taken begins at, the first of the fork's branch. */
const FORK_RECORD = 64;

/** A course's sprites, repeats expanded, each at its distance from the course's start; and where its records start. */
const placed = (id) => {
  let start = 0,
    fork;
  const sprites = course(id).sections.flatMap((section) => {
    const joints = new Map();
    let length = 0;
    for (const piece of section.plan) {
      joints.set(piece.id, length);
      length += piece.length;
    }
    joints.set('end', length);
    const s = (at) => start + joints.get(at.joint) + at.offset;
    const notTaken = (section.boundaries ?? []).find((b) => b.id === 'not-taken-centre');
    if (notTaken && fork === undefined) fork = s(notTaken.knots[0].at);
    const out = section.sprites.flatMap((sprite) =>
      sprite.kind === 'repeat'
        ? Array.from({ length: sprite.count }, (_, k) =>
            sprite.elements.map((e) => ({ ...e, s: s(e.at) + k * sprite.every })),
          ).flat()
        : [{ ...sprite, s: s(sprite.at) }],
    );
    start += length;
    return out;
  });
  const record = (k) => fork + (k - FORK_RECORD) * RECORD_METRES;
  const inRecord = (k) => sprites.filter((p) => p.s >= record(k) - 1e-3 && p.s < record(k + 1) - 1e-3);
  return { sprites, record, inRecord };
};

test("CHASE H.Q.'s stages' starts put out no thing of record 6", () => {
  for (let stage = 1; stage <= 5; stage++) {
    const { inRecord } = placed(`chase-hq-${stage}`);
    assert.ok(inRecord(5).length && inRecord(7).length, `chase-hq-${stage} has records 5's and 7's things`);
    assert.deepEqual(
      inRecord(6).map((p) => p.image),
      [],
      `chase-hq-${stage} puts out record 6's things`,
    );
  }
});

test("CHASE H.Q.'s chase road's first record takes the approach road's table's things", () => {
  // STAGE 1's record 160, its chase road's first: the approach road's section 0's first record's kinds, beside the
  // chase road's own record's bank of cloud.
  const kinds = new Set(
    placed('chase-hq-1')
      .inRecord(160)
      .map((p) => p.image)
      .filter((image) => !image.startsWith('chasehq-681')),
  );
  assert.deepEqual([...kinds].sort(), ['chasehq-34e', 'chasehq-36a']);
});

test("CHASE H.Q.'s road not taken stands its branch's first six records' things, with no body", () => {
  // STAGE 1 takes the right branch; its road not taken, the left, stands kind 0x3AB along its first six records.
  const { sprites, inRecord } = placed('chase-hq-1');
  const posts = sprites.filter((p) => p.image === 'chasehq-3ab');
  assert.ok(posts.length > 0);
  assert.ok(posts.every((p) => p.body === null));
  for (let k = FORK_RECORD; k < FORK_RECORD + 6; k++)
    assert.ok(
      inRecord(k).some((p) => p.image === 'chasehq-3ab'),
      `record ${k} stands no 0x3AB`,
    );
  assert.equal(
    posts.filter((p) => inRecord(FORK_RECORD - 1).includes(p) || inRecord(FORK_RECORD + 6).includes(p)).length,
    0,
  );
});
