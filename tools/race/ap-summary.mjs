// Stage AP: summarize ap-measure records. Usage: node tools/race/ap-summary.mjs ap/run1.json ...
import { readFileSync } from 'node:fs';

const median = (a) => {
  if (!a.length) return null;
  const b = [...a].sort((x, y) => x - y);
  const m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
const r = (x, d = 2) => (x === null || x === undefined ? null : +x.toFixed(d));
const tally = (items, key, weight = () => 1) => {
  const t = {};
  for (const it of items) {
    const k = key(it);
    t[k] ??= { n: 0, s: 0 };
    t[k].n++;
    t[k].s += weight(it);
  }
  for (const k in t) t[k].s = r(t[k].s, 1);
  return t;
};
const topBins = (gaps) => {
  const t = {};
  for (const g of gaps) t[Math.floor(g)] = (t[Math.floor(g)] ?? 0) + 1;
  return Object.entries(t)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([m, n]) => `${m}-${+m + 1}m:${n}`);
};
const bucket = (ds) =>
  ds < -5 ? 'behind<-5' : ds < 0 ? 'behind0-5' : ds < 5 ? 'ahead0-5' : ds < 15 ? 'ahead5-15' : 'ahead15+';
const lbucket = (dl) => {
  const a = Math.abs(dl);
  return a < 1 ? '|dl|<1' : a < 2 ? '|dl|1-2' : a < 3 ? '|dl|2-3' : '|dl|3+';
};

for (const file of process.argv.slice(2)) {
  const run = JSON.parse(readFileSync(file, 'utf8'));
  const out = { file, seconds: run.seconds, status: run.status, playerFinish: run.playerFinish, trial: run.trial };
  out.competitors = run.competitors.map(
    (c) => `${c.kind} ${c.type} ${c.finishSeconds ?? '-'}s ${c.metres}m${c.present ? '' : ' (absent)'}`,
  );
  // ---- overtaking, by group
  const groups = { rival: [], player: [] };
  const kindOf = (id) => run.competitors.find((c) => c.id === id)?.kind;
  for (const d of run.drivers) groups[kindOf(d.id) === 'player' ? 'player' : 'rival'].push(d);
  out.overtaking = {};
  for (const [g, ds] of Object.entries(groups)) {
    const eps = ds.flatMap((d) => d.episodes);
    const reasons = ds.flatMap((d) => d.reasons);
    // time driven: for the player, the run; for rivals, sum of each driver's plans time (approx by run seconds each present)
    const jam = eps.reduce((a, e) => a + e.seconds, 0);
    const driven = g === 'player' ? run.seconds : ds.length * run.seconds; // rivals present from GO in grid classes
    const starts = eps.filter((e) => e.start !== null).map((e) => e.start);
    const o = {
      drivers: ds.length,
      jamSeconds: r(jam, 1),
      jamShare: r((100 * jam) / driven, 1) + '% (of ' + r(driven, 0) + 's)',
      episodes: eps.length,
      medianSeconds: r(median(eps.map((e) => e.seconds))),
      longestSeconds: r(Math.max(0, ...eps.map((e) => e.seconds))),
      medianMetres: r(median(eps.map((e) => e.metres)), 1),
      byLeader: tally(
        eps,
        (e) => (e.leader ? `${e.leader.kind}:${e.leader.type}` : 'none'),
        (e) => e.seconds,
      ),
      startedEpisodes: starts.length,
      startMedian: r(median(starts)),
      startLongest: r(starts.length ? Math.max(...starts) : null),
      startsOutsideJam: ds.reduce((a, d) => a + d.startsOutsideJam, 0),
      reasons: tally(
        reasons,
        (x) => x.kind + (x.clearing ? '+clearing' : ''),
        (x) => x.dt,
      ),
    };
    o.A_partners = tally(
      reasons.filter((x) => x.kind.startsWith('A')),
      (x) => x.kind + ' ' + [...new Set(x.partners)].join('|'),
      (x) => x.dt,
    );
    const B = reasons.filter((x) => x.kind === 'B');
    o.B = tally(
      B,
      (x) =>
        x.same
          ? 'same'
          : x.noLeader
            ? 'noPlanLeader'
            : `other ${x.other.kind}:${x.other.type} ${bucket(x.ds)} ${lbucket(x.dl)}`,
      (x) => x.dt,
    );
    const C = reasons.filter((x) => x.kind === 'C');
    o.C = tally(
      C,
      (x) => `${x.why} planLeader${x.same ? '=' : '≠'}lineLeader`,
      (x) => x.dt,
    );
    const D = reasons.filter((x) => x.kind === 'D');
    o.D_combo = tally(
      D,
      (x) => x.sides.map((s) => `${s.side < 0 ? 'L' : 'R'}:${s.why}`).join(' ') + ` blk=${x.blocking.kind}`,
      (x) => x.dt,
    );
    const slow = D.flatMap((x) => x.sides.filter((s) => s.why === 'slow').map((s) => ({ ...s, dt: x.dt })));
    o.D_slow_leader = tally(
      slow,
      (s) =>
        s.leaderSame
          ? 'blocking itself'
          : s.noLeader
            ? 'no leader'
            : `other ${s.leader.kind}:${s.leader.type} ${bucket(s.ds)} ${lbucket(s.dl)}`,
      (s) => s.dt,
    );
    o.D_slow_short = {
      median: r(median(slow.map((s) => s.short)), 3),
      max: r(Math.max(0, ...slow.map((s) => s.short)), 2),
    };
    o.D_slow_short_blockingItself = r(median(slow.filter((s) => s.leaderSame).map((s) => s.short)), 3);
    o.D_slow_short_other = r(median(slow.filter((s) => !s.leaderSame).map((s) => s.short)), 3);
    out.overtaking[g] = o;
  }
  // ---- brakes, by kind and type
  const bk = {};
  for (const b of run.brakes) {
    for (const [label, part] of [
      [`${b.kind} ${b.type}`, b],
      ...(b.kind === 'traffic'
        ? [
            [`traffic(no leader-lowering) ${b.type}`, b.byLowered.no],
            [`traffic(leader-lowering) ${b.type}`, b.byLowered.yes],
          ]
        : []),
    ]) {
      bk[label] ??= { vehicles: 0, steps: 0, on: 0, onsets: 0, gaps: [], curveSteps: 0, curveOnsets: 0 };
      const t = bk[label];
      if (part === b) t.vehicles++;
      t.steps += part.steps;
      t.on += part.on;
      t.onsets += part.onsets;
      t.curveSteps += part.curveSteps ?? 0;
      t.curveOnsets += part.curveOnsets ?? 0;
      t.gaps.push(...part.gaps);
    }
  }
  const dt = run.seconds / Math.max(1, run.brakes.find((b) => b.kind === 'player')?.steps ?? 1);
  out.brakes = Object.fromEntries(
    Object.entries(bk)
      .sort()
      .map(([k, t]) => [
        k,
        {
          veh: t.vehicles,
          sec: r(t.steps * dt, 0),
          onsetsPerSec: r(t.onsets / (t.steps * dt || 1), 2),
          brakeShare: r((100 * t.on) / (t.steps || 1), 1) + '%',
          gapMedian: r(median(t.gaps), 1),
          gapTop: topBins(t.gaps).join(' '),
          curve: `${t.curveOnsets}/${t.onsets} onsets in ${r((t.curveSteps * dt) || 0, 0)}s of curves below the cap`,
        },
      ]),
  );
  console.log(JSON.stringify(out, null, 1));
}
