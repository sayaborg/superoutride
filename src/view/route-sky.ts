import type { CompiledSection } from '../course/compiler/course-graph.js';
import { sectionPosition, sectionTurn, type CourseLap } from '../course/course-route.js';
import { lastStarted, wrapAngle } from '../core/math.js';
import type { RouteSky } from './background-transition.js';
import type { SkyColors, SkyPicture } from '../image/sky-picture.js';
import { mixRgb555 } from '../image/image-filter.js';
import { sameBackground, type SkyBackground } from './tile-background.js';

/**
 * A change of sky on the route ruler: from its knot, its colors over `length` metres and its picture over `swap`, away
 * from the background `from`.
 */
export interface SkyChange {
  readonly start: number;
  readonly length: number;
  readonly swap: number;
  readonly from: SkyBackground;
}

/** An environment's background, and the one in force before its knot along the road; its own where none is. */
export interface EnvironmentSky {
  readonly background: SkyBackground;
  readonly before: SkyBackground;
}

/** The share of a change over `length` metres from `start` made at route station `s`, in exact proportion. */
const shareOver = (start: number, length: number, s: number) =>
  length > 0 ? Math.min(1, Math.max(0, (s - start) / length)) : 1;
/** The share of `change` made at route station `s`; 1 outside it. */
const shareOf = (change: SkyChange | null, s: number) => (change ? shareOver(change.start, change.length, s) : 1);

/** A sky picture's colors `from` mixed toward `to` by the share `p`. */
function mixColors(from: SkyColors, to: SkyColors, p: number): SkyColors {
  const mix = (plane: keyof SkyColors) => to[plane].map((color, i) => mixRgb555(from[plane][i]!, color, p));
  return { back: mix('back'), front: mix('front') };
}

/**
 * The sky along the road of `lap` ([Image assets](../../docs/specifications/image-assets.md#background-transitions)),
 * the game's and the course viewer's alike: made once from the lap, so it is a function of the route station alone, the
 * same on every lap, whatever part of the road is held.
 */
export function createRoadSky(lap: CourseLap) {
  // The lap's environments, every Section beginning with one, are the road's knots: numbered along it from the entry's
  // first, laps counted through as its Sections are.
  const lapKnots = lap.sections.flatMap((section, ordinal) => {
    // Each yaw origin in the Route's continued frame on the entry's own lap: the same every lap.
    const turn = lap.occurrence(ordinal).lapHeading - section.segments[0]!.start.heading;
    return section.appearance.environments.map(({ at, background: b, transition, swap, light }) => ({
      ordinal,
      at: at.s,
      transition,
      swap,
      light,
      palette: 'color' in b ? null : b.palette,
      background: Object.freeze(
        'color' in b
          ? { color: b.color }
          : {
              image: b.asset.image,
              colors: b.asset.image.colorsOf(b.palette)!,
              imageHorizonY: b.horizonY,
              yawOriginRadians: b.yawOriginRadians + turn,
            },
      ) as SkyBackground,
    }));
  });
  const count = lapKnots.length;
  const lapOf = (n: number) => Math.floor(n / count);
  const knot = (n: number) => lapKnots[n - lapOf(n) * count]!;
  const has = (n: number) => lap.circuit || (n >= 0 && n < count);
  const sectionOf = (n: number) => lapOf(n) * lap.sections.length + knot(n).ordinal;
  const startOf = (n: number) => lap.startOf(sectionOf(n)) + knot(n).at;
  const last = (n: number) => knot(has(n - 1) ? n - 1 : n);
  const before = (n: number) => last(n).background;
  const same = (n: number) => sameBackground(before(n), knot(n).background) && last(n).light === knot(n).light;
  // How many knots back from each the last change began: a knot whose picture and light are the ones in force changes nothing, so a
  // change runs on across a Section border into a Section that begins with its picture. Infinite where none did.
  const back = lapKnots.map((_, n) => {
    for (let k = 0; k < count && has(n - k); k++) if (!same(n - k)) return k;
    return Infinity;
  });
  const changeOf = (n: number) => n - back[n - lapOf(n) * count]!;
  const change = (n: number): SkyChange => ({
    start: startOf(n),
    length: knot(n).transition,
    swap: knot(n).swap,
    from: before(n),
  });
  /** The knot in force at route station `s`. */
  const knotAt = (s: number) => {
    const first = lap.circuit ? (Math.floor(s / lap.length) - 1) * count : 0;
    return lastStarted(first, lap.circuit ? first + 3 * count : count, startOf, s);
  };
  const changeAt = (s: number) => {
    const n = changeOf(knotAt(s));
    return Number.isFinite(n) ? change(n) : null;
  };
  const shareAt = (s: number) => shareOf(changeAt(s), s);
  // Each picture's last mix, kept while its share stays.
  const mixes = new Map<SkyPicture, { readonly n: number; readonly p: number; readonly colors: SkyColors }>();
  /** `background`'s colors at the share `p` of the change at knot `n`, between the two palettes where it has both. */
  const changing = (background: SkyBackground, n: number, p: number): SkyBackground => {
    if ('color' in background || knot(n - 1).palette === knot(n).palette) return background;
    const { image } = background,
      [old, now] = [image.colorsOf(knot(n - 1).palette), image.colorsOf(knot(n).palette)];
    if (!old || !now) return background;
    let mix = mixes.get(image);
    if (mix?.n !== n || mix.p !== p) mixes.set(image, (mix = { n, p, colors: mixColors(old, now, p) }));
    return { ...background, colors: mix.colors };
  };
  return Object.freeze({
    /** Section `section`'s environments' skies, in their order. */
    environmentsOf: (section: CompiledSection): readonly EnvironmentSky[] =>
      lapKnots.flatMap(({ ordinal, background }, n) =>
        lap.sections[ordinal] === section ? [{ background, before: before(n) }] : [],
      ),
    /**
     * The sky at route station `s`: the background in force and, within a change's interval, its colors by the share
     * made, in exact proportion to `s` from the knot, and until its picture has replaced another the one before it with
     * the share of lines already changed.
     */
    skyAt(s: number): RouteSky {
      const to = knot(knotAt(s)).background;
      const n = changeOf(knotAt(s));
      const p = shareAt(s);
      if (p === 1) return { from: null, to, p };
      const { start, swap, from } = change(n);
      const lines = 'image' in from && 'image' in to && from.image === to.image ? 1 : shareOver(start, swap, s);
      return { from: lines < 1 ? changing(from, n, p) : null, to: changing(to, n, p), p: lines };
    },
    /** The last change begun at or before route station `s`, over or not; null where none is. */
    changeAt,
    /** The changes begun from route station `from` up to `to`, in order, after the last begun by `from`. */
    changes(from: number, to: number): readonly SkyChange[] {
      const found: SkyChange[] = [];
      const [first, last] = [knotAt(from), changeOf(knotAt(from))];
      for (let n = Number.isFinite(last) ? last : first; has(n) && startOf(n) < to; n++)
        if (changeOf(n) === n) found.push(change(n));
      return found;
    },
    /** The share of the change at route station `s` already made, 1 outside a change: the road's colors' too. */
    shareAt,
    /** The light the vehicles are seen in at route station `s`, changing with the sky by the same share. */
    lightAt(s: number): number {
      const [n, p] = [knotAt(s), shareAt(s)];
      return p === 1 ? knot(n).light : mixRgb555(last(changeOf(n)).light, knot(n).light, p);
    },
    /**
     * The sky's yaw for a camera at yaw `yaw` following route station `s`: the road's heading there continued along
     * the Route (across ±180°, Sections and laps) and the camera's turn from the road, so a sky moves only as the
     * camera turns.
     */
    skyYawAt(s: number, yaw: number): number {
      const occurrence = lap.occurrence(sectionOf(knotAt(s)));
      const u = Math.min(Math.max(sectionPosition(occurrence, s, 0).s, 0), occurrence.section.coordinates.domain.end);
      const road = occurrence.heading + sectionTurn(occurrence.section, u);
      return road + wrapAngle(yaw - road);
    },
  });
}
export type RoadSky = ReturnType<typeof createRoadSky>;
