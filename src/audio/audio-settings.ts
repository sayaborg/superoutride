import type { ImpactRecording } from './recordings.js';

/**
 * The game-wide sound settings: each record's fields, here, and their defaults. The records' ranges and checks are their
 * owners' (`resolve…Settings` beside the sound each one sets); the audio document and the DEV panels admit them there.
 */
export interface AudioSettings {
  readonly unified: UnifiedSettings;
  readonly rolling: RollingSettings;
  readonly mix: MixSettings;
  readonly control: ControlSettings;
  readonly rival: RivalSettings;
  readonly impact: ImpactSettings;
}

/** The UNIFIED tire kernel's listening settings (`UNIFIED_SETTING_RANGES`): its fields are its defaults'. */
export type UnifiedSettings = { readonly [K in keyof typeof UNIFIED]: number };
/** The ROLLING generator's listening settings (`ROLLING_SETTING_RANGES`): its fields are its defaults'. */
export type RollingSettings = { readonly [K in keyof typeof ROLLING]: number };

/**
 * The mix: the master compressor, output protection for the summed mix, and the loudness every engine's gain brings its
 * compressed sound to. Not vehicle or pipe properties; no derivation; listening settings on the DEV MIX panel.
 */
export interface MixSettings {
  readonly thresholdDb: number;
  readonly kneeDb: number;
  readonly ratio: number;
  readonly attackSeconds: number;
  readonly releaseSeconds: number;
  /** The integrated loudness (LUFS) each engine's gain brings its measured compressed sound to, before its soft clip. */
  readonly engineDriveLufs: number;
}

/**
 * Audio control time constants: listening settings with no derivation, chosen by ear on the DEV TIMING panel.
 * They never describe mechanical or pipe properties.
 */
export interface ControlSettings {
  /** Kernels follow acoustic observations (engine RPM/opening, tire inputs) per sample. */
  readonly observationSeconds: number;
  /** Voice output gain following (rival distance gain, tire output recovery). */
  readonly gainSeconds: number;
  /** Bus and master gains. */
  readonly mixSeconds: number;
  /** Rival pan. */
  readonly panSeconds: number;
  /** The silence fade: a linear fade to silence, before replacement, rest and stopping, which happen once it is silent. */
  readonly fadeSeconds: number;
  /** R/Q output switching inside the tire kernel. */
  readonly componentSeconds: number;
  /** Time woken kernels follow the current observations, after the live gate is silent, before it opens. */
  readonly transitionSeconds: number;
  /** The run's track fades out over this time at GOAL and GAME OVER. */
  readonly musicFadeSeconds: number;
}

/**
 * Rival selection, distance law and reassignment: presentation policy, never vehicle properties. Listening
 * settings on the DEV RIVAL panel; the distance law and pan are geometry.
 */
export interface RivalSettings {
  /** Game policy cutoff: rivals beyond it are never selected. */
  readonly audibleMeters: number;
  /** Distance of full gain for the inverse-distance law. */
  readonly referenceMeters: number;
  /** Pan denominator floor. */
  readonly panMinimumMeters: number;
  readonly reassignmentSeconds: number;
}

/**
 * Impacts: the reference work of each counterpart's recording, a listening setting per counterpart (DEV IMPACT panel),
 * since the counterparts' masses differ by orders of magnitude. NOT measured values.
 */
export type ImpactSettings = Readonly<Record<`${ImpactRecording}Joules`, number>>;

// The UNIFIED and ROLLING records' defaults: their fields are their records' types'.
const UNIFIED = Object.freeze({
  feedbackMaximumPerSecond: 8500,
  noiseForcePerSecond: 7450,
  lowFrequencyHz: 300,
  highFrequencyHz: 1000,
  outputGainPerSecond: 42.5,
  slipHalfMps: 3,
  slipRolloffMps: 45,
  noiseBandwidthHz: 600,
  outputCutoffHz: 8000,
  resonanceDampingPerSecond: 2 * Math.PI * 500,
  lowParticipation: 0.45,
  dcHz: 18,
});
const ROLLING = Object.freeze({
  toneSeconds: 0.02,
  lowOrder: 4,
  highOrder: 12,
  minimumHz: 35,
  bandwidthRatio: 0.8,
  loadHalfNewtons: 2000,
  speedHalfMps: 15,
  speedExponent: 1.5,
  attackSeconds: 0.015,
  releaseSeconds: 0.01,
  textureMinimumDepth: 0.22,
  textureMaximumHz: 160,
  gain: 0.04,
  outputHz: 900,
  dcHz: 18,
});

/**
 * The implementer's default sound settings: the one authority for each resolver's omitted values, and the
 * settings of an assembly built without the delivered audio document. The game reads the document.
 * They are neither measured nor chosen by listening.
 */
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = Object.freeze({
  unified: UNIFIED,
  rolling: ROLLING,
  mix: Object.freeze<MixSettings>({
    thresholdDb: -6,
    kneeDb: 6,
    ratio: 12,
    attackSeconds: 0.003,
    releaseSeconds: 0.12,
    // The loudness the engines' gains bring their compressed sound to (docs/calibration.md).
    engineDriveLufs: -24,
  }),
  control: Object.freeze<ControlSettings>({
    observationSeconds: 0.025,
    gainSeconds: 0.025,
    mixSeconds: 0.015,
    panSeconds: 0.06,
    fadeSeconds: 0.01,
    componentSeconds: 0.005,
    transitionSeconds: 0.09,
    musicFadeSeconds: 2,
  }),
  // The reference work of each counterpart's impact: about a 10 m/s closing of two cars, a hard wall or object hit (wall
  // starts measured on departures from a road ranged from about 300 J to 1.6 MJ) and a cone at race speed (about 7 kJ).
  impact: Object.freeze<ImpactSettings>({
    vehicleJoules: 50000,
    wallJoules: 100000,
    objectJoules: 100000,
    movableJoules: 7000,
  }),
  rival: Object.freeze<RivalSettings>({
    audibleMeters: 100,
    referenceMeters: 3,
    panMinimumMeters: 3,
    reassignmentSeconds: 0.09,
  }),
});
