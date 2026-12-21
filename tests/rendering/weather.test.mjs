import assert from 'node:assert/strict';
import test from 'node:test';
import { WEATHER_MOTION, WEATHER_VOLUME, weatherParticle } from '../../src/view/weather.js';
import { SIM_DT } from '../../src/race/fixed-step.js';

const motions = Object.entries(WEATHER_MOTION).flatMap(([falling, winds]) =>
  Object.entries(winds).map(([wind, motion]) => [`${falling} ${wind}`, motion]),
);

test('a weather particle never jumps: fixed along the road, driven across by its wind, falling, then landing in turn', () => {
  const { height } = WEATHER_VOLUME;
  for (const [name, motion] of motions)
    for (const pictures of [1, 2, 4])
      for (const [i, j, k] of [
        [0, 0, 0],
        [-3, 7, 2],
        [12, -5, 1],
      ]) {
        const at = (time) => ({ ...weatherParticle(i, j, k, motion, pictures, time, {}) });
        let before = at(0),
          restarts = 0;
        for (let step = 1; step < 20 / SIM_DT; step++) {
          const now = at(step * SIM_DT);
          const what = `${name}, ${pictures} pictures, cell ${i} ${j} ${k}, step ${step}`;
          for (const value of Object.values(now)) assert.ok(Number.isFinite(value), what);
          assert.equal(now.along, before.along, what);
          assert.ok(Math.abs(now.across - before.across - motion.acrossMps * SIM_DT) < 1e-9, what);
          assert.ok(now.up >= 0 && now.up <= height, what);
          if (motion.fallMps === 0) assert.deepEqual([now.up, now.picture], [before.up, 0], what);
          else if (now.picture === 0 && before.picture === 0 && now.up < before.up)
            // In the air: down by its fall.
            assert.ok(Math.abs(before.up - now.up - motion.fallMps * SIM_DT) < 1e-9, what);
          else if (now.picture > 0)
            // Landed: on the road, its pictures in turn.
            assert.ok(now.up === 0 && (now.picture === before.picture || now.picture === before.picture + 1), what);
          else {
            // Back to the top, only once it has shown its last landing picture (or landed, with one picture).
            assert.ok(before.picture === pictures - 1 || pictures === 1, what);
            assert.ok(now.up > height - motion.fallMps * SIM_DT - 1e-9, what);
            restarts++;
          }
          before = now;
        }
        if (motion.fallMps > 0) assert.ok(restarts > 0, `${name}: never fell to the road and back`);
      }
});
