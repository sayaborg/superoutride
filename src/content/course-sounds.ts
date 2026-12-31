import { JINGLES, type CourseJingles } from '../audio/recordings.js';
import { readArray, readDocument, readNumber, readRecord, readString, requireAdmission } from '../core/admission.js';
import { courseTextId, readCourseTextId } from './course-texts.js';

/** One of a course's race tracks, and the STAGE it plays from: 1 from GO, each later one from the crossing that begins it. */
export interface RaceTrack {
  readonly stage: number;
  readonly track: string;
}

/**
 * A course's sounds, kept outside its course document: the courses it serves (an original's courses share one, and a product course
 * takes its original's), the race tracks they play, by STAGE, and their own jingles.
 */
export interface CourseSounds {
  readonly courses: readonly string[];
  readonly race: readonly RaceTrack[];
  readonly jingles: CourseJingles;
}

export const COURSE_SOUNDS_FORMAT = Object.freeze({ format: 'superoutride.course-sounds', version: 3 } as const);
/** The course sounds' directory under `content/`. */
export const COURSE_SOUNDS_DIRECTORY = 'course-sounds';
/** The most race tracks a course plays. */
const MAX_RACE_TRACKS = 16;

const unique = (values: readonly string[], path: string, kind: string) =>
  values.forEach((value, index) =>
    requireAdmission(values.indexOf(value) === index, 'duplicate_id', `${path}/${index}`, `Duplicate ${kind} ${value}`),
  );

/**
 * Admit one course sounds document: unique course ids, race tracks among `tracks`, and for any of a run's
 * jingles a recording among `recordings`.
 */
export function readCourseSounds(
  input: unknown,
  tracks: readonly string[],
  recordings: readonly string[],
): CourseSounds {
  const data = readDocument(
    input,
    ['format', 'version', 'courses', 'race', 'jingles'],
    COURSE_SOUNDS_FORMAT.format,
    COURSE_SOUNDS_FORMAT.version,
  );
  const courses = readArray(data.courses, '/courses', readCourseTextId, { min: 1 });
  unique(courses, '/courses', 'course');
  const oneOf = (names: readonly string[], kind: string) => (value: unknown, at: string) => {
    const id = readString(value, at);
    requireAdmission(names.includes(id), 'unresolved_reference', at, `Unknown ${kind} ${id}`);
    return id;
  };
  const race = readRaceTracks(data.race, '/race', oneOf(tracks, 'track'));
  const jingles = readCourseJingles(data.jingles, '/jingles', oneOf(recordings, 'jingle recording'));
  return Object.freeze({ courses: Object.freeze(courses), race, jingles });
}

/** Admit a course's race tracks, each read by `read`: the first from STAGE 1, each other from a later one than the last. */
export function readRaceTracks(
  value: unknown,
  path: string,
  read: (value: unknown, path: string) => string,
): readonly RaceTrack[] {
  let last = 0;
  const race = readArray(
    value,
    path,
    (entry, at) => {
      const { stage, track } = readRecord(entry, at, ['stage', 'track']);
      const max = last === 0 ? 1 : Infinity;
      last = readNumber(stage, `${at}/stage`, { min: last + 1, max, integer: true });
      return Object.freeze({ stage: last, track: read(track, `${at}/track`) });
    },
    { max: MAX_RACE_TRACKS },
  );
  return Object.freeze(race);
}

/** Admit a course's jingles, each read by `read`. */
export function readCourseJingles(
  value: unknown,
  path: string,
  read: (value: unknown, path: string) => string,
): CourseJingles {
  const jingles = readRecord(value, path, [], JINGLES);
  return Object.freeze(
    Object.fromEntries(Object.entries(jingles).map(([name, id]) => [name, read(id, `${path}/${name}`)])),
  );
}

/**
 * Each course's race tracks and jingles, by course id: a course has those of the one document naming it (a product
 * course its original's), else none. A course two documents name is a `duplicate_id`; a document may name a course not yet
 * raised.
 */
export function soundsByCourse(
  documents: readonly CourseSounds[],
  courseIds: readonly string[],
): ReadonlyMap<string, Pick<CourseSounds, 'race' | 'jingles'>> {
  const byCourse = new Map<string, CourseSounds>();
  for (const document of documents)
    for (const course of document.courses) {
      requireAdmission(!byCourse.has(course), 'duplicate_id', '/courses', `Course ${course} has two sounds documents`);
      byCourse.set(course, document);
    }
  const none = Object.freeze({ race: Object.freeze([]), jingles: Object.freeze({}) });
  return new Map(courseIds.map((id) => [id, byCourse.get(courseTextId(id)) ?? none]));
}
