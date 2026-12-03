"""Make model-lap-x.mts: the repository's model-lap.ts with the solver's starting point open to change and every
turn scale it tries recorded. python3 make-model-lap-x.py <repository root>"""
import sys, re
R = sys.argv[1].rstrip('/')
s = open(f'{R}/tools/road-data/shared/model-lap.ts').read()
s = s.replace("from '../../authoring/", f"from '{R}/tools/authoring/").replace("from './", f"from '{R}/tools/road-data/shared/")
def sub(old, new):
    global s
    assert old in s, old
    s = s.replace(old, new)
sub('\nclass ModelLap', '\nexport class ModelLap')
sub('  solveAt(scale: number): LapAnswer {', '  jitter: Float64Array | undefined;\n  solveAt(scale: number): LapAnswer {')
sub('    let p: Float64Array = new Float64Array(runs + 1);',
    '    let p: Float64Array = new Float64Array(runs + 1);\n    if (this.jitter) for (let k = 0; k < runs; k++) p[k] = this.jitter[k]!;')
sub('\nfunction measureLap', '\nexport function measureLap')
sub('export function solveLap(inputs: LapInputs): { answer: LapAnswer; measure: LapMeasure } | undefined {\n  const lap = new ModelLap(inputs);',
    'export const TRACE: unknown[] = [];\nexport function solveLap(inputs: LapInputs, jitter?: Float64Array): { answer: LapAnswer; measure: LapMeasure } | undefined {\n  const lap = new ModelLap(inputs);\n  lap.jitter = jitter;')
sub('    const measure = measureLap(lap, answer);\n    if (Number.isFinite(measure.sum)',
    '    const measure = measureLap(lap, answer);\n    TRACE.push({ scale, sum: measure.sum, d: measure.terms.distance, c: measure.terms.change, meets: measure.meets, apart: measure.leastApart, x: measure.crossings, mx: measure.modelCrossings, start: answer.start });\n    if (Number.isFinite(measure.sum)')
open('model-lap-x.mts', 'w').write(s)
