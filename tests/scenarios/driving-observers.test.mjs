import assert from 'node:assert/strict';
import test from 'node:test';
import { loadScenarioCourse, runScenario } from './driving-harness.mjs';
import { replayTrace, runRules, trafficPresence } from './driving-observers.mjs';
import { onRoad, POLICIES } from './driving-policies.mjs';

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
    driving: { line: { lane: null } },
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

/** A made race of the player and two rivals, of which `present` are in it, its `events` those of the step. */
function madeRace(present, events = []) {
  const observed = (id) => ({ id, contactResponse: { phase: 'driving', sequence: 0 } });
  const competitors = ['PLAYER', 'RIVAL_01', 'RIVAL_02'].map((id) => ({
    id,
    present: present.includes(id),
    progress: { s: 100, acceptedFinishCount: 0, next: null, status: 'FINISHED' },
    actor: { vehicle: { course: { s: 100 } }, recovery: {} },
  }));
  const rivals = present.filter((id) => id !== 'PLAYER');
  const race = {
    outcome: { status: 'GOAL', endSeconds: 10 },
    clock: { elapsedSeconds: 10 },
    standing: { rank: 1, count: present.length },
    opponent: { id: rivals[0] },
    rivals: competitors.slice(1),
    traffic: [],
    events,
    presenceEvents: [],
    playerContacts: { starts: [] },
    observe: () => ({
      player: observed('PLAYER'),
      rivals: rivals.map(observed),
      traffic: [],
      crossings: [],
      knocked: [],
    }),
  };
  return { race, competitors };
}

test('after the ending one rival standing in for another is a changed field, their count the same', () => {
  const after = (present) => {
    const { race, competitors } = madeRace(['PLAYER', 'RIVAL_01']);
    const observer = runRules({ race, competitors });
    observer.step({ tick: 0, ended: true });
    const next = madeRace(present);
    Object.assign(race, next.race);
    competitors.splice(0, 3, ...next.competitors);
    return () => observer.step({ tick: 1, ended: true });
  };
  assert.doesNotThrow(after(['PLAYER', 'RIVAL_01']));
  assert.throws(after(['PLAYER', 'RIVAL_02']), /the field changed after the ending/);
});

test('a replay with one rival standing in for another, or its events in another order, is another trace', () => {
  const event = (competitorId) => ({ competitorId, landmark: { id: 'CP1' }, lap: 0, timeSeconds: 1 });
  const digest = (...run) => {
    const observer = replayTrace({
      ...madeRace(...run),
      scene: { world: {} },
      puffs: { sprites: () => [] },
    });
    observer.step({ camera: {} });
    return observer.evidence().digest;
  };
  const field = ['PLAYER', 'RIVAL_01'];
  const events = [event('PLAYER'), event('RIVAL_01')];
  assert.equal(digest(field, events), digest(field, events));
  assert.notEqual(digest(field, events), digest(['PLAYER', 'RIVAL_02'], events));
  assert.notEqual(digest(field, events), digest(field, events.toReversed()));
});

test('a median between two roads is on neither', () => {
  const line = (l) => ({ vertices: [0, 100].map((s) => ({ at: { s }, l })) });
  const lane = (left, right) => ({
    kind: 'lane',
    lane: { left: line(left), right: line(right), width: line(right - left) },
  });
  const lanes = { elements: [lane(-10, -5), { kind: 'median', width: line(10) }, lane(5, 10)] };
  const occurrence = { start: 0, end: 100, lateralOrigin: 0, section: { lanes } };
  const at = (l) => onRoad({ runtime: { route: { at: () => occurrence } } }, { course: { s: 50, l } });
  assert.deepEqual([-7, 0, 7, 12].map(at), [true, false, true, false]);
});
