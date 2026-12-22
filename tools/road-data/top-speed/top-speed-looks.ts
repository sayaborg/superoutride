/**
 * How a course of TOP SPEED's looks along it ([Sky baking](../../../docs/original-road-data.md#sky-baking)): its
 * tunnels and overpasses, its sky's knots and its road's and ground's colors, all from its records.
 */
import { contractUnmet } from '../shared/conversion-errors.js';
import { round1 } from '../shared/conversion.js';
import { colorStretches, joinedChanges } from '../shared/color-stretches.js';
import { pictureShown } from '../shared/sky-baking.js';
import { rgb555Of } from '../taito/palette.js';
import {
  lookChanges,
  placedStretches,
  type RecordLook,
  skyChangeRecord,
  skyChanges,
  wipeTicks,
} from './top-speed-backgrounds.js';
import { OVERPASS } from './top-speed-objects.js';
import type { TopSpeedPlaced } from './top-speed-placed.js';
import { RECORD_METRES } from './top-speed-plan.js';
import type { TopSpeedReads } from './top-speed-reads.js';
import type { TopSpeedRoad } from './top-speed-road-laid.js';
import { tunnelWalls } from './top-speed-road-across.js';
import { fadeTicks, hills, PENS, RASTER } from './top-speed-road-picture.js';
import { POSITION_METRES, TOP_SPEED } from './top-speed-road.js';

/** A pen's tunnel pen, 10 on (MAME's description). */
const TUNNEL_PENS = 10;

/** The sky's picture of a horizon picture, a cloud picture and a color set. */
const skyName = (a: number, b: number, set: number) => `top-speed-sky-${a}-${b}-${set}`;

/** A color set and a record's field, which color the road and the ground. */
interface SceneColors {
  readonly set: number;
  readonly scene: number;
}
/** The colors in force at a place: its set's and field's, and whether it is drawn as on a hill or dark. */
export interface PlaceColors extends SceneColors {
  readonly hill: boolean;
  readonly dark: boolean;
}

/** A part of the road's picture across. */
export type RoadPart = 'body' | 'ground' | 'line' | 'inner' | 'outer';

/**
 * A part's four colors along a stripe at a place, RGB555, by its raster words (`stripeWords`): the surface and the ground
 * in their other shade, the lines and the inner band, or the outer band, drawn as the surface.
 */
export const partColors =
  ({ words, roadColors, ground, shade }: TopSpeedReads, part: RoadPart) =>
  ({ set, scene, hill, dark }: PlaceColors): readonly number[] =>
    (hill ? words.hill : words.flat).map((w) => {
      // In a tunnel each pen's tunnel pen (10 on), with no other shades (MAME's description).
      const pen = (p: number) => roadColors.pen(hill, dark ? p + TUNNEL_PENS : p);
      const shaded = (color: number, bit: number) => (w & bit && !dark ? shade(color) : color);
      const body = shaded(dark ? pen(PENS.surface) : roadColors.surface(set, scene), RASTER.surface);
      const color = {
        body: () => body,
        ground: () => shaded(dark ? pen(PENS.ground) : ground(set, scene), RASTER.ground),
        outer: () => (w & RASTER.outer ? body : pen(PENS.outer)),
        // Line 0x100's pen 1, which draws no lines, takes the surface's.
        line: () => (w & RASTER.lines || (hill && !dark) ? body : pen(PENS.line)),
        inner: () => (w & RASTER.lines ? body : pen(PENS.inner)),
      }[part]();
      return rgb555Of(color);
    });

/**
 * Course `road`'s tunnels and the stretches under its overpasses. A tunnel's road and sky are dark where its walls hold
 * the car (`limitStretches`), at once at their ends (an estimate, not confirmed: the dark is taken over the walls); its
 * mouths are each near mouth and the far mouth after it (a far mouth's record walled over its first half). Under an
 * overpass the road is dark too, from its near deck, whose line begins the dark road, to its far deck, whose line ends it
 * (S 0x1689E, M 0x3A0C); the sky is not (an estimate, not confirmed).
 */
function darkPlaces(
  { sub }: TopSpeedReads,
  { run, records, along }: TopSpeedRoad,
  { mouths, lines }: TopSpeedPlaced['own'],
) {
  const walledBy = tunnelWalls(sub);
  const isExit = (m: (typeof mouths)[number]) => walledBy(records[m.record]!.record)?.[0] === 0;
  const tunnels = mouths.flatMap((entry, i) => {
    if (isExit(entry)) return [];
    const exit = mouths[i + 1];
    if (!exit || !isExit(exit))
      throw contractUnmet(`${run.name}'s tunnel's near mouth at ${round1(entry.s)} m has no far one`);
    return [{ entry, exit }];
  });
  const under = lines.flatMap((l, k) =>
    l.line === 1 && lines[k + 1]?.line === 2 ? [{ from: l.s, to: lines[k + 1]!.s }] : [],
  );
  return { tunnels, under, dark: [...along.filter((x) => x.walled), ...under] };
}

/**
 * Course `road`'s looks: its start's sky and colors, then each record whose sky (its pictures or its color set) or the
 * road's and ground's colors in force (its color set's and field's) differ from the record's before, from its start over
 * the longer of the bands' wipe and the colors' fade at top speed without the nitro, the colors held at a sky change's
 * record and the one after it (M 0x4752 to 0x482E); changes that overlap joined (`joinedChanges`).
 */
export function topSpeedLooks(reads: TopSpeedReads, road: TopSpeedRoad, own: TopSpeedPlaced['own']) {
  const { main, colorSet, roadColors, ground } = reads;
  const { records, back, length, recordOf } = road;
  const { tunnels, under, dark } = darkPlaces(reads, road, own);
  const recordSkies = skyChanges(main, records);
  const skyChange = skyChangeRecord(main);
  const colorsOf = ({ set, scene }: SceneColors) => [roadColors.surface(set, scene), ground(set, scene)];
  const sceneOf = (i: number): SceneColors => {
    const { stage, section, record } = records[i]!;
    return { set: colorSet(stage, section), scene: record.scene };
  };
  const looks = records.map((r, i): RecordLook => {
    const { a, b, set } = [...recordSkies].reverse().find((c) => c.record <= i)!;
    return { a, b, sky: set, colors: colorsOf(sceneOf(i)), holds: skyChange(r.record.scene) };
  });
  const changes = lookChanges(looks, wipeTicks(main), fadeTicks(main));
  const joined = joinedChanges(
    changes.map(({ record, colors }) => {
      const { a, b, sky } = looks[record]!;
      return { a, b, sky, ...sceneOf(colors) };
    }),
    changes
      .slice(1)
      .map((c) => ({ at: back + c.record * RECORD_METRES, length: c.ticks * TOP_SPEED * POSITION_METRES })),
  );
  const changeRuns = colorStretches(joined.colors, joined.changes, 0, length);
  // Its sky's knots, each its horizon band's picture, the facing band's, facing where the original loads it.
  const skyKnots = pictureShown(
    changeRuns
      .filter((t, i) => i === 0 || t.before !== null || changeRuns[i - 1]!.colors !== t.colors)
      .map((t, i) => ({
        s: t.from,
        state: t.colors,
        image: skyName(t.colors.a, t.colors.b, t.colors.sky),
        transition: i === 0 || t.before === null ? 0 : t.to - t.from,
      }))
      .filter((k, i, all) => i === 0 || k.transition > 0 || k.image !== all[i - 1]!.image),
    (k) => `${k.state.a}`,
  );
  // Its colors' stretches, each place's: its change's colors, then where it is drawn as on a hill or dark.
  const onHills = hills(
    main,
    records.map((r) => r.record),
  );
  const placeCuts = [
    ...records.flatMap((_, i) => (i > 0 && onHills[i] !== onHills[i - 1] ? [back + i * RECORD_METRES] : [])),
    ...dark.flatMap((t) => [t.from, t.to]),
  ].filter((s) => s > 1e-9 && s < length - 1e-9);
  const colorRuns = placedStretches(changeRuns, placeCuts, (s) => ({
    hill: onHills[recordOf(s)]!,
    dark: dark.some((t) => s >= t.from - 1e-9 && s < t.to - 1e-9),
  }));
  return {
    tunnels,
    skyKnots,
    colorRuns,
    /** The colors in force at station `s`. */
    colorsAt: (s: number): PlaceColors =>
      (colorRuns.find((t) => t.from <= s + 1e-9 && s < t.to - 1e-9) ?? colorRuns.at(-1)!).colors,
    /** What its records read and what the course shows of it, for the read account. */
    read: {
      pictures: recordSkies.flatMap((c) => [`horizon ${c.a}`, `clouds ${c.b}`]),
      sets: recordSkies.map((c) => c.set),
      colors: looks.flatMap((look, i) => (i === 0 || !(look.holds || looks[i - 1]!.holds) ? [look.colors.join()] : [])),
      changes: looks.filter((look, i) => look.holds && i + 1 < looks.length).length,
      overpasses: records.filter((r) => r.record.event === OVERPASS).length,
    },
    shown: {
      pictures: skyKnots.flatMap((k) => [`horizon ${k.state.a}`, `clouds ${k.state.b}`]),
      sets: skyKnots.map((k) => k.state.sky),
      colors: joined.colors.map((c) => colorsOf(c).join()),
      overpasses: under.length,
    },
  };
}
/** How a course of TOP SPEED's looks along it. */
export type TopSpeedLooks = ReturnType<typeof topSpeedLooks>;
