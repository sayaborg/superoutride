/**
 * The arbitrary constants the originals' conversions share, each with its reason
 * ([Original road data](../../../docs/original-road-data.md#shared-constants)).
 */

/**
 * A lane, metres, every original's scale across (K, 2026-12-08): a public road's lane nearest its middle, between its
 * lines' middles, and a racing road's track a number of them (`TRACK_LANES`).
 */
export const LANE_METRES = 3.6;
/**
 * A racing road's track, kerb to kerb, in lanes (K, 2026-12-08): a little over a tenth wider than its original's own
 * car, taken as a real car's or machine's width, would make it.
 */
export const TRACK_LANES = Object.freeze({
  'pole-position-ii': 4,
  'continental-circus': 3.5,
  'final-lap-2': 4.5,
  'super-hang-on': 3,
  'enduro-racer': 2.5,
});
/**
 * A circuit's road, metres (K, 2026-12-03): the scale across POLE POSITION II, CONTINENTAL CIRCUS and FINAL LAP 2 keep
 * until each takes its track (`TRACK_LANES`); it goes with the last of them (Stage RW).
 */
export const CIRCUIT_ROAD_METRES = 4 * LANE_METRES;
/**
 * K's grade limit (K, 2026-12-02): no road of an original is steeper, a jump's ramp and a dip aside; the real world's
 * steepest streets' grade. Every original's but CISCO HEAT's, the vertical curves' rule's held grade (K, 2026-12-06).
 */
export const GRADE_LIMIT = 0.3;
/** CISCO HEAT's grade limit (K, 2026-12-06): its tables' steep streets' in its place, `GRADE_LIMIT` twice. */
export const CISCO_HEAT_GRADE_LIMIT = 0.6;
/**
 * The least radius a road bends over a crest at, metres, a group of originals' (K, 2026-12-07): the radius r on which a
 * car at speed v is just weightless, v² = g·r, at the speed its kind of road is driven at: a circuit's 600 m (276 km/h),
 * a public road's 500 m (252 km/h), a steep or off-road course's 100 m (113 km/h).
 */
const CREST_RADII = Object.freeze({ circuit: 600, road: 500, steep: 100 });
/** A dip's least radius is a crest's over this (K, 2026-12-07). */
const DIP_SHARE = 10;
/** The least radii a road bends up and down at, metres: a crest's and a dip's, a crest's over `DIP_SHARE`. */
const radiiOf = (crest: number) => Object.freeze({ crest, dip: crest / DIP_SHARE });
/**
 * Each original's least vertical radii, metres, both the screen's solve's bounds and the vertical curves' rule's: its
 * group's (`CREST_RADII`), CISCO HEAT's a steep course's (K, 2026-12-07).
 */
export const VERTICAL_RADII = Object.freeze({
  outrun: radiiOf(CREST_RADII.road),
  'turbo-outrun': radiiOf(CREST_RADII.road),
  'super-hang-on': radiiOf(CREST_RADII.road),
  'top-speed': radiiOf(CREST_RADII.road),
  'chase-hq': radiiOf(CREST_RADII.road),
  'continental-circus': radiiOf(CREST_RADII.circuit),
  'pole-position-ii': radiiOf(CREST_RADII.circuit),
  'final-lap-2': radiiOf(CREST_RADII.circuit),
  'enduro-racer': radiiOf(CREST_RADII.steep),
  'cisco-heat': radiiOf(CREST_RADII.steep),
});
/** A road's cells at least this far apart along it are other passages (an object on one is on another passage), metres. */
export const PASSAGES_APART = 200;
/** A cut keeps this far from a gate, metres. */
export const GATE_ROOM = 2;
/** Where a road comes near itself is sampled this often along it, metres: well within a lane's least radius. */
export const PASSAGE_STEP = 1;
/**
 * The ground between two roads is their asphalt where it is no wider than this, metres, and the ground's beyond: the
 * material changes metres away from where the lanes' rule does.
 */
export const OPEN = 0.5;
/**
 * Each kind's general grid (K, 2026-10-25): cars one a row, alternately at the two lanes' centres from the left, 12 m
 * apart; bikes four a row, two in each lane a quarter of its width either side of its centre, the rows 3 m apart.
 */
export const GRID_FORMS = Object.freeze({ car: { row: 1, spacing: 12 }, bike: { row: 4, spacing: 3 } });
/** A course's compass bearing at its entry, degrees: an original's ROMs hold no compass direction, so its plan's own. */
export const BEARING = 0;

/**
 * How far a table's run holds its values from its line, in the table's own units (K, 2026-12-02: one rule for every
 * table fitted, a unit and a half): where the vector tables' runs stop growing fewer (SUPER HANG-ON's AFRICA has 167
 * runs at one unit, 142 at 1.5 and 141 at 2; ENDURO RACER 148, 132 and 128).
 */
export const RUN_UNITS = 1.5;
/** A vector table's unit, radians or a grade: the originals' road paths hold their vectors 4096 long. */
export const VECTOR_UNIT = 1 / 4096;
/** A vector table's resolution, radians: its run's reach, `RUN_UNITS` of `VECTOR_UNIT`. */
export const VECTOR_RESOLUTION = RUN_UNITS * VECTOR_UNIT;
/** A cell: the whole number of the original's positions nearest this many metres (OUTRUN's 5, ENDURO RACER's 8). */
export const CELL_METRES = 10;
/** The read road's distance steps: this many of the original's rows apart on the reading camera's level road. */
export const DISTANCE_STEP_ROWS = 0.2;
/** A hill frame: one where the original's road lies more than this many rows from its level road. */
export const HILL_ROWS = 1;
/**
 * The originals' rows are whole steps of 1/8192 row ([Original road data](../../../docs/original-road-data.md#profile-from-the-originals-screen),
 * Measure, Row steps), and the measure reads them on those steps: what lies below a step moves none of its choices. A
 * row more than a thousandth of a step from one is not an original's: the reading stops.
 */
export const ROW_STEPS = 8192;
export const ROW_STEP_SLACK = 1e-3;
/** The places L* and the looks written are rounded to: thousandths of a row. */
export const LOOK_PLACES = 3;
/**
 * Two roads are one where their grades lie within `SAME_GRADE` and their heights along the stretch within `SAME_HEIGHT`
 * metres of each other (K, 2026-12-03): a tenth of a percent, five centimetres.
 */
export const SAME_GRADE = 1e-3;
export const SAME_HEIGHT = 0.05;
/**
 * Two written micrometres, metres: two stations reckoned apart and each written to the micrometre lie within this when
 * they are one (a station at a joint, a repeated sprite's station), and two curves that meet are written this much
 * shorter, so that they stay apart.
 */
export const WRITTEN_SLACK = 2e-6;
/** An offset within this of a Section's end, metres, is written at its end. */
export const END_SNAP = 1e-5;
