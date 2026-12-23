import assert from 'node:assert/strict';
import test from 'node:test';
import { repeated } from '../../tools/originals/shared/section-writing.ts';

// What lies on the road is painted, and its tread read, in the elements' order: equal pictures are not brought together
// past another between them. Equal standing ones are.
test('what lies on the road keeps its order', () => {
  const element = (image, offset, lying) => ({
    kind: 'sprite',
    image,
    at: { joint: 'start', offset },
    body: null,
    ...(lying && { tread: { material: image } }),
  });
  const written = (lying) =>
    repeated([element('water', 10, lying), element('sand', 19, lying), element('water', 20, lying)]).map((e) =>
      e.kind === 'repeat' ? `${e.count} ${e.elements[0].image}` : e.image,
    );
  assert.deepEqual(written(true), ['water', 'sand', 'water']);
  assert.deepEqual(written(false), ['2 water', 'sand']);
});
