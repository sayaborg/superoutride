import assert from 'node:assert/strict';
import test from 'node:test';
import { finalLap2Surface } from '../../tools/road-data/final-lap-2/final-lap-2-surface.ts';
import { LAP_UNITS, STEP_UNITS } from '../../tools/road-data/final-lap-2/final-lap-2-road.ts';

const [GROUND, ASPHALT, DARK, LIGHT, RED, WHITE] = [0x6f55, 0x39ce, 0x4a52, 0x6739, 0x4400, 0x5294];
/** A row of 40 columns: ground, a band of `band` (columns 8 to 12), the left edge line, asphalt, the right one, ground. */
const row = (band) => [
  ...Array(8).fill(GROUND),
  ...Array(4).fill(band),
  ...[DARK, LIGHT, LIGHT, DARK],
  ...Array(16).fill(ASPHALT),
  ...[DARK, LIGHT, LIGHT, DARK],
  ...Array(4).fill(GROUND),
];
const line = (from) => ({ colors: [DARK, LIGHT, LIGHT, DARK], from, column: from + 2, middle: from + 2 - 24 });

test('a band beyond an edge line is a kerb where its colors change along it, not where one of them lies alone', () => {
  // A kerb red and white by turns, 16 units each, over units 1024 to 2048; a red band alone over 4096 to 5120.
  const ids = Uint32Array.from({ length: LAP_UNITS }, (_, u) => {
    if (u >= 1024 && u < 2048) return 1 + ((u >> 4) & 1);
    return u >= 4096 && u < 5120 ? 1 : 0;
  });
  const strips = finalLap2Surface({
    rows: [row(GROUND), row(RED), row(WHITE)],
    ids,
    edges: Array(LAP_UNITS / STEP_UNITS).fill(14),
    lines: [line(12), line(32)],
    centre: 24,
    metres: 1,
    line: 512,
    station: (u) => (u - 512 + LAP_UNITS) % LAP_UNITS,
    length: LAP_UNITS,
  });
  const kerbs = strips.filter((s) => s.parts.some((p) => p.material));
  assert.deepEqual(
    kerbs.map(({ parts, count }) => [parts.map((p) => [p.from, p.to, p.color, p.material]), count]),
    [[[[512, 1536, null, 'KERB']], 1]],
  );
  // The band alone is laid in its color; the kerb's material lies beneath every color.
  assert.ok(strips.some((s) => s.parts.some((p) => p.color === RED && p.from === 3584 && p.to === 4608)));
  assert.equal(strips.indexOf(kerbs[0]), 0);
});
