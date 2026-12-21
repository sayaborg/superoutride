/**
 * The course screen: the course viewer, which reads the published build and edits nothing, and the course editor,
 * which it holds in a frame started only when K first edits. The two share one place (`CoursePlace`), which the
 * screen's address names, and once editing has begun the view shows the editor's latest compile. Messages between them,
 * same origin, by `type`:
 *
 * - `COURSE_PLACE` (`place`), either way: the place the sender stands at; the viewer sends it as it shows the editor,
 *   the editor each time it moves.
 * - `COURSE_COMPILED`, editor to viewer: a compile the view can show has finished.
 * - `COURSE_VIEW_REQUEST` (`id`, `course`), viewer to editor: what the view is to show now.
 * - `COURSE_VIEW` (`id`, `port`, `document`, `note`), editor to viewer: a port serving the delivery of the editor's latest
 *   compile, which the editor holds until it is asked again (`WorkbenchFileRequest`; none before a compile), the
 *   course's authored document when that compile is of the documents as they stand, and what the view says of it.
 */
export const COURSE_PLACE = 'superoutride.course-place';
export const COURSE_COMPILED = 'superoutride.course-compiled';
export const COURSE_VIEW_REQUEST = 'superoutride.course-view-request';
export const COURSE_VIEW = 'superoutride.course-view';

/** Where the screen stands: a course, a Section of it and a station s there. */
export interface CoursePlace {
  readonly course: string;
  readonly section: string | null;
  readonly s: number;
}

/** The place an address names (`course`, `section`, `s`), or null without a course. */
export function placeOf(search: string): CoursePlace | null {
  const parameters = new URLSearchParams(search);
  const course = parameters.get('course');
  const s = Number(parameters.get('s'));
  return course ? { course, section: parameters.get('section'), s: Number.isFinite(s) && s > 0 ? s : 0 } : null;
}

/** The address's parameters for a place. */
export function placeParameters(place: CoursePlace): Record<string, string> {
  return {
    course: place.course,
    ...(place.section ? { section: place.section, s: String(Math.round(place.s * 10) / 10) } : {}),
  };
}
