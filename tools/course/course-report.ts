import path from 'node:path';
import type { CompiledCourse } from '../../src/course/compiler/compiled-course.js';
import { courseReport, type CourseReport } from '../authoring/course-views.js';
import { plotCourseReport } from './plot-report.js';
import { atomicWrite } from '../node/authoring-io.js';
import { requireInput } from '../authoring/authoring-error.js';

type CompiledSection = CompiledCourse['sections'][number];

/** The course command's report: the core's numeric report of a Section written as JSON, text and SVG plots. */
export async function writeCourseReport(
  course: CompiledCourse,
  section: CompiledSection,
  directory: string,
  step: number,
) {
  requireInput(
    Math.ceil(section.coordinates.domain.end / step) <= 4096,
    '/arguments/--step',
    'Report is limited to 4096 regular stations',
  );
  const report: CourseReport = courseReport(course, section, step);
  const samples = report.samples;
  const text =
    [
      `COURSE ${course.id} / ${section.id}`,
      `Length: ${report.lengthMeters.toFixed(3)} m`,
      `Source: ${course.identity.sourceSha256}`,
      `Sprites: ${report.sprites.length} placements; environments: ${report.environments.length}`,
      '',
      ['s_m', 'curvature_1_per_m', 'height_m', ...report.boundaries.map((b) => `${b}_m`)].join('\t'),
      ...samples.map((p) =>
        [p.s, p.curvaturePerMeter, p.heightMeters, ...p.boundaries]
          .map((n) => (n === null ? 'NA' : n.toPrecision(9)))
          .join('\t'),
      ),
      '',
      'SPRITES: s_m l_m asset',
      ...report.sprites.map((p) => `${p.s.toFixed(3)} ${p.l.toFixed(3)} ${p.asset}`),
      '',
      'ENVIRONMENTS',
      ...report.environments.map((e) => `${e.s.toFixed(3)} ${e.name}`),
    ].join('\n') + '\n';
  const plots = plotCourseReport(report);
  // Every form is made before the first is written, so a report that cannot be made leaves the one before whole.
  const files = {
    'report.json': JSON.stringify(report, null, 2) + '\n',
    'report.txt': text,
    'station-plots.svg': plots.stationPlots,
    'plan.svg': plots.plan,
  };
  for (const [name, content] of Object.entries(files)) await atomicWrite(path.join(directory, name), content);
  return { directory, files: Object.keys(files).map((name) => path.join(directory, name)) };
}
