import { readDocument, readIdentified, readRecord, readString, requireAdmission } from '../core/admission.js';
import { COURSE_DOCUMENT_LIMITS, COURSE_TEXT_LIMITS } from '../course/course-limits.js';
import { TEXT_CHARACTERS } from '../image/text-tiles.js';

/** A course's official display name and English description, kept outside its course document. */
export interface CourseText {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

export const COURSE_TEXTS_FORMAT = Object.freeze({ format: 'superoutride.course-texts', version: 1 } as const);
/** The course texts' path under `content/`. */
export const COURSE_TEXTS_PATH = 'course-texts.json';

/** Text the text tiles draw, without surrounding whitespace, at most `maxLength` code units. */
export const courseTextString = (value: unknown, path: string, maxLength: number) =>
  readString(value, path, {
    maxLength,
    pattern: TEXT_CHARACTERS,
    patternMessage: "Expected the text tiles' characters",
  });

/** Admit the course texts: one entry for each course id, raised or not, with its name and description. */
export function readCourseTexts(input: unknown): readonly CourseText[] {
  const data = readDocument(
    input,
    ['format', 'version', 'courses'],
    COURSE_TEXTS_FORMAT.format,
    COURSE_TEXTS_FORMAT.version,
  );
  return Object.freeze(
    readIdentified(
      data.courses,
      '/courses',
      (value, at) => {
        const entry = readRecord(value, at, ['id', 'name', 'description']);
        return Object.freeze({
          id: readCourseTextId(entry.id, `${at}/id`),
          name: courseTextString(entry.name, `${at}/name`, COURSE_TEXT_LIMITS.nameCodeUnits),
          description: courseTextString(
            entry.description,
            `${at}/description`,
            COURSE_TEXT_LIMITS.descriptionCodeUnits,
          ),
        });
      },
      { max: COURSE_TEXT_LIMITS.entries },
    ),
  );
}

/** What a product course's id adds to its original's: `<id>-product` is only ever `<id>`'s product course. */
const PRODUCT = '-product';
/** The id of the original the product course `courseId` is made from, or null where it is none. */
const productOf = (courseId: string) => (courseId.endsWith(PRODUCT) ? courseId.slice(0, -PRODUCT.length) : null);
/** The id of a course that text or sounds are written for: never a product course's, which takes its original's. */
export function readCourseTextId(value: unknown, path: string): string {
  const id = readString(value, path, { maxLength: COURSE_DOCUMENT_LIMITS.idCodeUnits });
  requireAdmission(productOf(id) === null, 'invalid_value', path, "A product course takes its original's entry");
  return id;
}
/** The course whose text and sounds `courseId` takes: a product course its original's. */
export const courseTextId = (courseId: string) => productOf(courseId) ?? courseId;

/**
 * Each course's text, by course id, and how many entries name no course yet raised: every course has exactly one entry,
 * its own or, for a product course, its original's; a course without one is an `invalid_value` naming it.
 */
export function courseTextsOf(texts: readonly CourseText[], courseIds: readonly string[]) {
  // The place of each text in their order, which is the courses' too.
  const places = new Map(texts.map((text, place) => [text.id, place]));
  const byCourse: ReadonlyMap<string, CourseText> = new Map(
    courseIds.map((id) => {
      const place = places.get(courseTextId(id));
      requireAdmission(place !== undefined, 'invalid_value', '/courses', `Course ${id} has no entry`);
      return [id, texts[place]!];
    }),
  );
  // The courses in the texts' order, the reference games' with TSUKUBA last, a product course after its original.
  const rank = (id: string) => places.get(courseTextId(id))! * 2 + Number(productOf(id) !== null);
  const ordered = Object.freeze([...courseIds].sort((a, b) => rank(a) - rank(b)));
  return Object.freeze({ byCourse, ordered, unraised: texts.length - new Set(byCourse.values()).size });
}
