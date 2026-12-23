import { COURSE_PICTURE_AREA } from '../image/picture-area.js';
import { TEXT_FIELDS } from '../image/text-fields.js';
import { MAXIMUM_VEHICLE_REACH } from './course-coordinate-domain.js';
import { RUN_RULE_LIMITS } from './run-rules.js';

/** Admission ceilings, not device budgets. Derivation: content-and-gameplay.md, Numeric and resource domains. */
export const COURSE_DOCUMENT_LIMITS = Object.freeze({
  jsonBytes: 64 * 1024 * 1024,
  idCodeUnits: 128,
  sections: 128,
  images: 2048,
  planElements: 1024,
  profile: 1024,
  boundaries: 32,
  knots: 1024,
  environmentKnots: 256,
  weatherStretches: 64,
  weatherImages: 8,
  lanes: 64,
  spritePlacements: 16384,
  stripElements: 2048,
  farColors: 16,
  crossings: 64,
  repeatCount: 65536,
  repeatDepth: 8,
  textCodeUnits: 64,
  stripExpansion: 131072,
  activeStrips: 64,
  stripSpans: 2097152,
  boundaryVertices: 65536,
  /** So that every stage of a run is written in the HUD's digits. */
  gates: 10 ** TEXT_FIELDS.stageDigits - 1,
  /** The courses a road coming in at a joining carries. */
  joiningCourses: RUN_RULE_LIMITS.competitors,
  lengthMeters: 42000,
  lateralMeters: 1000,
  heightMeters: 10000,
  /** Held ahead of every vehicle that may set one off (`resolveLoadingCoverage`). */
  objectNearMeters: 512,
  /** A movable body's width, and so its depth along the road: held behind every vehicle that may meet one. */
  movableMeters: 32,
  /**
   * A circuit's shortest lap: the live window about a vehicle holds each place of the lap once, and two vehicles at its
   * two ends do not touch across the rest of the lap.
   */
  lapMeters: 2 * (RUN_RULE_LIMITS.liveWindow + MAXIMUM_VEHICLE_REACH),
  objectSpeedMps: 400,
  bodyParts: 16,
  imageEncodedBytes: 16 * 1024 * 1024,
  imageTotalEncodedBytes: 128 * 1024 * 1024,
  imageMasterTexels: COURSE_PICTURE_AREA.each,
});

/** The course texts' admission ceilings. Derivation: content-and-gameplay.md, Numeric and resource domains. */
export const COURSE_TEXT_LIMITS = Object.freeze({
  nameCodeUnits: 40,
  descriptionCodeUnits: 190,
  entries: 256,
});
