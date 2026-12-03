import { screenMeasure } from './shared/screen-measure.js';
import { firstSolve, piece } from './cr2d-lib.js';
const { base: f } = await piece(process.argv[2]!);
const m = screenMeasure(f.frames, f.camera, f.cell);
const t = performance.now();
const r = firstSolve(f, m, new Float64Array(m.edges + 1), { fall: 1 / 500, rise: 1 / 50 });
console.log(JSON.stringify(r.detail));
console.log(r.look, r.violation, r.outer, (performance.now() - t) / 1000);
