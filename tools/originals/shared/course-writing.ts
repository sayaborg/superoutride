/**
 * How the originals' course documents are written ([Original road
 * data](../../../docs/originals/raising-an-original.md#9-sections-gates-limits-of-admission)): by the course format's
 * types, every original's alike.
 */
import {
  COURSE_DOCUMENT_VERSION,
  type CourseDocument,
  type SectionDocument,
} from '../../../src/course/course-document.js';
import { BEARING } from './shared-constants.js';

/** A Section as a conversion lays it: everything but its exit, which its place in the course gives it. */
export type SectionBody = Omit<SectionDocument, 'exit'>;

/**
 * The course document of `sections` in order, the first entered, each leaving for the next by its lane in `exits`:
 * one lane for each Section but the last on a linear course, one for each on a circuit, whose last leaves for the
 * first. A circuit is run at most `maxLaps` times, a linear course once (the course format's rule); it bears `BEARING`
 * at its first Section. Its name is its course text's.
 */
export const courseDocument = (
  sections: readonly SectionBody[],
  exits: readonly string[],
  maxLaps = 1,
): CourseDocument => {
  const circuit = exits.length === sections.length;
  if (!circuit && exits.length !== sections.length - 1)
    throw new RangeError(`${exits.length} exits for ${sections.length} Sections`);
  return {
    format: 'superoutride.course',
    version: COURSE_DOCUMENT_VERSION,
    kind: circuit ? 'CIRCUIT' : 'LINEAR',
    maxLaps,
    bearing: BEARING,
    sections: sections.map((section, i) => ({ ...section, exit: i < exits.length ? { lane: exits[i]! } : null })),
  };
};
