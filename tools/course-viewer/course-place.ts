/** Where the course viewer stands, which its address names: a course, a Section of it and a station s there. */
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

/** The address's parameters for a place, its station to the decimetre before it, so never past its Section's end. */
export function placeParameters(place: CoursePlace): Record<string, string> {
  return {
    course: place.course,
    ...(place.section ? { section: place.section, s: String(Math.floor(place.s * 10) / 10) } : {}),
  };
}
