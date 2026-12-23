import assert from 'node:assert/strict';
import test from 'node:test';
import { loadScenarioCourse, runScenario } from './driving-harness.mjs';
import { DRIVING_SPEED, fieldDrives, replayTrace, runRules, trafficPresence } from './driving-observers.mjs';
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

test('a competitor at a steady speed is judged at that speed, however short its run', () => {
  // `steps` steps from GO, 64 a second so that every sum is exact, the one after them the ending's.
  const verdictAt = (speed, steps) => {
    const progress = { s: 100 };
    const race = { clock: { elapsedSeconds: 0 }, rivals: [] };
    const competitors = [{ id: 'PLAYER', present: true, progress }];
    const observer = fieldDrives({ scenario: {}, race, competitors });
    observer.step({ held: true, ended: false, previous: [{ s: 0 }] });
    for (let step = 0; step <= steps; step++) {
      const previous = [{ s: progress.s }];
      const ended = step === steps;
      progress.s += speed / 64;
      if (!ended) race.clock.elapsedSeconds += 1 / 64;
      observer.step({ held: false, ended, previous });
    }
    return () => observer.verdict();
  };
  for (const steps of [1, 64]) {
    assert.doesNotThrow(verdictAt(DRIVING_SPEED, steps));
    assert.doesNotThrow(verdictAt(DRIVING_SPEED + 0.125, steps));
    assert.throws(verdictAt(DRIVING_SPEED - 0.125, steps), /PLAYER did not drive: 9.875 m/);
  }
  assert.throws(verdictAt(DRIVING_SPEED, 0), /never seen to drive/);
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

/**
 * A made race of the player and two rivals, of which `present` are in it and `finished` have finished, its `events` those
 * of the step.
 */
function madeRace(present, { events = [], finished = ['PLAYER'] } = {}) {
  const observed = (id) => ({ id, contactResponse: { phase: 'driving', sequence: 0 } });
  const competitors = ['PLAYER', 'RIVAL_01', 'RIVAL_02'].map((id) => ({
    id,
    present: present.includes(id),
    tally: { finishSeconds: finished.includes(id) ? 9 : null },
    progress: { s: 100, acceptedFinishCount: 0, next: null, status: 'FINISHED' },
    actor: present.includes(id) ? { vehicle: { course: { s: 100 } }, recovery: {} } : null,
  }));
  const rivals = present.filter((id) => id !== 'PLAYER');
  const race = {
    outcome: { status: 'GOAL', endSeconds: 10 },
    clock: { elapsedSeconds: 10 },
    standing: { rank: 1, count: competitors.filter((c) => c.present || c.tally.finishSeconds !== null).length },
    opponent: rivals.length ? { id: rivals[0] } : null,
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

test('after the ending nobody joins, only a finished rival leaves, and the opponent changes only as it leaves', () => {
  const after = (before, present, finished, opponent) => {
    const { race, competitors } = madeRace(before, { finished });
    const observer = runRules({ race, competitors });
    observer.step({ tick: 0, ended: true });
    const next = madeRace(present, { finished });
    Object.assign(race, next.race, opponent && { opponent: { id: opponent } });
    competitors.splice(0, 3, ...next.competitors);
    return () => observer.step({ tick: 1, ended: true });
  };
  const all = ['PLAYER', 'RIVAL_01', 'RIVAL_02'];
  const changed = /the field changed after the ending/;
  assert.doesNotThrow(after(all, all, ['PLAYER']));
  // RIVAL_01, the opponent, finished before the ending and leaves: the opponent is another.
  assert.doesNotThrow(after(all, ['PLAYER', 'RIVAL_02'], ['PLAYER', 'RIVAL_01']));
  // One that has not finished leaves; one joins, finished or not; one stands in for another, their count the same.
  assert.throws(after(all, ['PLAYER', 'RIVAL_02'], ['PLAYER']), changed);
  assert.throws(after(['PLAYER', 'RIVAL_01'], all, ['PLAYER']), changed);
  assert.throws(after(['PLAYER', 'RIVAL_01'], all, all), changed);
  assert.throws(after(['PLAYER', 'RIVAL_01'], ['PLAYER', 'RIVAL_02'], ['PLAYER']), changed);
  // The opponent is another while it is still in the run.
  assert.throws(after(all, all, ['PLAYER'], 'RIVAL_02'), /the opponent changed after the ending/);
});

test('a finished rival gone by the ending or after it leaves the verdict to those still in the run', () => {
  const all = ['PLAYER', 'RIVAL_01', 'RIVAL_02'];
  const finished = ['PLAYER', 'RIVAL_01'];
  const vehicle = { course: { s: 100 }, longitudinalSpeed: 0, lateralSpeed: 0 };
  const driver = { speedCap: 50, braking: 10 };
  // The run ends with `atEnding` in it, then `after`, RIVAL_02 having gone `travel` metres on.
  const verdict = (atEnding, after, travel) => {
    const { race, competitors } = madeRace(atEnding, { finished });
    const observer = runRules({
      scenario: { name: 'made', expect: { rivalsDrive: true } },
      race,
      vehicle,
      competitors,
      setup: { entries: [{}], driverOf: () => driver },
    });
    observer.step({ tick: 0, ended: true });
    const next = madeRace(after, { finished });
    Object.assign(race, next.race);
    competitors.splice(0, 3, ...next.competitors);
    observer.step({ tick: 1, ended: true });
    next.competitors[2].actor.vehicle.course.s += travel;
    observer.verdict();
    return observer.evidence().rules.rivalTravel;
  };
  const left = ['PLAYER', 'RIVAL_02'];
  assert.deepEqual(verdict(left, left, 5), { RIVAL_02: 5 });
  assert.deepEqual(verdict(all, left, 5), { RIVAL_02: 5 });
  assert.throws(() => verdict(all, left, 0), /RIVAL_02 stopped at the ending/);
});

test('a replay with one rival standing in for another, or its events in another order, is another trace', () => {
  const event = (competitorId) => ({ competitorId, landmark: { id: 'CP1' }, lap: 0, timeSeconds: 1 });
  const digest = (present, events) => {
    const observer = replayTrace({
      ...madeRace(present, { events }),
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
