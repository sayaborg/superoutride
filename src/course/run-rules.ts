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
  /** The longest count of a CHASE's READY, from the rival's passing to GO, in seconds: what a player waits. */
  chaseSeconds: 60,
  /**
   * Metres of Route either way of the player in which rivals and traffic drive as vehicles: the live window (Stage LW),
   * which holds all a view shows (`resolveLoadingCoverage`). Outside it rivals run as points and traffic is its flow.
   */
  liveWindow: 300,
  /** Traffic density ceiling in vehicles per kilometre: one position every 25 m. */
  trafficDensity: 40,
  /** A traffic vehicle's weight: how many shares of the draw it takes, an integer. */
  trafficWeight: 100,
});

/**
 * The body a grid makes room for, by vehicle form, metres along and across (K, 2026-12-02): the courses' grids are laid
 * for it, and a vehicle stands on a grid when it is no longer and no wider than its form's. A larger one, a truck, runs
 * in traffic and stands parked alone.
 */
export const GRID_BODIES = Object.freeze({
  car: Object.freeze({ length: 6, width: 2.15 }),
  bike: Object.freeze({ length: 2.4, width: 0.9 }),
});

/** A grid body: metres along and across. */
export type GridBody = (typeof GRID_BODIES)[keyof typeof GRID_BODIES];

/**
 * Whether two grid bodies `body`, standing `along` metres apart along the road and `across` metres across it, overlap:
 * nearer than the body's length along and its width across, both, by more than `tolerance`. Bodies that touch do not
 * overlap.
 */
export const gridBodiesOverlap = (body: GridBody, along: number, across: number, tolerance = 0) =>
  Math.abs(along) + tolerance < body.length && Math.abs(across) + tolerance < body.width;

/**
 * How far ahead of a vehicle's place, a grid's slot or a recovery's, its column is kept clear of fixed objects, metres
 * (2026-12-21): within it a driver's way from the place goes more than two lanes across (`WAY.slope`), around whatever
 * stands beyond.
 */
export const PLACE_CLEAR_AHEAD = 32;

/**
 * The paths traffic drives (K, 2026-11-30): `lane`, the ordinary traffic keeping its lanes; `line`, the racing line, as
 * rivals do (the cars and riders the player laps).
 */
export const TRAFFIC_PATHS = Object.freeze(['lane', 'line'] as const);

/**
 * One group of a run's traffic: positions along the Route at `density` vehicles per kilometre, each a vehicle drawn
 * from `vehicles` (vehicle IDs) in proportion to its integer weight in `weights` (one each, in the same order), driving
 * its `path` at the group's one traffic speed `speedKilometersPerHour`, or null for none: each vehicle at its own top
 * speed. A run's traffic is one or two groups, at most one of each path (`TRAFFIC_PATHS`).
 */
export interface TrafficSettings {
  readonly density: number;
  /** `lane`: each drives a lane's centre; `line`: the racing line, as rivals do. */
  readonly path: (typeof TRAFFIC_PATHS)[number];
  readonly vehicles: readonly string[];
  readonly weights: readonly number[];
  readonly speedKilometersPerHour: number | null;
}
