import type { CourseIndexEntry } from '../content/course-index.js';
import type { CourseMap } from '../course/course-map.js';
import { TEXT_PALETTES } from '../image/text-tiles.js';
import { courseMapColors, drawCourseMap } from '../view/course-map.js';
import { CARD_GROUND, type CardPage, type PageCanvas, type PixelBox } from './card-face.js';
import { createPageText, SHEET, type PageFact } from './page-sheet.js';

/** A course's length as the cards write it: its map's, in kilometres to the metre. */
export const courseLength = (map: CourseMap) => `${(map.lengthMeters / 1000).toFixed(3)}KM`;

/** A height or a distance in metres: whole from 100 up, to a tenth below. */
const meters = (value: number) => (value >= 99.95 ? Math.round(value).toString() : value.toFixed(1));

/** The profile draws a climb of this many metres or more as tall as its strip, and a smaller one in proportion. */
const PROFILE_FULL_METERS = 40;
const { margin, row, width } = SHEET;
/** The map stands this many pixels clear of its box's edges. */
const CLEAR = 4;
/** Where the card's parts stand: the map at the left with facts beside it, and the profile across the card under them. */
const MAP: PixelBox = Object.freeze({ x: margin, y: row, width: 96, height: 11 * row });
const PROFILE: PixelBox = Object.freeze({ x: margin, y: 12 * row, width, height: 3 * row - 2 });

/** The profile's name stands in the strip's top rows, which the road's line leaves clear. */
const PROFILE_NAME_ROWS = 7;

/**
 * The course's road in profile in `box`: its heights from its start to its end, left to right, filled down to the
 * strip's foot in `fill` under a line of `line`, below the strip's name.
 */
function drawProfile(canvas: PageCanvas, course: CourseIndexEntry, box: PixelBox, fill: number, line: number) {
  const { profile, climbMeters } = course.figures;
  const lowest = Math.min(...profile),
    top = box.y + PROFILE_NAME_ROWS,
    foot = box.y + box.height - 1,
    perMeter = (foot - 2 - top) / Math.max(climbMeters, PROFILE_FULL_METERS);
  let before: number | null = null;
  for (let x = box.x; x < box.x + box.width; x++) {
    const at = ((x - box.x) / (box.width - 1)) * (profile.length - 1),
      i = Math.min(profile.length - 2, Math.floor(at)),
      height = profile[i]! + (profile[i + 1]! - profile[i]!) * (at - i),
      y = Math.round(foot - 2 - (height - lowest) * perMeter);
    for (let row = y + 1; row <= foot; row++) canvas.surface.setPixel(x, row, fill);
    // The line, joined to the column before it.
    for (let row = Math.min(before ?? y, y); row <= Math.max(before ?? y, y); row++)
      canvas.surface.setPixel(x, row, line);
    before = y;
  }
}

/** The share of the road's readings the card names a surface from, and a material ID as it writes it. */
const SURFACE_SHARE = 0.05;
const material = (id: string) => id.replaceAll('_', ' ');
/** A least and a most, one of them where they are the same. */
const span = (least: string, most: string) => (least === most ? least : `${least}-${most}`);

/**
 * What a course's card says of it (K, 2026-11-12 and 2026-11-20): the course alone, the same in every series and in
 * FREE PLAY, from the course index. Beside its map its type,
 * length, laps on a circuit, sections where it has two or more, grid, road (width, lanes and surfaces), forks, corners, turning per
 * kilometre and longest straight; under its profile its tightest radius, steepest and average grade, climb with its
 * highest and lowest points from its start, and gains and losses in all.
 */
function courseFacts(course: CourseIndexEntry): { beside: readonly PageFact[]; under: readonly PageFact[] } {
  const { figures, map } = course,
    { road } = figures,
    kilometres = map.lengthMeters / 1000,
    circuit = course.type === 'CIRCUIT',
    sections = map.checkpoints.length + 1,
    corners = figures.corners.left + figures.corners.right;
  const readings = road.surfaces.reduce((sum, surface) => sum + surface.readings, 0),
    surfaces = road.surfaces
      .map((surface) => ({ material: surface.material, share: surface.readings / readings }))
      .filter(({ share }, i) => i === 0 || share >= SURFACE_SHARE);
  const average = ((figures.ascentMeters + figures.descentMeters) / map.lengthMeters) * 100;
  return Object.freeze({
    beside: [
      { label: 'TYPE', value: circuit ? 'CIRCUIT' : 'POINT TO POINT' },
      { label: 'LENGTH', value: kilometres.toFixed(3), unit: 'KM', main: true },
      ...(circuit
        ? [{ label: 'MAX LAPS', value: String(course.maxLaps), ...(sections > 1 && { note: `${sections} SECTIONS` }) }]
        : sections > 1
          ? [{ label: 'SECTIONS', value: String(sections) }]
          : []),
      { label: 'GRID', value: String(course.gridSlots) },
      { label: 'WIDTH', value: span(meters(road.widthMeters.least), meters(road.widthMeters.most)), unit: 'M' },
      { label: 'LANES', value: span(String(road.lanes.least), String(road.lanes.most)) },
      {
        label: 'SURFACE',
        value:
          surfaces.length === 1
            ? material(surfaces[0]!.material)
            : surfaces.map((s) => `${material(s.material)} ${Math.round(s.share * 100)}%`).join(', '),
      },
      { label: 'FORKS', value: figures.partings === 0 ? 'NONE' : String(figures.partings) },
      { label: 'CORNERS', value: String(corners), note: `L${figures.corners.left} R${figures.corners.right}` },
      {
        label: 'TURNING',
        value: String(Math.round((figures.turnRadians * 180) / Math.PI / kilometres)),
        unit: 'DEG/KM',
      },
      { label: 'STRAIGHT', value: String(figures.longestStraightMeters), unit: 'M', note: 'LONGEST' },
    ],
    under: [
      figures.tightestRadiusMeters === null
        ? { label: 'RADIUS', value: '-' }
        : { label: 'RADIUS', value: String(figures.tightestRadiusMeters), unit: 'M', note: 'MIN' },
      {
        label: 'GRADE',
        value: (figures.steepestGrade * 100).toFixed(1),
        unit: '%',
        note: `MAX, ${average.toFixed(1)}% AVG`,
      },
      {
        label: 'CLIMB',
        value: meters(figures.climbMeters),
        unit: 'M',
        note: `+${meters(Math.max(...figures.profile))}/-${meters(-Math.min(...figures.profile))}`,
      },
      { label: 'UP/DOWN', value: `${meters(figures.ascentMeters)}/${meters(figures.descentMeters)}`, unit: 'M' },
    ],
  });
}

/**
 * A course's card (SELECT CLASS and SELECT COURSE alike): its name and facts (`courseFacts`); its map, its arrowhead
 * outlined; its profile; and its description.
 */
export function coursePage(course: CourseIndexEntry): CardPage {
  const { beside, under } = courseFacts(course),
    half = width / 2;
  const text = createPageText({
    title: course.name,
    line: [],
    columns: [
      { facts: beside, x: 104, y: row, width: margin + width - 104, label: 36, rows: 11 },
      ...[0, 1].map((side) => ({
        facts: under.filter((_, i) => i % 2 === side),
        x: margin + side * half,
        y: 15 * row,
        width: half - (side === 0 ? 4 : 0),
        label: 32,
        rows: 2,
      })),
      // The description, a fact without a label.
      { facts: [{ label: '', value: course.description }], x: margin, y: 17 * row, width, label: 0, rows: 4 },
    ],
  });
  return Object.freeze({
    title: course.name,
    faces: text.faces,
    paint(canvas: PageCanvas, face: number) {
      text.paint(canvas, face);
      drawCourseMap(
        canvas.surface,
        course.map,
        { x: MAP.x + CLEAR, y: MAP.y + CLEAR, width: MAP.width - 2 * CLEAR, height: MAP.height - 2 * CLEAR },
        courseMapColors(canvas, CARD_GROUND),
      );
      drawProfile(canvas, course, PROFILE, SHEET.dim, canvas.mainColor(TEXT_PALETTES.WHITE));
      canvas.small(PROFILE.x + 2, PROFILE.y + 1, 'PROFILE', SHEET.dim);
    },
  });
}
