/**
 * Stage AP measurement only (never main): read-only hooks into the drivers' decisions. `hook` is null unless a
 * measurement tool sets it; every call site only passes values it already holds. `brakeTrial` turns on the stage's
 * one trial (the plan's speed now held to the current cell's cornering speed).
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export const apRecord: { hook: any; brakeTrial: boolean } = { hook: null, brakeTrial: false };
