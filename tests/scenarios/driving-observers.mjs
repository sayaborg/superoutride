import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { PUFF_LIMIT } from '../../src/view/puffs.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { sectionPosition } from '../../src/course/course-route.js';
import { footprintsOverlap } from '../../src/race/body-contacts.js';
import { courseStartGrid } from '../../src/course/compiler/course-rules.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { MAXIMUM_VEHICLE_SPEED } from '../../src/vehicle/physics/vehicle-definitions.js';

/*
 * What a scenario observes of its run, apart from what drives it. Each observer is made for one run (`run`: the
 * scenario, scene, race, setup, the player's entry, actor and vehicle, and the competitors) and reads every
 * fixed step once it has been taken (`step(at)`: the tick, the race's step, whether READY held it, the player's shift
 * sequence and each competitor's actor, place and recoveries before it, the camera, whether the run has
 * ended); `verdict(end)` asserts what the run must have shown once it is over (`end`: the steps taken, the frames drawn and
 * whether the run reached its outcome); `evidence()` is what the scenario's result reports. A new check is one more observer.
 */

/** Every numeric leaf in live state, including nested wheel/control telemetry and derived getters. */
export function finiteState(value, path = '', seen = new Set()) {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} is not finite: ${value}`);
  } else if (value && typeof value === 'object' && !seen.has(value)) {
    seen.add(value);
    for (const [key, child] of Object.entries(value)) finiteState(child, `${path}.${key}`, seen);
  }
}

/** The player's position as `P<rank>/<competitors present>`, from the race's standing. */
const playerPosition = (race) => `P${race.standing.rank}/${race.standing.count}`;

/** A present vehicle's footprint along the road at its route position, as body contact lays it. */
const routeFootprint = ({ vehicle, model }) => ({
  s: vehicle.course.s,
  l: vehicle.course.l,
  length: model.compiledVehicle.footprint,
  width: model.compiledVehicle.footprint,
});

/**
 * The replay's trace: every step's puffs (places, shapes and colors), competitors' and traffic's state and progress,
 * who takes part, by ID, with their explosions, the crossing cars and knocked objects, the step's events in order (race
 * lines crossed, rivals joining and forking, the player's contacts) and camera, excluding wall-clock performance metrics
 * and pixels. A replay from the same inputs repeats it.
 */
export function replayTrace({ race, scene, puffs, competitors }) {
  const digest = createHash('sha256');
  return {
    step({ camera }) {
      for (const sprite of puffs.sprites(scene.world.coordinates))
        digest.update(
          `${sprite.x} ${sprite.y} ${sprite.z} ${sprite.asset.name} ${sprite.asset.levels[0].paletteRgb555[1]}`,
        );
      for (const c of competitors) {
        const next = c.progress.next?.s ?? (c.progress.status === 'FINISHED' ? null : undefined);
        digest.update(
          JSON.stringify([
            c.actor?.vehicle ?? null,
            c.actor?.recovery ?? null,
            c.progress.s,
            next ?? null,
            c.progress.acceptedFinishCount,
          ]),
        );
      }
      for (const t of race.traffic) digest.update(JSON.stringify([t.id, t.vehicle, t.step.state]));
      const { player, rivals, traffic, crossings, knocked } = race.observe();
      digest.update(
        JSON.stringify([
          [player, ...rivals, ...traffic].map(({ id, contactResponse }) => [id, contactResponse]),
          crossings.map(({ id, course, yaw }) => [id, course.s, course.l, yaw]),
          knocked.map(({ section, object, piece, state, s, l, y }) => [section.id, object, piece, state, s, l, y]),
          race.events.map(({ competitorId, landmark, lap, timeSeconds }) => [
            competitorId,
            landmark.id,
            lap,
            timeSeconds,
          ]),
          race.presenceEvents,
          race.playerContacts.starts,
        ]),
      );
      digest.update(JSON.stringify(camera));
    },
    evidence: () => ({ digest: digest.digest('hex') }),
  };
}

/**
 * What holds at every step of every run: finite state; no vehicle moves farther in a step than at the vehicle speed
 * bound (never a physics clamp) but by a recovery or an appearing competitor's new actor; each of the player's crossings accepted once;
 * no competitor's next accepted crossing or finish count regresses; and the puffs within their limit.
 */
export function stepInvariants({ race, scene, puffs, competitors }) {
  const accepted = new Set();
  const progress = competitors.map(() => ({ next: -Infinity, finishes: 0 }));
  let maxPuffs = 0;
  return {
    step({ tick, previous, camera }) {
      for (const event of race.events) {
        if (event.competitorId !== race.player.id) continue;
        const key = `${event.lap}:${event.landmark.id}`;
        assert.ok(!accepted.has(key), `crossing accepted twice: ${key}`);
        accepted.add(key);
      }
      finiteState(camera, 'camera');
      assert.ok(puffs.count <= PUFF_LIMIT, 'more puffs than the limit');
      maxPuffs = Math.max(maxPuffs, puffs.count);
      for (const [index, c] of competitors.entries()) {
        if (c.present) {
          const v = c.actor.vehicle;
          finiteState(v, c.id);
          finiteState(c.actor.recovery, `${c.id}.recovery`);
          const { actor, x, z, s } = previous[index] || {};
          if (c.actor === actor && !c.body.recovered && Math.hypot(v.x - x, v.z - z) > MAXIMUM_VEHICLE_SPEED * SIM_DT)
            assert.fail(`${c.id}: jumped at tick ${tick}: ${s} -> ${v.course.s} m`);
        }
        const next = c.progress.next?.s ?? (c.progress.status === 'FINISHED' ? Infinity : progress[index].next);
        assert.ok(next >= progress[index].next, `${c.id}: accepted crossing regressed at tick ${tick}`);
        assert.ok(c.progress.acceptedFinishCount >= progress[index].finishes, `${c.id}: finish count regressed`);
        progress[index] = { next, finishes: c.progress.acceptedFinishCount };
      }
      for (const t of race.traffic) finiteState(t.vehicle, t.id);
      // The resident occurrences, as rendered and sampled physically.
      for (const occurrence of scene.runtime.route.occurrences) {
        finiteState(
          {
            start: occurrence.start,
            end: occurrence.end,
            ordinal: occurrence.ordinal,
            lateralOrigin: occurrence.lateralOrigin,
            worldFromSection: occurrence.worldFromSection,
            sectionFromWorld: occurrence.sectionFromWorld,
          },
          'route',
        );
      }
    },
    evidence: () => ({ maxPuffs }),
  };
}

/**
 * The course's limits and recoveries: where a wall or course limit first pushed the player and each other vehicle,
 * each one's recoveries, the player's farthest lateral and whether it left the coordinate domain. Rivals and traffic,
 * which only their drivers drive, never recover and are never pushed; the player neither, unless its policy sends it
 * off the road (`offRoad`), when it must reach a limit and stay on the course.
 */
export function courseLimits({ race, vehicle, competitors }, policy) {
  const evidence = {
    outsideDomain: false,
    limitContact: null,
    otherContacts: {},
    otherRecoveries: {},
    farthestL: 0,
    recoveries: [],
  };
  return {
    step({ tick, step, previous }) {
      const player = competitors[0];
      if (player.actor.recovery.recoveries !== previous[0].recoveries)
        evidence.recoveries.push({ tick, reason: player.actor.recovery.lastReason });
      evidence.outsideDomain ||= !vehicle.course.inDomain;
      evidence.farthestL = Math.max(evidence.farthestL, Math.abs(vehicle.course.l));
      for (const id of step.barriers)
        if (id === race.player.id) evidence.limitContact ??= tick;
        else evidence.otherContacts[id] ??= tick;
      for (const v of [
        ...race.rivals.filter((c) => c.present).map((c) => ({ id: c.id, recovery: c.actor.recovery })),
        ...race.traffic.map((t) => ({ id: t.id, recovery: t.step.state })),
      ])
        if (v.recovery.recoveries > 0) evidence.otherRecoveries[v.id] = v.recovery.recoveries;
    },
    verdict() {
      assert.deepEqual(evidence.otherRecoveries, {}, 'a rival or traffic vehicle recovered');
      assert.deepEqual(evidence.otherContacts, {}, 'a wall or course limit pushed a rival or traffic vehicle');
      if (!policy.offRoad) {
        assert.equal(evidence.recoveries.length, 0, 'ordinary driving recovered');
        assert.equal(evidence.limitContact, null, 'ordinary driving met a wall or course limit');
        return;
      }
      assert.equal(evidence.recoveries.length, 0, 'a course limit let the player leave the course');
      assert.ok(!evidence.outsideDomain, 'left the coordinate domain');
      assert.notEqual(evidence.limitContact, null, 'never reached a course limit');
    },
    evidence: () => evidence,
  };
}

/** The least mean speed from GO of a competitor that drives, m/s: a crawl for any vehicle, out of reach of one held. */
export const DRIVING_SPEED = 10;

/**
 * The field drives: the scenario's rivals are there, and every competitor on the grid travels from GO to the ending, or
 * to the scenario's end, at `DRIVING_SPEED` or more in the mean. Its way and its time have the same ends: from before the
 * first step after GO to after the last one before the ending.
 */
export function fieldDrives({ scenario, race, competitors }) {
  const field = competitors.flatMap((c, index) => (c.present ? [{ c, index, from: null, to: null }] : []));
  let seconds = 0;
  return {
    step({ held, ended, previous }) {
      if (held || ended) return;
      seconds = race.clock.elapsedSeconds;
      for (const entry of field) {
        entry.from ??= previous[entry.index].s;
        entry.to = entry.c.progress.s;
      }
    },
    verdict() {
      assert.equal(field.length, 1 + (scenario.rivals ?? race.rivals.length), 'a rival is missing from the grid');
      assert.ok(seconds > 0, 'the field was never seen to drive');
      for (const { c, from, to } of field) {
        const speed = (to - from) / seconds;
        assert.ok(speed >= DRIVING_SPEED, `${c.id} did not drive: ${speed} m/s in the mean`);
      }
    },
    evidence: () => ({}),
  };
}

/**
 * Traffic: each vehicle's appearance, where none appears on another's footprint and a lane's traffic in a lane no
 * narrower than its vehicle; departures and the most present at once. A scenario that expects traffic sees vehicles of
 * each of its groups appear and leave, each its group's own on its group's path.
 */
export function trafficPresence({ scenario, scene, race, setup, vehicle, competitors }) {
  const traffic = { appeared: [], departed: new Set(), maxPresent: 0 };
  let ids = new Set();
  const laneWidth = (s, lane) => {
    const occurrence = scene.runtime.route.at(s);
    const lanes = occurrence.section.lanes.elements.flatMap((element) =>
      element.kind === 'lane' ? [element.lane] : [],
    );
    return courseBoundaryAt(lanes[lane].width, sectionPosition(occurrence, s, 0).s);
  };
  const expected = scenario.expect?.traffic === true;
  let groups = [];
  return {
    step({ tick }) {
      const present = new Set(race.traffic.map((t) => t.id));
      for (const t of race.traffic) {
        if (ids.has(t.id)) continue;
        traffic.appeared.push({
          id: t.id,
          vehicle: t.observation.vehicleId,
          line: t.driving.line.lane === null,
          tick,
          s: t.vehicle.course.s,
          playerS: vehicle.course.s,
        });
        for (const other of [...competitors.filter((c) => c.present).map((c) => c.actor), ...race.traffic])
          assert.ok(
            other.vehicle === t.vehicle || !footprintsOverlap(routeFootprint(t), routeFootprint(other)),
            `${t.id} appeared on ${other.vehicle === vehicle ? race.player.id : other.id}'s footprint`,
          );
        // Traffic of the racing line has taken the line from its lane as it appeared.
        const { s } = t.vehicle.course;
        if (t.driving.line.lane)
          assert.ok(
            laneWidth(s, t.driving.line.lane(s)) >= t.model.compiledVehicle.footprint,
            `${t.id} appeared in a lane narrower than its vehicle`,
          );
      }
      for (const id of ids) if (!present.has(id)) traffic.departed.add(id);
      ids = present;
      traffic.maxPresent = Math.max(traffic.maxPresent, present.size);
    },
    verdict() {
      if (!expected) return;
      assert.ok(traffic.appeared.length > 0, 'no traffic appeared');
      // The first group's IDs TRAFFIC_0001, … and TRAFFIC_-0001, …, the second's TRAFFIC_2_0001, ….
      groups = setup.plan.traffic.map((group, index) =>
        traffic.appeared.filter((t) =>
          index === 0 ? /^TRAFFIC_-?\d+$/.test(t.id) : t.id.startsWith(`TRAFFIC_${index + 1}_`),
        ),
      );
      assert.equal(
        groups.reduce((n, appeared) => n + appeared.length, 0),
        traffic.appeared.length,
        'traffic of no group',
      );
      setup.plan.traffic.forEach((group, index) => {
        assert.ok(groups[index].length > 0, `no traffic of group ${index + 1} appeared`);
        assert.ok(
          groups[index].some((t) => traffic.departed.has(t.id)),
          `no traffic of group ${index + 1} left the view`,
        );
        for (const t of groups[index]) {
          assert.ok(group.vehicles.includes(t.vehicle), `${t.id} is ${t.vehicle}, not of its group`);
          assert.equal(t.line, group.path === 'line', `${t.id} does not drive its group's path`);
        }
      });
    },
    evidence: () =>
      expected
        ? {
            traffic: {
              appeared: traffic.appeared.length,
              groups: groups.map((appeared) => appeared.length),
              departed: traffic.departed.size,
              maxPresent: traffic.maxPresent,
              first: traffic.appeared[0],
            },
          }
        : {},
  };
}

/**
 * Run rules, for a RACE or TIME ATTACK scenario that runs to its ending: the position counts the competitors present and
 * those finished; at the ending the race time stops, and after it race time, progress, events and the position hold while
 * the field moves. After it nobody joins and only a finished rival leaves, the opponent changing only as it leaves. The
 * ending is the scenario's expected one; TIME ATTACK runs alone from the first slot without a clock; a
 * run without a finish laps on; the takeover stops the finished player on its runout while the field drives.
 */
export function runRules({ scenario, race, vehicle, competitors, setup, course, entry, slot }) {
  let ending = null,
    result = null;
  // Who is in the run, and the opponent the player is ranked against.
  const field = () => ({
    present: competitors.filter((c) => c.present).map((c) => c.id),
    opponent: race.opponent?.id ?? null,
  });
  // Where each rival in the run is, by ID.
  const stations = () => new Map(race.rivals.filter((c) => c.present).map((c) => [c.id, c.actor.vehicle.course.s]));
  const finished = (c) => c.tally.finishSeconds !== null;
  return {
    step({ tick, ended }) {
      const counted = competitors.filter((c) => c.present || finished(c));
      if (race.outcome.status === 'RUNNING' || ended)
        assert.equal(race.standing.count, counted.length, 'position counts others than those present or finished');
      if (ended && !ending) {
        assert.equal(race.outcome.endSeconds, race.clock.elapsedSeconds, 'race time did not stop at the ending');
        ending = {
          tick,
          seconds: race.outcome.endSeconds,
          position: playerPosition(race),
          field: field(),
          progress: competitors.map((c) => [c.progress.s, c.progress.acceptedFinishCount]),
          stations: stations(),
        };
      } else if (ending) {
        assert.equal(race.clock.elapsedSeconds, ending.seconds, 'race time moved after the ending');
        assert.deepEqual(
          competitors.map((c) => [c.progress.s, c.progress.acceptedFinishCount]),
          ending.progress,
          'progress moved after the ending',
        );
        assert.equal(race.events.length, 0, 'events after the ending');
        const { present, opponent } = field();
        const stays = (id) => present.includes(id) || !finished(competitors.find((c) => c.id === id));
        assert.deepEqual(present, ending.field.present.filter(stays), 'the field changed after the ending');
        if (opponent !== ending.field.opponent)
          assert.ok(!present.includes(ending.field.opponent), 'the opponent changed after the ending');
        ending.field = { present, opponent };
        assert.equal(playerPosition(race), ending.position, 'position changed after the ending');
      }
    },
    verdict() {
      const { expect } = scenario;
      if (expect.outcome) {
        assert.equal(race.outcome.status, expect.outcome);
        assert.equal(race.outcome.cause, null);
      }
      assert.ok(ending, `${scenario.name}: never ended`);
      if (scenario.mode === 'TIME_ATTACK') {
        assert.equal(race.rivals.length, 0, 'TIME ATTACK has rivals');
        assert.equal(race.traffic.length, 0, 'TIME ATTACK has traffic');
        assert.equal(
          slot,
          courseStartGrid(course.gates, entry.listing.form === 'bike')[0],
          'TIME ATTACK does not start from the first grid slot',
        );
        assert.equal(race.clock.deadlineSeconds, null, 'TIME ATTACK has a clock');
      }
      let bestLapSeconds;
      if (scenario.endAfterLaps) {
        assert.equal(race.lapCount, null, 'a run without a finish has a lap count');
        assert.equal(race.player.tally.finishSeconds, null, 'a run without a finish finished');
        assert.equal(race.player.progress.acceptedFinishCount, scenario.endAfterLaps);
        assert.equal(race.lap, scenario.endAfterLaps + 1);
        assert.ok(
          race.player.tally.bestLapSeconds !== null &&
            race.player.tally.bestLapSeconds <= race.player.tally.lastLapSeconds,
        );
        bestLapSeconds = race.player.tally.bestLapSeconds;
      }
      if (expect.position) assert.equal(ending.position, expect.position);
      // The takeover's runout: the speed cap² / (2a) at the run driver's a, within the 5 % the plan's braking and the
      // mechanics agree to (model-check); the standard driver plans at 0.90 of the limit itself, with no margin left to
      // absorb the difference.
      const driver = setup.driverOf(setup.entries[0].vehicle);
      const runout = (1.05 * driver.speedCap ** 2) / (2 * driver.braking);
      const pastFinish = vehicle.course.s - ending.progress[0][0];
      const playerSpeed = Math.hypot(vehicle.longitudinalSpeed, vehicle.lateralSpeed);
      if (expect.stop) {
        assert.ok(playerSpeed < 0.05, `player still moving ${playerSpeed} m/s after the ending`);
        assert.ok(pastFinish > 0 && pastFinish <= runout, `player stopped ${pastFinish} m past the finish`);
      }
      // How far each rival still in the run has gone since the ending; one gone from it had finished.
      const rivalTravel = [...stations()].map(([id, s]) => [id, s - ending.stations.get(id)]);
      if (expect.rivalsDrive) {
        assert.ok(ending.stations.size > 0, 'no rival was in the run at the ending');
        for (const [id, travel] of rivalTravel) assert.ok(travel > 0, `${id} stopped at the ending`);
      }
      result = {
        ...(bestLapSeconds === undefined ? {} : { bestLapSeconds }),
        rules: {
          outcome: race.outcome.status,
          cause: race.outcome.cause,
          endSeconds: race.outcome.endSeconds,
          position: ending.position,
          pastFinish: Number(pastFinish.toFixed(3)),
          playerSpeed: Number(playerSpeed.toFixed(3)),
          rivalTravel: Object.fromEntries(rivalTravel.map(([id, d]) => [id, Number(d.toFixed(3))])),
        },
      };
    },
    evidence: () => result ?? {},
  };
}
