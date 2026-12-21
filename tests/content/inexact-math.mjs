/** Every `Math` function the language lets an engine approximate: an engine may round each result its own way. */
const INEXACT = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh']
  .concat(['atanh', 'exp', 'expm1', 'log', 'log1p', 'log2', 'log10', 'pow', 'cbrt', 'hypot'])
  .map((name) => [name, Math[name]]);

/** `run()` with every approximated `Math` result one ulp off, as another engine may round it. */
export async function withOtherRounding(run) {
  for (const [name, exact] of INEXACT)
    Math[name] = (...args) => {
      const value = exact(...args);
      return value === 0 || !Number.isFinite(value) ? value : value * (1 + Number.EPSILON);
    };
  try {
    return await run();
  } finally {
    for (const [name, exact] of INEXACT) Math[name] = exact;
  }
}
