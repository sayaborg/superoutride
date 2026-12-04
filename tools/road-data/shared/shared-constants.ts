/**
 * The arbitrary constants the originals' conversions share, each with its reason
 * ([Original road data](../../../docs/original-road-data.md#shared-constants)).
 */

/** A lane where an original's four-wheelers run in lanes, metres (K, 2026-10-26 and 2026-11-05). */
export const LANE_METRES = 3.6;
/**
 * A circuit's road, metres: the width a four-wheeler's original with no lane lines usually draws its road, four lanes
 * (K, 2026-12-03).
 */
export const CIRCUIT_ROAD_METRES = 4 * LANE_METRES;
/**
 * K's grade limit (K, 2026-12-02): no road of an original is steeper, a jump's ramp and a dip aside; the real world's
 * steepest streets' grade.
 */
export const GRADE_LIMIT = 0.3;
/** The least radii a road bends up and down at, metres: a crest's and a dip's. */
const roadRadii = (crest: number, dip: number) => Object.freeze({ crest, dip });
/**
 * Each original's least vertical radii, metres, or none (K, 2026-12-02), both the screen's solve's bounds and the
 * vertical curves' rule's:
 * - a crest's 500 m, on which a car at about 250 km/h is just weightless, and a dip's 50 m, the least round number above
 *   the seams the readings leave (TOP SPEED's records' ends, about 2 m; CHASE H.Q.'s joins, 8 to 30 m; OUTRUN's sharpest
 *   dip, 26 m), so that the seams alone are curved and a dip's bottoming and its bounce stay;
 * - none on ENDURO RACER's road, its bumps its own, nor yet on CISCO HEAT's (Stage CR).
 */
export const VERTICAL_RADII = Object.freeze({
  outrun: roadRadii(500, 50),
  'turbo-outrun': roadRadii(500, 50),
  'super-hang-on': roadRadii(500, 50),
  'continental-circus': roadRadii(500, 50),
  'top-speed': roadRadii(500, 50),
  'chase-hq': roadRadii(500, 50),
  'pole-position-ii': roadRadii(500, 50),
  'final-lap-2': roadRadii(500, 50),
  'cisco-heat': null,
  'enduro-racer': null,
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
/**
 * Half a row: ENDURO RACER's, FINAL LAP 2's and CISCO HEAT's pieces are the flattest road allowed whose look lies within
 * this many rows of the best (L*, `LOOK_PLACES`); OUTRUN's and TURBO OUTRUN's within their row step (`rowWords`).
 */
export const PVI_ROWS = 0.5;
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
