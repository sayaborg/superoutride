/**
 * Stage AP-2 measurement (never main): one series class from GO for 300 s or the player's GOAL, seed 7, no clock, the
 * class's own player vehicle driven by its run driver. `--record` sets the read-only hooks (jams and how the avoiding
 * rule decided each jammed plan); without it no hook is set and each update is timed. Either way, after each update
 * (outside the timing) it reads every vehicle's state: its hash, the racing line drivers' target changes, traffic off
 * its lane's centre and the competitors' progress.
 * Usage: node --import tsx tools/race/ap2-measure.ts SERIES CLASS --out FILE [--record] [--seconds N] [--seed N]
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
import { CONDUCT } from '../../src/race/lane-following.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
const args = process.argv.slice(2);
const [seriesId, classId] = args;
const opt = (name: string, fallback: string | null) => {
  const i = args.indexOf(name);
  return i < 0 ? fallback : args[i + 1]!;
};
const SECONDS = Number(opt('--seconds', '300'));
const SEED = Number(opt('--seed', '7'));
const RECORD = args.includes('--record');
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
const cls = series.seriesClass(seriesId!, classId!)!;
const course = await loadDeliveredCourse(content, cls.course!, materials);
const vehicleId = cls.vehicles![0]!;
const runClass = Object.freeze({ ...classOnCourse(cls, course, vehicleId, definitions.vehicles), timeMargin: null });
const prepared = await prepareRun(content, catalog, course, runClass, { mode: 'RACE', vehicleId, color: null });
const scene = createCourseScene(course.entry, course.gates, definitions.vehicles);
const race: any = createCourseRace({ setup: prepared.resolve(SEED), runtime: scene.runtime });
race.start();
const idle = { steering: 0, throttle: false, brake: false };
const playerId = race.player.id;
const rivalIds = new Set(race.rivals.map((c: any) => c.id));
const bodiesOf = (): any[] => [
  race.player.body,
  ...race.rivals.filter((c: any) => c.present).map((c: any) => c.body),
  ...race.traffic,
];
type Kind = { kind: string; type: string };
const kinds = new Map<any, Kind>();
const kindOfBody = (b: any): Kind => ({
  kind: b.id === playerId ? 'player' : rivalIds.has(b.id) ? 'rival' : 'traffic',
  type: b.model.compiledVehicle.id,
});
const kindOf = (s: any): Kind | null =>
  s == null ? null : s.standing ? { kind: 'standing', type: 'object' } : (kinds.get(s) ?? { kind: '?', type: '?' });

// ---------------------------------------------------------------- the hooks (with --record)
let now = 0;
const drivers = new Map<string, any>();
let cur: any = null;
const hook = {
  begin(body: any) {
    cur = { body, avoid: null };
  },
  linePlan(body: any, free: number, target: number) {
    if (cur?.body === body) Object.assign(cur, { free, target });
  },
  avoid(a: any) {
    if (cur) cur.avoid = a;
  },
  lineDone(body: any) {
    if (cur?.body !== body) return;
    const d = drivers.get(body.id) ?? {
      id: body.id,
      ...kindOfBody(body),
      plans: 0,
      listed: 0,
      weighed: [] as number[],
      range: 0,
      taken: 0,
      lastT: null as number | null,
      reasons: [] as any[],
    };
    drivers.set(body.id, d);
    const dt = d.lastT === null ? 3 * SIM_DT : Math.min(now - d.lastT, 1);
    d.lastT = now;
    d.plans++;
    const a = cur.avoid;
    if (a?.listed) {
      d.listed++;
      d.weighed.push(a.weighed.length);
      d.range += a.unavailable.range;
      d.taken += a.unavailable.taken;
    }
    if (a && cur.target < 0.9 * cur.free) {
      const r: any = { dt };
      if (a.prior) r.kind = 'prior';
      else if (a.chosen.speed >= a.free - CONDUCT.passingMargin) r.kind = 'moving';
      else {
        r.kind = 'blocked';
        const blocker = a.chosen.blocker;
        r.blocker = kindOf(blocker);
        if (blocker?.standing) {
          const { self, options } = a;
          const margin = self.width / 2 + CONDUCT.edgeClearance;
          const e = options.edges(self.s),
            o = options.edges(blocker.s);
          r.driverWithinMargin = self.l >= e.left + margin && self.l <= e.right - margin;
          r.objectOnRoad = blocker.l >= o.left && blocker.l <= o.right;
        }
      }
      d.reasons.push(r);
    }
    cur = null;
  },
};
apRecord.hook = RECORD ? hook : null;
// Without the hooks, the race counts the avoiding rule's time and the plans (inside each update's time).
apRecord.timing = !RECORD;
const avoidMs: number[] = [],
  plans: number[] = [];

// ---------------------------------------------------------------- the run
const maxSteps = Math.round(SECONDS / SIM_DT);
const times: number[] = [];
const hashes: string[] = [];
const startS = new Map<string, number>();
const targets = new Map<
  string,
  { to: number; changes: { t: number; from: number }[]; returns: number; minutes: number }
>();
const offLane = new Map<string, number>();
const farthest = new Map<string, any>();
let goSteps = 0;
for (;;) {
  const ready = race.outcome.status === 'READY' || race.countdown.remainingSeconds > 0;
  if (!ready && (goSteps >= maxSteps || race.outcome.status !== 'RUNNING')) break;
  if (ready) {
    const hookNow = apRecord.hook;
    apRecord.hook = null;
    race.advance(idle);
    apRecord.hook = hookNow;
    continue;
  }
  now = goSteps * SIM_DT;
  if (RECORD) {
    kinds.clear();
    for (const b of bodiesOf()) kinds.set(b.sighting, kindOfBody(b));
  }
  const t0 = process.hrtime.bigint();
  race.advance(null);
  const t1 = process.hrtime.bigint();
  times.push(Number(t1 - t0) / 1e6);
  if (apRecord.timing) {
    avoidMs.push(apRecord.avoidMs);
    plans.push(apRecord.plans);
    apRecord.avoidMs = 0;
    apRecord.plans = 0;
  }
  goSteps++;
  // After the update, outside the timing.
  const bodies = bodiesOf();
  const h = createHash('sha256');
  for (const b of bodies) {
    h.update(b.id + JSON.stringify(b.vehicle) + JSON.stringify(b.step.input));
    if (!startS.has(b.id)) startS.set(b.id, b.vehicle.course.s);
    const offset = b.driving?.offset;
    if (offset) {
      const r = targets.get(b.id) ?? {
        to: offset.to,
        changes: [] as { t: number; from: number }[],
        returns: 0,
        minutes: 0,
      };
      targets.set(b.id, r);
      r.minutes += SIM_DT / 60;
      if (offset.to !== r.to) {
        const last = r.changes.at(-1);
        if (last && offset.to === last.from && now - last.t <= 2) r.returns++;
        r.changes.push({ t: now, from: r.to });
        r.to = offset.to;
      }
    } else if (b.driving && kindOfBody(b).kind === 'traffic') {
      const away = Math.abs(b.vehicle.course.l - b.driving.target(b.vehicle.course.s));
      if (away > (offLane.get(b.id) ?? 0)) {
        offLane.set(b.id, away);
        // Where and when, and the vehicles within 30 m along the road then.
        const { s, l } = b.vehicle.course;
        const edges = race.laneField.roadEdges(s);
        farthest.set(b.id, {
          t: +now.toFixed(3),
          type: b.model.compiledVehicle.id,
          s: +s.toFixed(1),
          l: +l.toFixed(2),
          lane: +b.driving.target(s).toFixed(2),
          edges: { left: +edges.left.toFixed(2), right: +edges.right.toFixed(2) },
          onRoad: l >= edges.left && l <= edges.right,
          near: bodies
            .filter((o) => o !== b && Math.abs(o.vehicle.course.s - s) < 30)
            .map((o) => ({
              ...kindOfBody(o),
              id: o.id,
              ds: +(o.vehicle.course.s - s).toFixed(1),
              dl: +(o.vehicle.course.l - l).toFixed(2),
              speed: +o.vehicle.speed.toFixed(1),
            })),
        });
      }
    }
  }
  hashes.push(h.digest('hex'));
}
const sorted = [...times].sort((a, b) => a - b);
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
  record: RECORD,
  seconds: +(goSteps * SIM_DT).toFixed(3),
  status: race.outcome.status,
  competitors,
  update: {
    meanMs: times.reduce((a, b) => a + b, 0) / times.length,
    p99Ms: sorted[Math.floor(0.99 * (sorted.length - 1))],
    maxMs: sorted.at(-1),
  },
  targets: [...targets].map(([id, r]) => ({ id, changes: r.changes.length, returns: r.returns, minutes: r.minutes })),
  offLane: [...offLane].map(([id, away]) => ({ id, away, at: farthest.get(id) })),
  avoid: avoidMs.length
    ? {
        meanMs: avoidMs.reduce((a, b) => a + b, 0) / avoidMs.length,
        p99Ms: [...avoidMs].sort((a, b) => a - b)[Math.floor(0.99 * (avoidMs.length - 1))],
        maxMs: Math.max(...avoidMs),
        plansMean: plans.reduce((a, b) => a + b, 0) / plans.length,
        plansMax: Math.max(...plans),
      }
    : null,
  drivers: [...drivers.values()].map((d) => ({ ...d, lastT: undefined })),
  hashes,
};
if (OUT) writeFileSync(OUT, JSON.stringify(out));
console.log(
  JSON.stringify({ seconds: out.seconds, status: out.status, record: RECORD, update: out.update, avoid: out.avoid }),
);
