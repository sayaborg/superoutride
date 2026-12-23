import type { CoursePosition, SectionDocument, WeatherFalling, WeatherWind } from './course-document.js';
import type { CompiledCoursePosition } from './course-geometry.js';
import { requireCourse } from './course-diagnostics.js';

/**
 * A weather stretch of a Section ([Weather](../../docs/specifications/content-and-gameplay.md#weather)): stations
 * `[start, end)`, what falls there and the wind.
 */
export interface CourseWeather {
  readonly start: number;
  readonly end: number;
  readonly falling: WeatherFalling;
  readonly wind: WeatherWind;
}

/** A Section's weather stretches at their stations: each within the Section, in order and apart. */
export function compileCourseWeather(
  source: SectionDocument,
  length: number,
  resolve: (at: CoursePosition, path: string) => CompiledCoursePosition,
  path: string,
): readonly CourseWeather[] {
  let before = 0;
  return Object.freeze(
    source.weather.map((stretch, i) => {
      const at = `${path}/weather/${i}`;
      const start = resolve(stretch.start, `${at}/start`).s;
      const end = resolve(stretch.end, `${at}/end`).s;
      requireCourse(start < end, `${at}/end`, 'A weather stretch ends after it starts', 'invalid_weather');
      requireCourse(
        start >= before && end <= length,
        `${at}/start`,
        'Weather stretches lie within the Section, in order and apart',
        'invalid_weather',
      );
      before = end;
      return Object.freeze({ start, end, falling: stretch.falling, wind: stretch.wind });
    }),
  );
}

/** The stretch of `weather` in which station `s` lies; null where the weather is clear. */
export function weatherAt(weather: readonly CourseWeather[], s: number): CourseWeather | null {
  for (const stretch of weather) if (s >= stretch.start && s < stretch.end) return stretch;
  return null;
}

/** Whether the road at station `s` is wet: it lies in a stretch where rain falls. */
export const isWet = (weather: readonly CourseWeather[], s: number) => weatherAt(weather, s)?.falling === 'rain';
