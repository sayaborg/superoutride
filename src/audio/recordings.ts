/**
 * The recordings the game plays besides music, by name: the one list that the content build requires and playback
 * reads. A recording's manifest ID is its group and name, such as `effects/goal`.
 */
export const EFFECT_RECORDINGS = Object.freeze([
  'countdown-lamp',
  'countdown-go',
  'checkpoint',
  'lap',
  'extend',
  'goal',
  'game-over',
  'menu-move',
  'menu-confirm',
  'menu-back',
  'menu-deny',
  'menu-entry',
  'press-start',
  'series-slide',
  'prerace',
  'final-lap',
  'explosion',
] as const);
export type EffectRecording = (typeof EFFECT_RECORDINGS)[number];

/**
 * A run's jingles, which a course may give a recording of its own: `start`, which only a course gives and the signal
 * waits for, and the effects that mark the run.
 */
export const JINGLES = Object.freeze([
  'start',
  'countdown-lamp',
  'countdown-go',
  'checkpoint',
  'lap',
  'extend',
  'final-lap',
  'goal',
  'game-over',
] as const satisfies readonly ('start' | EffectRecording)[]);
/** The recordings a course gives, by jingle: names in the `jingles` group. */
export type CourseJingles = Readonly<Partial<Record<'start' | EffectRecording, string>>>;

/** One impact recording per contact counterpart. */
export const IMPACT_RECORDINGS = Object.freeze(['vehicle', 'wall', 'object', 'movable'] as const);
export type ImpactRecording = (typeof IMPACT_RECORDINGS)[number];

/** The recording groups: each is an authored directory and the first segment of its recordings' IDs. */
export const RECORDING_GROUPS = Object.freeze(['music', 'effects', 'jingles', 'impacts'] as const);
export type RecordingGroup = (typeof RECORDING_GROUPS)[number];

export const recordingId = (group: RecordingGroup, name: string): string => `${group}/${name}`;
