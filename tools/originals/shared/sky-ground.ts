/**
 * The color below a sky's horizon ([The color below a sky's
 * horizon](../../../docs/originals/README.md#the-color-below-a-skys-horizon)): the farthest ground color where the sky
 * first shows.
 */
import {
  SECTION_END_JOINT,
  type CourseDocument,
  type CoursePosition,
  type StripColor,
  type StripDocument,
} from '../../../src/course/course-document.js';
import type { SectionBody } from './course-writing.js';
import { courseElementLeaves, expansionWork } from '../../../src/course/course-repeat.js';

/**
 * A course as the rule reads it: its name, its document, and where no Strip reaches out to a side, the color its ground
 * shows there (`ground`, none where its Strips reach).
 */
export interface SkyGroundCourse {
  readonly name: string;
  readonly document: CourseDocument;
  readonly ground?: number;
}

/** Where a sky first shows: its course, Section and station there, and its farthest ground colors each side. */
export interface SkyGround {
  readonly course: string;
  readonly section: string;
  readonly s: number;
  readonly left: number | null;
  readonly right: number | null;
}

/** Expansion beyond any course's: the documents are the conversion's own. */
const work = () => expansionWork(Number.MAX_SAFE_INTEGER);

/** A Section's station of `at`: its joint's, from the start of the plan, and its offset. */
function stationOf(section: SectionBody, at: CoursePosition): number {
  let s = 0;
  for (const element of section.plan) {
    if (element.id === at.joint) return s + at.offset;
    s += element.length;
  }
  if (at.joint === SECTION_END_JOINT) return s + at.offset;
  throw new Error(`Section ${section.id} has no joint ${at.joint}`);
}

/** A color's own, in a change of sky the one it changes to. */
const settled = (c: StripColor) => (typeof c === 'number' ? c : c.to);

/**
 * Each side's farthest ground color at station `s` of `section`: the last Strip open to that side over it, its
 * farthest color (`far`'s last where it has them), none where it is transparent or leaves the color as it is; the
 * course's `ground` where no Strip is open to that side.
 */
function farthestGround(section: SectionBody, s: number, ground: number | undefined) {
  const sides: { left?: number | null; right?: number | null } = {};
  for (const { element, offset } of courseElementLeaves(section.strips, '/strips', work())) {
    if (element.kind !== 'strip') continue;
    const strip = element as StripDocument;
    const [from, to] = [stationOf(section, strip.start) + offset, stationOf(section, strip.end) + offset];
    if (s < from - 1e-9 || s >= to - 1e-9) continue;
    const color = strip.color;
    const c =
      color === null || color === 'transparent'
        ? null
        : typeof color === 'object' && 'near' in color
          ? settled(color.far.at(-1)?.color ?? color.near)
          : settled(color);
    if (strip.left === null) sides.left = c;
    if (strip.right === null) sides.right = c;
  }
  return {
    left: sides.left === undefined ? (ground ?? null) : sides.left,
    right: sides.right === undefined ? (ground ?? null) : sides.right,
  };
}

/**
 * Where each sky picture first shows over `courses`, in order: its first course's first Section, in their written order,
 * with an environment whose background is the picture, at that environment's station, and the farthest ground colors
 * there (`farthestGround`); and the pictures shown again over another farthest ground, each with the count of those
 * showings.
 */
export function skyGrounds(courses: readonly SkyGroundCourse[]) {
  const first = new Map<string, SkyGround>();
  const reshown = new Map<string, number>();
  for (const { name, document, ground } of courses)
    for (const section of document.sections)
      for (const { element, offset } of courseElementLeaves(section.environments, '/environments', work())) {
        if (!('image' in element.background)) continue;
        const image = element.background.image;
        const s = stationOf(section, element.at) + offset;
        const shown = { course: name, section: section.id, s, ...farthestGround(section, s, ground) };
        const seen = first.get(image);
        if (!seen) first.set(image, shown);
        else if (seen.left !== shown.left || seen.right !== shown.right)
          reshown.set(image, (reshown.get(image) ?? 0) + 1);
      }
  return { first, reshown };
}

/**
 * The color below a sky's horizon: its farthest ground's where it first shows (`skyGrounds`), the left's where both
 * sides have one; where neither has, `nearest`, its ramp's row nearest the horizon, as the sky goes on below it.
 */
export const skyBelow = (ground: SkyGround, nearest: number): number => ground.left ?? ground.right ?? nearest;
