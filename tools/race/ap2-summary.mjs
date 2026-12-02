// Stage AP-2: summarize ap2-measure records against AP-1's ap1b records.
// Usage: node ap2-summary.mjs BASE_DIR AP2_DIR AP1B_DIR
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const [baseDir, ap2Dir, ap1bDir] = process.argv.slice(2);
const read = (f) => JSON.parse(f.endsWith('.gz') ? gunzipSync(readFileSync(f)).toString() : readFileSync(f, 'utf8'));
const median = (a) => {
  if (!a.length) return null;
  const b = [...a].sort((x, y) => x - y);
  return b.length % 2 ? b[b.length >> 1] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2;
};
const r = (x, d = 1) => (x === null || x === undefined || Number.isNaN(x) ? null : +x.toFixed(d));
const runs = [
  ['GHOST RIDERS section-1', '1', `${ap1bDir}/run1.json.gz`],
  ['RENDEZVOUS a', '2', `${ap1bDir}/run2.json`],
];
for (const [name, n, ap1bFile] of runs) {
  const base = read(`${baseDir}/base-${n}.json`),
    plain = read(`${ap2Dir}/plain-${n}.json`),
    rec = read(`${ap2Dir}/record-${n}.json`),
    ap1b = read(ap1bFile);
  console.log(`===== ${name}`);
  // Checks.
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const comp = (c) => c.map((x) => [x.id, x.finishSeconds, x.metres]);
  console.log('base = ap1b (distances, GOAL times):', same(comp(base.competitors), comp(ap1b.competitors)));
  if (!same(comp(base.competitors), comp(ap1b.competitors)))
    for (let i = 0; i < base.competitors.length; i++)
      console.log('  ', comp(base.competitors)[i], comp(ap1b.competitors)[i]);
  const first = plain.hashes.findIndex((h, i) => h !== rec.hashes[i]);
  console.log(
    `AP-2 record = plain, every update: ${first < 0 && plain.hashes.length === rec.hashes.length} (${plain.hashes.length} updates${first < 0 ? '' : `, first difference at ${first}`})`,
  );
  // Jams.
  const ap1bJam = (g) => {
    const ds = ap1b.drivers.filter((d) => (g === 'player') === (d.id === ap1b.competitors[0].id));
    return ds.reduce((a, d) => a + d.episodes.reduce((b, e) => b + e.seconds, 0), 0);
  };
  for (const g of ['rival', 'player']) {
    const ds = rec.drivers.filter((d) => d.kind === g);
    const reasons = ds.flatMap((d) => d.reasons);
    const sum = (f) => reasons.filter(f).reduce((a, x) => a + x.dt, 0);
    const present = g === 'player' ? rec.seconds : null;
    console.log(
      ` ${g}: jam ap1b ${r(ap1bJam(g))} s -> AP-2 ${r(sum(() => true))} s${present ? ` (${r((100 * sum(() => true)) / present)} %)` : ''}`,
      `| prior ${r(sum((x) => x.kind === 'prior'))} moving ${r(sum((x) => x.kind === 'moving'))} blocked ${r(sum((x) => x.kind === 'blocked'))}`,
    );
    const by = {};
    for (const x of reasons.filter((x) => x.kind === 'blocked')) {
      const k = `${x.blocker?.kind}:${x.blocker?.type}${x.blocker?.kind === 'standing' ? ` driver ${x.driverWithinMargin ? 'within' : 'outside'} margin, object ${x.objectOnRoad ? 'on road' : 'off road'}` : ''}`;
      by[k] = (by[k] ?? 0) + x.dt;
    }
    for (const [k, v] of Object.entries(by).sort((a, b) => b[1] - a[1])) console.log(`    blocked by ${k}: ${r(v)} s`);
    const plans = ds.reduce((a, d) => a + d.plans, 0),
      listed = ds.reduce((a, d) => a + d.listed, 0);
    const weighed = ds.flatMap((d) => d.weighed);
    console.log(
      `    candidates: listed in ${r((100 * listed) / plans, 2)} % of ${plans} plans; weighed median ${median(weighed)} max ${Math.max(0, ...weighed)}; sides closed: range ${ds.reduce((a, d) => a + d.range, 0)}, taken ${ds.reduce((a, d) => a + d.taken, 0)}`,
    );
  }
  // Target changes.
  const kindOfId = (run, id) => run.competitors.find((c) => c.id === id)?.kind ?? 'traffic';
  for (const g of ['rival', 'player']) {
    const line = (run) => {
      const t = run.targets.filter((x) => kindOfId(run, x.id) === g);
      const minutes = t.reduce((a, x) => a + x.minutes, 0);
      return `${r(t.reduce((a, x) => a + x.changes, 0) / minutes, 2)} changes, ${r(t.reduce((a, x) => a + x.returns, 0) / minutes, 2)} back within 2 s a minute`;
    };
    console.log(` targets ${g}: base ${line(base)} | AP-2 ${line(plain)}`);
  }
  const off = (run) => {
    const out = run.offLane.filter((x) => x.away > 1);
    return `${out.length} traffic vehicles > 1 m, farthest ${r(Math.max(0, ...run.offLane.map((x) => x.away)), 2)} m`;
  };
  console.log(` pushed traffic: base ${off(base)} | AP-2 ${off(plain)}`);
  const w = (u) => `mean ${r(u.meanMs, 3)} p99 ${r(u.p99Ms, 3)} max ${r(u.maxMs, 2)} ms`;
  console.log(` update: base ${w(base.update)} | AP-2 ${w(plain.update)} | ratio mean ${r(plain.update.meanMs / base.update.meanMs, 3)} p99 ${r(plain.update.p99Ms / base.update.p99Ms, 3)}`);
  const av = (a) => (a ? `avoid mean ${r(a.meanMs, 4)} p99 ${r(a.p99Ms, 3)} max ${r(a.maxMs, 2)} ms; plans/update mean ${r(a.plansMean, 2)} max ${a.plansMax}` : '-');
  console.log(` avoiding rule: base ${av(base.avoid)} | AP-2 ${av(plain.avoid)}`);
  for (const [label, run] of [['base', base], ['AP-2', plain]]) {
    const far = [...run.offLane].sort((a, b) => b.away - a.away)[0];
    if (far?.at) console.log(` farthest pushed (${label}): ${r(far.away, 2)} m`, JSON.stringify(far.at));
  }
  console.log(' progress (ap1b -> AP-2):');
  for (let i = 0; i < plain.competitors.length; i++) {
    const a = ap1b.competitors[i],
      b = plain.competitors[i];
    if (!a.present && !b.present && a.metres === null && b.metres === null) continue;
    const f = (c) => (c.finishSeconds !== null ? `GOAL ${r(c.finishSeconds, 2)} s` : `${c.metres} m`);
    console.log(`    ${b.kind} ${b.type}: ${f(a)} -> ${f(b)}`);
  }
}
