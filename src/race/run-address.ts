/** Which run: a class of a series on a course, in a vehicle. */
export interface RunAddress {
  readonly seriesId: string;
  readonly classId: string;
  /** One of the class's courses, or for a class of any course any. */
  readonly courseId: string;
  readonly vehicleId: string;
}

/** What a URL names of a run; null where it leaves the choice out. */
export type NamedRun = { readonly [K in keyof RunAddress]: string | null };

/**
 * The run `params` name, or null when they name none: no series, class or course. Other parameters are other URL data and ignored.
 */
export function readRunAddress(params: URLSearchParams): NamedRun | null {
  const seriesId = params.get('series'),
    classId = params.get('class'),
    courseId = params.get('course');
  if (seriesId === null && classId === null && courseId === null) return null;
  return { seriesId, classId, courseId, vehicleId: params.get('vehicle') };
}
