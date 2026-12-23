import type { CourseLayout } from './viewer-layout.js';

/** Where the course viewer stands, which its address names: a course, a Section of it and a station s there. */
export interface CoursePlace {
  readonly course: string;
  readonly section: string | null;
  readonly s: number;
}

/** The place an address names (`course`, `section`, `s`), or null without a course; `stationOf` admits it. */
export function placeOf(search: string): CoursePlace | null {
  const parameters = new URLSearchParams(search);
  const course = parameters.get('course');
  return course ? { course, section: parameters.get('section'), s: Number(parameters.get('s')) } : null;
}

/**
 * The route station of `place` on `layout`, or null where it is not that course's or the course has no such Section or
 * station: a course, a Section and a station name a place together.
 */
export function stationOf(layout: CourseLayout, place: CoursePlace): number | null {
  if (place.course !== layout.course.id) return null;
  const placed = layout.sections.find(({ section }) => section.id === place.section);
  return placed && place.s >= 0 && place.s <= placed.section.coordinates.domain.end
    ? placed.routeStart + place.s
    : null;
}

/** The address's parameters for a place, its station to the decimetre before it, so never past its Section's end. */
export function placeParameters(place: CoursePlace): Record<string, string> {
  return {
    course: place.course,
    ...(place.section ? { section: place.section, s: String(Math.floor(place.s * 10) / 10) } : {}),
  };
}
