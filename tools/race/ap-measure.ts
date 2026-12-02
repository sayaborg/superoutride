/**
 * Stage AP measurement (never main): one series class from GO for up to `--seconds` (300) or the player's GOAL, seed
 * `--seed` (7), no clock, the class's own player vehicle driven by its run driver. It records the racing line drivers'
 * jams and the reason each jammed plan took, and every driver's brake onsets. `--trial` turns on the brake trial.
 * `--check S` instead runs the first S seconds with and without the recorder and compares every vehicle's state.
 * Usage: node --import tsx tools/race/ap-measure.ts SERIES CLASS [--seconds N] [--seed N] [--trial] [--check S]
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { readDeliveredContent } from '../course/read-content.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { classOnCourse, loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { apRecord } from '../../src/race/ap-record.js';
import { PLANNED_DRIVER } from '../../src/race/planned-driver.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
const args = process.argv.slice(2);
const [seriesId, classId] = args;
const opt = (name: string, fallback: string | null) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1]!;
};
const SECONDS = Number(opt('--seconds', '300'));
const SEED = Number(opt('--seed', '7'));
const TRIAL = args.includes('--trial');
const CHECK = opt('--check', null);
const OUT = opt('--out', null);

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = { vehicles: definitions.vehicles, driving: definitions.driving, materials };
const series = await loadSeriesCatalog(
  content,
  definitions.vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);
const cls = series.seriesClass(seriesId!, classId!);
if (!cls) throw new RangeError(`No class ${seriesId} ${classId}`);
const course = await loadDeliveredCourse(content, cls.course!, materials);
const vehicleId = cls.vehicles[0]!;
const onCourse = classOnCourse(cls, course, vehicleId, definitions.vehicles);
// No clock: the class without its margin.
const runClass = Object.freeze({ ...onCourse, timeMargin: null });
const prepared = await prepareRun(content, catalog, course, runClass, { mode: 'RACE', vehicleId, color: null });

const idle = { steering: 0, throttle: false, brake: false };

function newRace() {
  const scene = createCourseScene(course.entry, course.gates, definitions.vehicles);
  const race = createCourseRace({ setup: prepared.resolve(SEED), runtime: scene.runtime });
  race.start();
  return race;
}

// ---------------------------------------------------------------- the field's bodies and their kinds
const bodiesOf = (race: any): any[] => [
  race.player.body,
  ...race.rivals.filter((c: any) => c.present).map((c: any) => c.body),
  ...race.traffic,
];

// ---------------------------------------------------------------- check: recorder on and off
if (CHECK !== null) {
  const steps = Math.round(Number(CHECK) / SIM_DT);
  const trace = (recording: boolean) => {
    apRecord.hook = recording ? makeHook(() => 0, new Map()) : null;
    const race = newRace();
    const hashes: string[] = [];
    let go = 0;
    for (let tick = 0; go < steps; tick++) {
      const ready = race.outcome.status === 'READY' || race.countdown.remainingSeconds > 0;
      race.advance(ready ? idle : null);
      if (!ready) go++;
      const h = createHash('sha256');
      for (const b of bodiesOf(race)) h.update(b.id + JSON.stringify(b.vehicle) + JSON.stringify(b.step.input));
      hashes.push(h.digest('hex'));
    }
    apRecord.hook = null;
    return hashes;
  };
  const off = trace(false),
    on = trace(true);
  const first = off.findIndex((h, i) => h !== on[i]);
  console.log(
    JSON.stringify({
      check: { steps: off.length, identical: first < 0 && off.length === on.length, firstDiff: first },
    }),
  );
  process.exit(0);
}

// ---------------------------------------------------------------- the jam and reason recorder
type Kind = { kind: string; type: string };
function makeHook(now: () => number, kinds: Map<any, Kind>) {
  const kindOf = (sighting: any): Kind | null =>
    sighting === null || sighting === undefined
      ? null
      : sighting.standing
        ? { kind: 'standing', type: 'object' }
        : (kinds.get(sighting) ?? { kind: '?', type: '?' });
  const rel = (a: any, b: any) => ({ ds: +(a.s - b.s).toFixed(2), dl: +(a.l - b.l).toFixed(2) });
  const drivers = new Map<string, any>();
  let cur: any = null;
  return {
    drivers,
    begin(body: any) {
      cur = { body, rules: [], planLeader: undefined, clearing: false };
    },
    planLeader(sighting: any) {
      if (cur && cur.planLeader === undefined) cur.planLeader = sighting;
    },
    linePlan(body: any, free: number, target: number, offset: any) {
      if (!cur || cur.body !== body) return;
      cur.free = free;
      cur.target = target;
      cur.passingBefore = offset.passing?.vehicle ?? null;
    },
    rule(kind: string, other: any, extra: any = {}) {
      if (cur) cur.rules.push({ kind, other, extra });
    },
    clearing(flag: boolean) {
      if (cur) cur.clearing = flag;
    },
    lineDone(body: any) {
      if (!cur || cur.body !== body) return;
      const t = now();
      const d = drivers.get(body.id) ?? {
        id: body.id,
        type: body.model.compiledVehicle.id,
        lastT: null as number | null,
        episode: null as any,
        episodes: [] as any[],
        reasons: [] as any[],
        startsOutsideJam: 0,
      };
      drivers.set(body.id, d);
      const dt = d.lastT === null ? PLANNED_DRIVER.replanSteps * SIM_DT : Math.min(t - d.lastT, 1);
      d.lastT = t;
      const jammed = cur.target < 0.9 * cur.free;
      const leader = cur.planLeader ?? null;
      const s = body.vehicle.course.s;
      const rules = cur.rules;
      const started = rules.find((r: any) => r.kind === 'E');
      if (jammed) {
        if (!d.episode)
          d.episode = { t0: t, s0: s, leader: kindOf(leader), leaders: new Set(), start: null as number | null };
        if (leader) d.episode.leaders.add(leader);
        if (started && d.episode.start === null) d.episode.start = t - d.episode.t0;
        // The reason of this jammed plan.
        const r: any = { dt, clearing: cur.clearing };
        const main = rules[0];
        if (!main) r.kind = 'none';
        else {
          r.kind = main.kind;
          if (main.kind === 'A1' || main.kind === 'A2')
            r.partners = rules.map((x: any) => kindOf(x.other)).map((k: any) => `${k.kind}:${k.type}`);
          else if (main.kind === 'B') {
            r.same = leader === main.other;
            if (!r.same && leader) Object.assign(r, { other: kindOf(leader), ...rel(leader, main.other) });
            if (!leader) r.noLeader = true;
          } else if (main.kind === 'C') {
            r.why = main.extra.why;
            r.same = leader === main.other;
            r.lineLeader = kindOf(main.other);
          } else if (main.kind === 'D' || main.kind === 'E') {
            r.side = main.extra.side;
            r.blocking = kindOf(main.other);
            r.sameAsPlan = leader === main.other;
            r.sides = main.extra.sides.map((x: any) => {
              const o: any = { side: x.side, why: x.why };
              if (x.why === 'slow' || x.why === 'ok') {
                o.short = +(x.need - x.speed).toFixed(3);
                o.leaderSame = x.leader === main.other;
                if (x.leader && x.leader !== main.other)
                  Object.assign(o, { leader: kindOf(x.leader), ...rel(x.leader, main.other) });
                if (!x.leader) o.noLeader = true;
              }
              return o;
            });
          }
        }
        d.reasons.push(r);
      } else {
        if (started) d.startsOutsideJam++;
        if (d.episode) closeEpisode(d, t, s);
      }
      cur = null;
    },
  };
}
function closeEpisode(d: any, t: number, s: number) {
  const e = d.episode;
  d.episodes.push({
    seconds: +(t - e.t0).toFixed(3),
    metres: +(s - e.s0).toFixed(1),
    leader: e.leader,
    leaders: e.leaders.size,
    start: e.start === null ? null : +e.start.toFixed(3),
  });
  d.episode = null;
}

// ---------------------------------------------------------------- the run
const kinds = new Map<any, Kind>();
let goSeconds = 0;
const hook = makeHook(() => goSeconds, kinds);
apRecord.hook = hook;
apRecord.brakeTrial = TRIAL;
const race = newRace();
const playerId = race.player.id;
const rivalIds = new Set(race.rivals.map((c: any) => c.id));
const kindOfBody = (b: any): Kind => ({
  kind: b.id === playerId ? 'player' : rivalIds.has(b.id) ? 'rival' : 'traffic',
  type: b.model.compiledVehicle.id,
});
// Brakes: per vehicle.
const brakes = new Map<string, any>();
let goSteps = 0;
let tick = 0;
const maxSteps = Math.round(SECONDS / SIM_DT);
const startS = new Map<string, number>();
for (; ; tick++) {
  const ready = race.outcome.status === 'READY' || race.countdown.remainingSeconds > 0;
  if (!ready && (goSteps >= maxSteps || race.outcome.status !== 'RUNNING')) break;
  kinds.clear();
  for (const b of bodiesOf(race)) kinds.set(b.sighting, kindOfBody(b));
  goSeconds = goSteps * SIM_DT;
  if (ready) {
    apRecord.hook = null;
    race.advance(idle);
    apRecord.hook = hook;
    continue;
  }
  race.advance(null);
  goSteps++;
  for (const b of bodiesOf(race)) {
    if (!startS.has(b.id)) startS.set(b.id, b.vehicle.course.s);
    const k = kindOfBody(b);
    const raw = b.step.input.brake;
    const brake = typeof raw === 'boolean' ? (raw ? 1 : 0) : raw;
    const ws = b.driving?.workspace;
    const lowered = ws ? ws.plan.target < ws.plan.free : false;
    // Whether the cell the held plan starts in corners slower than the driver's speed cap.
    const curve = ws && ws.count > 0 ? ws.cornering.squared[ws.segmentCells[1]] < b.driving.driver.speedCap ** 2 : false;
    const r = brakes.get(b.id) ?? {
      id: b.id,
      ...k,
      steps: 0,
      on: 0,
      onsets: 0,
      prev: 0,
      lastOnsetS: null as number | null,
      gaps: [] as number[],
      byLowered: {
        no: { steps: 0, on: 0, onsets: 0, gaps: [] as number[], curveSteps: 0, curveOnsets: 0 },
        yes: { steps: 0, on: 0, onsets: 0, gaps: [] as number[], curveSteps: 0, curveOnsets: 0 },
      },
    };
    brakes.set(b.id, r);
    const c = r.byLowered[lowered ? 'yes' : 'no'];
    r.steps++;
    c.steps++;
    if (curve) c.curveSteps++;
    if (brake > 0) {
      r.on++;
      c.on++;
    }
    if (brake > 0 && r.prev === 0) {
      r.onsets++;
      c.onsets++;
      if (curve) c.curveOnsets++;
      const s = b.vehicle.course.s;
      if (r.lastOnsetS !== null) {
        r.gaps.push(s - r.lastOnsetS);
        c.gaps.push(s - r.lastOnsetS);
      }
      r.lastOnsetS = s;
    }
    r.prev = brake > 0 ? 1 : 0;
  }
}
const ran = goSteps * SIM_DT;
const allBodies = new Map(bodiesOf(race).map((b) => [b.id, b]));
for (const d of hook.drivers.values())
  if (d.episode) closeEpisode(d, ran, allBodies.get(d.id)?.vehicle.course.s ?? d.episode.s0);
const competitors = [race.player, ...race.rivals].map((c: any) => ({
  id: c.id,
  kind: c.id === playerId ? 'player' : 'rival',
  type: c.body.model.compiledVehicle.id,
  present: c.present,
  finishSeconds: c.finishSeconds,
  metres: startS.has(c.id) ? +(c.body.vehicle.course.s - startS.get(c.id)!).toFixed(1) : null,
}));
const out = {
  series: seriesId,
  class: classId,
  course: course.id,
  vehicle: vehicleId,
  seed: SEED,
  trial: TRIAL,
  seconds: +ran.toFixed(3),
  status: race.outcome.status,
  playerFinish: race.player.finishSeconds,
  competitors,
  drivers: [...hook.drivers.values()].map((d) => ({ ...d, episode: undefined, lastT: undefined })),
  brakes: [...brakes.values()].map((r) => ({ ...r, prev: undefined, lastOnsetS: undefined })),
};
const json = JSON.stringify(out);
if (OUT) writeFileSync(OUT, json);
console.log(JSON.stringify({ seconds: out.seconds, status: out.status, playerFinish: out.playerFinish }));
