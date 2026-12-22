import assert from 'node:assert/strict';
import test from 'node:test';
import { loadScenarioCourse, runScenario } from './driving-harness.mjs';
import { trafficPresence } from './driving-observers.mjs';
import { POLICIES } from './driving-policies.mjs';

// What the scenarios' observers must refuse: runs in which what they look for did not happen.

test('a player held by its brake does not drive', async () => {
  const course = await loadScenarioCourse('tsukuba');
  const scenario = { name: 'held', vehicleId: 'PORSCHE_928_S4_1987', seconds: 5, rivals: 1, bounded: true };
  const held = { ...POLICIES.finish, input: () => ({ steering: 0, throttle: false, brake: true }) };
  await assert.rejects(runScenario(course, scenario, held), /PLAYER did not drive/);
  // Driven by its run driver, it does; READY's 3 s and its own 5 s are the steps it takes.
  assert.equal((await runScenario(course, scenario, POLICIES.finish)).ticks, 8 * 60);
});

test('traffic of every group leaves the view: one group leaving does not stand for the other', () => {
  const vehicle = (id, s) => ({
    id,
    observation: { vehicleId: 'GOLF_GTI_16V' },
    driving: { offset: {}, intent: {} },
    vehicle: { course: { s, l: 0 } },
    model: { compiledVehicle: { footprint: 2 } },
  });
  const [first, second] = [vehicle('TRAFFIC_0001', 0), vehicle('TRAFFIC_2_0001', 100)];
  const group = { vehicles: ['GOLF_GTI_16V'], path: 'line' };
  const verdictAfter = (...steps) => {
    const race = { traffic: [], player: { id: 'PLAYER' } };
    const observer = trafficPresence({
      scenario: { expect: { traffic: true } },
      race,
      setup: { plan: { traffic: [group, group] } },
      vehicle: { course: { s: 0 } },
      competitors: [],
    });
    steps.forEach((traffic, tick) => {
      race.traffic = traffic;
      observer.step({ tick });
    });
    return () => observer.verdict();
  };
  assert.throws(verdictAfter([first, second], [second]), /no traffic of group 2 left the view/);
  assert.doesNotThrow(verdictAfter([first, second], [second], []));
});
