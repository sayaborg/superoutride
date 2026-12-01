/** The standing start's hold: every vehicle is held this long in READY while signal lamps count down to GO. */
export const READY_SECONDS = 3;

/** At most sixteen competitors take part in a run, the player included. */
const COMPETITORS = 16;

/** Product run rules, shared by series, runtime admission and controls; rivals are the competitors but one. */
export const RUN_RULE_LIMITS = Object.freeze({
  competitors: COMPETITORS,
  rivals: COMPETITORS - 1,
  laps: 99,
  timeMargin: 10,
  /** Traffic vehicles present at once, of every traffic group together: for now, what dense lanes hold (Stage GR). */
  traffic: 32,
  /** Traffic density ceiling in vehicles per kilometre: one position every 25 m. */
  trafficDensity: 40,
  /** A traffic vehicle's weight: how many shares of the draw it takes, an integer. */
  trafficWeight: 100,
});

/**
 * The paths traffic drives (K, 2026-11-30): `lane`, the ordinary traffic keeping its lanes; `line`, the racing line, as
 * rivals do, never passing (the cars and riders the player laps).
 */
export const TRAFFIC_PATHS = Object.freeze(['lane', 'line'] as const);

/**
 * One group of a run's traffic: positions along the Route at `density` vehicles per kilometre, each a vehicle drawn
 * from `vehicles` (vehicle IDs) in proportion to its integer weight in `weights` (one each, in the same order), driving
 * its `path` at the group's one traffic speed `speedKilometersPerHour`. A run's traffic is one or two groups, at most
 * one of each path (`TRAFFIC_PATHS`).
 */
export interface TrafficSettings {
  readonly density: number;
  /** `lane`: each drives a lane's centre; `line`: the racing line, as rivals do, never passing. */
  readonly path: (typeof TRAFFIC_PATHS)[number];
  readonly vehicles: readonly string[];
  readonly weights: readonly number[];
  readonly speedKilometersPerHour: number;
}
