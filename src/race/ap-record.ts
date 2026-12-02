/**
 * Stage AP measurement only (never main): read-only hooks into the drivers' decisions. `hook` is null unless a
 * measurement tool sets it; every call site only passes values it already holds. With `timing`, the race counts the
 * milliseconds the avoiding rule takes (`avoidMs`) and the plans drivers make (`plans`); the tool reads and resets them.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export const apRecord: { hook: any; brakeTrial: boolean; timing: boolean; avoidMs: number; plans: number } = {
  hook: null,
  brakeTrial: false,
  timing: false,
  avoidMs: 0,
  plans: 0,
};
