/** Every `Math` function the language lets an engine approximate: an engine may round each result its own way. */
const INEXACT = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh']
  .concat(['atanh', 'exp', 'expm1', 'log', 'log1p', 'log2', 'log10', 'pow', 'cbrt', 'hypot'])
  .map((name) => [name, Math[name]]);

/** The number next to `value` in magnitude, `by` 1 away from zero or -1 toward it; 0 and what is not finite as it is. */
export function neighbour(value, by) {
  if (value === 0 || !Number.isFinite(value)) return value;
  const bits = new BigInt64Array(1);
  const number = new Float64Array(bits.buffer);
  number[0] = value;
  bits[0] += BigInt(by);
  return number[0];
}

/** `run()` with every approximated `Math` result one ulp larger in magnitude, then with every one an ulp smaller. */
export async function withOtherRoundings(run) {
  const results = [];
  for (const by of [1, -1]) {
    for (const [name, exact] of INEXACT) Math[name] = (...args) => neighbour(exact(...args), by);
    try {
      results.push(await run());
    } finally {
      for (const [name, exact] of INEXACT) Math[name] = exact;
    }
  }
  return results;
}
