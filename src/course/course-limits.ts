import { RUN_RULE_LIMITS } from './run-rules.js';

const graphSections = 128;

/** Admission ceilings, not device budgets. Derivation: content-and-gameplay.md, Numeric and resource domains. */
export const COURSE_DOCUMENT_LIMITS = Object.freeze({
  jsonBytes: 64 * 1024 * 1024,
  idCodeUnits: 128,
  sections: graphSections,
  links: 3 * graphSections,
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
  walls: 1024,
  ceilings: 64,
  crossings: 64,
  repeatCount: 65536,
  repeatDepth: 8,
  textCodeUnits: 64,
  stripExpansion: 131072,
  activeStrips: 64,
  stripSlabs: 1048576,
  boundaryVertices: 65536,
  gates: 2048,
  startGridSlots: 2 * RUN_RULE_LIMITS.competitors,
  /** The courses a road coming in at a joining carries. */
  joiningCourses: RUN_RULE_LIMITS.competitors,
  lengthMeters: 42000,
  lateralMeters: 1000,
  wallHeightMeters: 1000,
  heightMeters: 10000,
  objectNearMeters: 1000,
  objectSpeedMps: 400,
  bodyParts: 16,
  imageEncodedBytes: 16 * 1024 * 1024,
  imageTotalEncodedBytes: 128 * 1024 * 1024,
  imageMasterTexels: 2 * 1024 * 1024,
  imageTotalTexels: 32 * 1024 * 1024,
});

/** The course texts' admission ceilings. Derivation: content-and-gameplay.md, Numeric and resource domains. */
export const COURSE_TEXT_LIMITS = Object.freeze({
  nameCodeUnits: 40,
  descriptionCodeUnits: 190,
  entries: 256,
});
