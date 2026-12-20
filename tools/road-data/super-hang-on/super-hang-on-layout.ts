/**
 * A SUPER HANG-ON course as a course document ([SUPER HANG-ON road data](../../../docs/super-hang-on-road-data.md)):
 * its road path P, its sections' and its goal's headings as one table, laid from the entry as the plan, the road on it
 * by its hills, its colors and stripes, its scenery, gates, the goal's crowd and the ending's
 * figures.
 */
import type { PictureUse } from './super-hang-on-boards.js';
import { VERTICAL_RULES, VECTOR_RESOLUTION, VECTOR_UNIT, WRITTEN_SLACK } from '../shared/shared-constants.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { computedValue } from '../../authoring/course-joints.js';
import {
  domainCuts,
  micrometre,
  repeated,
  sectionGates,
  sectionStations,
  stripeHalves,
  writtenPlan,
  spriteElement,
  stripElement,
} from '../shared/section-writing.js';
import { gridReach, startGate, type GridStand, type StartGrids } from '../shared/grid-rule.js';
import { bendOf, sectionProfile, type Profile } from '../shared/road-profile.js';
import { laidProfile, type RoadHeights } from '../shared/vertical-curves.js';
import { sectionYawOrigin, SKY_HORIZON } from '../shared/sky-baking.js';
import { CoursePath } from '../shared/course-path.js';
import { type drawScales, type GateBringOut, type GatePart, type readGateBringOuts } from './super-hang-on-sprites.js';
import { shownGateParts, type ShownPart } from './super-hang-on-joined.js';
import type { CrossSection } from './super-hang-on-cross-section.js';
import { evenly, headingPlan, planFidelity, type PlanElement } from '../shared/heading-plan.js';
import { riseProfile } from '../shared/rise-profile.js';
import { leastLaneRadius } from '../../../src/course/plan-clearance.js';
import type { ColorPair, SceneryItem, Section, StripeRate, stripeRates } from './super-hang-on-road.js';
import type { ScenerySpot } from './super-hang-on-scenery.js';
import { type EndingFigure, ROAD_MATERIAL } from './super-hang-on-constants.js';
import { isKerb, stageGround } from '../shared/ground-material.js';
import { colorStretches, stretchColor, type ColorStretch } from '../shared/color-stretches.js';
import { PIXEL_ASPECT } from '../sega-16/display.js';
import { chainLinks, courseDocument } from '../shared/course-writing.js';
import {
  type SectionDocument,
  type StripElementDocument,
  type CourseGateDocument,
  type LaneDocument,
} from '../../../src/course/course-document.js';

/** A picture's use, named with every other use's (`pictureNames`), its palette's name, and its colored columns' width. */
export interface PictureNames {
  readonly use: PictureUse;
  readonly palette: string;
  /** Its colored columns' (`coloredColumns`) width, metres. */
  readonly colored: number;
}

/** What a course is made from beside its sections. */
export interface SuperHangOnCourseInputs {
  readonly id: string;
  /** The course's name and its Sections' and gates' ids' stem. */
  readonly name: string;
  readonly slug: string;
  /**
   * Its sections in the order it runs them, and its heading table: their road paths' headings one after another, then
   * the goal's (radians counterclockwise).
   */
  readonly sections: readonly Section[];
  readonly headings: readonly number[];
  /**
   * Its grade table, a sine at each course position as its height tables give them, in their vectors' units (4096 a
   * whole), and a unit's grade.
   */
  readonly sines: readonly number[];
  readonly gradeUnit: number;
  /**
   * A road position, metres; a section's positions; where a CHECK gate comes out inside a section; where the next
   * section's background, ground and road come in.
   */
  readonly metres: number;
  readonly length: number;
  readonly middle: number;
  readonly transition: number;
  /** Metres from `transition` over which the next section's sky, road and ground replace the section's. */
  readonly change: number;
  /** The stripes' period, positions, and each color's stripes in it (`stripeRates`). */
  readonly stripe: number;
  readonly stripes: ReturnType<typeof stripeRates>;
  /** Positions from a gate's coming out to its passing the bike; from GO to the start gate's passing. */
  readonly gatePass: number;
  readonly startGate: number;
  /** How the program draws an object and a gate part across and up, road units (`drawScales`). */
  readonly scales: ReturnType<typeof drawScales>;
  readonly cross: CrossSection;
  readonly scenery: readonly ScenerySpot[];
  /** The goal's crowd and where it stands; the ending's figures and where they stand, goal positions. */
  readonly crowd: readonly SceneryItem[];
  readonly crowdAt: number;
  readonly ending: readonly EndingFigure[];
  readonly endingAt: number;
  readonly gates: readonly GatePart[];
  /** How each gate comes out, and its signal lit (`readGateBringOuts`). */
  readonly bringOuts: ReturnType<typeof readGateBringOuts>;
  /** A picture's names; none for a use its original draws as shadow alone, which is not placed. */
  readonly picture: (list: number, mirrored: boolean, palette: number) => PictureNames | null;
  /**
   * A gate's parts as they come out at station `s`, its things of several pieces joined ([Things of several
   * pieces](../../../docs/original-road-data.md#things-of-several-pieces)): each one picture, its middle's lateral and its
   * height (metres), and the parts left as they are.
   */
  readonly joinGate: (
    parts: readonly ShownPart[],
    s: number,
  ) => {
    readonly rest: readonly (ShownPart & { readonly order: number })[];
    readonly things: readonly {
      readonly image: string;
      readonly palette: string;
      readonly lateral: number;
      readonly height: number;
      readonly order: number;
    }[];
  };
  readonly spriteList: (sprite: number) => number;
  readonly hitWidth: (sprite: number) => number;
  /** Each section's sky image, by its place in the course (0 from). */
  readonly sky: (order: number) => string;
  /**
   * Where the skies face: the yaw origin, degrees, of a Section whose start faces the original's heading 0, the heading
   * every section starts and ends with; another Section's is it plus the road's turn there from that heading.
   */
  readonly yawOrigin: number;
  /** The camera's distance behind the player: the entry lies this far behind the grids' last slots. */
  readonly cameraDistance: number;
  /** A lane's width, metres: from P to its lines' inner edges. */
  readonly lane: number;
  /** The bike's lateral limit, metres either side of P. */
  readonly limit: number;
  /** The rivals the original places at GO: their positions ahead of the bike and x, metres right of P. */
  readonly rivals: readonly { readonly position: number; readonly x: number }[];
}

/** A stretch's colors: its ground's pair and its road's. */
interface StretchColors {
  /** Its section's name, `<course> section <n>`, as K's ground table names it. */
  readonly section: string;
  readonly ground: readonly [number, number];
  readonly road: Section['colors'];
}

/** One Section to write: its ids, P's metres it spans, and its sky's order and the sections it shows. */
interface SectionSpan {
  readonly id: string;
  readonly from: number;
  readonly to: number;
  /** Its section's place in the course (0 from); the goal's is the sections' count. */
  readonly order: number;
}

/** A sprite to place: its station, lateral and picture, its height and body. */
interface Placed {
  readonly s: number;
  readonly lateral: number;
  readonly picture: PictureNames;
  /** A joined thing's picture, by name, in place of its picture's use's. */
  readonly image?: string;
  /** A gate's: written with its other parts at their middle across (`lateral`), in its drawing order (`order`). */
  readonly block?: { readonly lateral: number; readonly order: number };
  readonly groundOffset: number;
  readonly body: number | null;
}

/**
 * The course: P laid from the entry (a straight before GO as far as the grids reach and `cameraDistance` behind their
 * last slots, [The road's plan](../../../docs/original-road-data.md#the-roads-plan), then its heading table's plan); its
 * Sections, one a section and one the goal's, each cut where its road comes near itself; their objects,
 * gates, skies, strips and profile.
 */
export function superHangOnCourse(inputs: SuperHangOnCourseInputs) {
  const { metres, length, sections } = inputs;
  const count = sections.length;
  const unit = inputs.lane / inputs.cross.linesIn;
  // Where the original stands its bikes at GO, station `go`: its own on P, its rivals ahead of it and beside P, the
  // bike's lateral limit either side ([the grid](../../../docs/original-road-data.md#the-grid)).
  const stand = (go: number): GridStand => ({
    origin: { s: go, lateral: 0 },
    originals: {
      bike: {
        places: [{ ahead: 0, right: 0 }, ...inputs.rivals.map((r) => ({ ahead: r.position * metres, right: r.x }))],
      },
    },
    limits: [inputs.limit, inputs.limit],
  });
  const entry = inputs.cameraDistance + gridReach(stand(0));
  // The road's lanes, a lane either side of P, keep the least radius the format lets them keep (`leastLaneRadius`).
  const reach = leastLaneRadius(inputs.lane);
  /** P's metres at course position `q`: section k's position p is `length × k + p`, the goal's after the last. */
  const along = (q: number) => entry + q * metres;

  // The gates and the finish, by course position, and their metres along P, which the Sections' cuts keep clear of.
  const checks = Array.from({ length: count }, (_, k) => [
    ...(k > 0 ? [length * k + inputs.gatePass] : []),
    length * k + inputs.middle + inputs.gatePass,
  ]).flat();
  const finish = length * count + inputs.gatePass;
  const gateMetres = [inputs.startGate, ...checks, finish].map(along);

  /**
   * P laid from plan elements `planned` (the entry, then the plan, straights one after another one), and its Sections:
   * one a section and the goal's, each cut again where its road comes near itself.
   */
  const lay = (planned: readonly PlanElement[]) => {
    const path = new CoursePath([
      { length: entry, turn: 0 },
      ...planned.map((e) => ({ length: (e.to - e.from) * metres, turn: e.turn })),
    ]);
    const spans: SectionSpan[] = [];
    for (let order = 0; order <= count; order++) {
      const from = order === 0 ? 0 : along(length * order);
      const to = order === count ? path.length : along(length * (order + 1));
      const stem = `${inputs.slug}-${order === count ? 'goal' : order + 1}`;
      const cuts = domainCuts(path, from, to, reach, gateMetres, { finish: along(finish) });
      [from, ...cuts].forEach((a, i) =>
        spans.push({ id: i === 0 ? stem : `${stem}-${i + 1}`, from: a, to: cuts[i] ?? to, order }),
      );
    }
    return { path, spans };
  };
  const plan = headingPlan(evenly(inputs.headings), VECTOR_UNIT, metres, () => reach);
  const { path, spans } = lay(plan.elements);
  const stationOf = along;
  const end = path.length;

  // The colors along the road: each section's from where its sky comes in, mixed from the section before over the change.
  const skyChanges = sections.slice(0, -1).map((_, k) => stationOf(length * k + inputs.transition));
  const stretches = colorStretches(
    sections.map((section, k) => ({
      section: `${inputs.name} section ${k + 1}`,
      ground: section.colors.ground.rgb555,
      road: section.colors,
    })),
    skyChanges.map((at) => ({ at, length: inputs.change })),
    0,
    end,
  );

  // The objects: the scenery, the gates' parts, the goal's crowd and the ending's figures.
  const placed: Placed[] = [];
  const across = (x: number) => x * unit;
  for (const spot of inputs.scenery) {
    const { item } = spot;
    const picture = inputs.picture(inputs.spriteList(item.sprite), item.mirrored, item.palette);
    if (!picture) continue;
    placed.push({
      s: stationOf(length * spot.section + spot.position),
      lateral: across(item.x),
      picture,
      groundOffset: 0,
      body: Math.min(2 * inputs.hitWidth(item.sprite) * inputs.scales.pixelUnits * unit, picture.colored),
    });
  }
  const { bringOuts } = inputs;
  // A gate's parts, its things joined and the rest as they are, written together at its parts' middle across in its
  // drawing order.
  const gate = (q: number, bringOut: GateBringOut) => {
    const shownParts = shownGateParts(inputs.gates, bringOut, inputs.scales.gateLift);
    const { rest, things } = inputs.joinGate(shownParts, stationOf(q));
    const middle =
      shownParts.reduce((sum, { part }) => sum + across(part.x * inputs.scales.pixelUnits), 0) / shownParts.length;
    for (const { part, palette, lift, order } of rest) {
      const picture = inputs.picture(part.sprite, part.mirrored, palette);
      if (picture)
        placed.push({
          s: stationOf(q),
          lateral: across(part.x * inputs.scales.pixelUnits),
          picture,
          groundOffset: lift * unit * PIXEL_ASPECT,
          body: null,
          block: { lateral: middle, order },
        });
    }
    for (const thing of things)
      placed.push({
        s: stationOf(q),
        lateral: thing.lateral,
        picture: { use: { list: 0, mirrored: false, palette: 0 }, palette: thing.palette, colored: 0 },
        image: thing.image,
        groundOffset: thing.height,
        body: null,
        block: { lateral: middle, order: thing.order },
      });
  };
  gate(inputs.startGate, bringOuts.start);
  for (const q of checks) gate(q, bringOuts.check);
  gate(finish, bringOuts.goal);
  for (const item of inputs.crowd) {
    const picture = inputs.picture(inputs.spriteList(item.sprite), item.mirrored, item.palette);
    if (picture)
      placed.push({
        s: stationOf(length * count + inputs.crowdAt),
        lateral: across(item.x),
        picture,
        groundOffset: 0,
        body: null,
      });
  }
  for (const figure of inputs.ending) {
    const picture = inputs.picture(figure.list, false, figure.palette);
    if (picture)
      placed.push({
        s: stationOf(length * count + inputs.endingAt),
        lateral: across(figure.x),
        picture,
        groundOffset: figure.height * unit * PIXEL_ASPECT,
        body: null,
      });
  }
  if (placed.some((o) => o.s >= end)) throw contractUnmet("An object stands past the course's end");

  // The hills, by the profile from their rise table.
  const hills = riseProfile(inputs.sines, inputs.gradeUnit, along);
  // Each Section's plan as written, and its start: the lengths written before it, so seams agree exactly.
  const plans = spans.map((span) => writtenPlan(path, span));
  const origins = plans.reduce((o, plan) => [...o, o.at(-1)! + plan.reduce((sum, e) => sum + e.length, 0)], [0]);
  // The profile: the hills, a change running past either end left out, broken at the Sections' cuts.
  const heights: RoadHeights = {
    road: { bends: hills.changes.filter((c) => c.from >= 0 && c.to <= end).map(bendOf), kinks: [] },
    mounds: { bends: [], kinks: [] },
    cuts: origins.slice(1, -1),
    length: end,
    lap: false,
    ...VERTICAL_RULES['super-hang-on'],
  };
  const canon = laidProfile(heights);

  // The Sections, SAND reaching `ground` beyond the lanes.
  const startHeading = path.pose(0).heading;
  const write = (ground: number, image: (use: PictureUse) => string) =>
    courseDocument(
      inputs.name,
      spans.map((span, i) =>
        sectionDocument(span, {
          inputs,
          path,
          unit,
          elements: plans[i]!,
          origin: origins[i]!,
          first: i === 0,
          last: i === spans.length - 1,
          stretches,
          ground,
          image,
          objects: placed.filter((o) => o.s >= origins[i]! && o.s < origins[i + 1]!),
          checkpoints: checks.map((q, k) => ({ id: `${inputs.slug}-CP${k + 1}`, s: stationOf(q) })),
          finish: { id: `${inputs.slug}-GOAL`, s: stationOf(finish) },
          go: stationOf(0),
          // The general form's lanes a and b either side of P.
          grid: { ...stand(stationOf(0)), lanes: ['a', 'b'], meet: 0, laneWidth: inputs.lane },
          profile: canon,
          skyChanges,
          startHeading,
        }),
      ),
      chainLinks(spans, 'a'),
    );
  return {
    /**
     * The course's document, SAND reaching `ground` beyond the lanes, to the bike's lateral limit, each picture by its
     * image name.
     */
    write,
    heights,
    path,
    plan: {
      ...plan,
      fidelity: planFidelity(
        evenly(inputs.headings),
        plan.elements,
        plan.start,
        metres,
        VECTOR_RESOLUTION,
        plan.widened,
      ),
    },
    spans,
    /** Its Sections' stations, the first 0 and the last its end. */
    origins,
    profile: canon,
    hills: { runs: hills.runs, departure: hills.departure },
    objects: placed.length,
  };
}

/** One Section's document. */
function sectionDocument(
  span: SectionSpan,
  context: {
    readonly inputs: SuperHangOnCourseInputs;
    readonly path: CoursePath;
    readonly unit: number;
    readonly elements: SectionDocument['plan'];
    readonly origin: number;
    readonly first: boolean;
    readonly last: boolean;
    readonly stretches: readonly ColorStretch<StretchColors>[];
    readonly ground: number;
    readonly image: (use: PictureUse) => string;
    readonly objects: readonly Placed[];
    readonly checkpoints: readonly { readonly id: string; readonly s: number }[];
    readonly finish: { readonly id: string; readonly s: number };
    /** GO's station, and the start's grids. */
    readonly go: number;
    readonly grid: StartGrids;
    readonly profile: Profile;
    readonly skyChanges: readonly number[];
    readonly startHeading: number;
  },
): SectionDocument {
  const { inputs, path, unit, elements, origin } = context;
  // The Section's length is its elements' as written, and every station lies within it.
  const stations = sectionStations(elements);
  const { size, joint } = stations;
  const at = (s: number) => stations.at(s - origin);

  // The lanes: a and b, a lane each either side of P; the centre lane a, its centre half a lane left of P.
  const lanes: LaneDocument[] = [
    { kind: 'lane', id: 'a', width: inputs.lane },
    { kind: 'lane', id: 'b', width: inputs.lane },
  ];
  const lateral = (fromP: number) => micrometre(fromP);
  const xs = inputs.cross;
  const asphalt = xs.edgesOut * unit;

  // The strips: the ground, its material to the ground's width beyond the lanes, the road's surface, lines, edge bands and
  // centre line, each in its two colors by halves of its period counted from GO, at phase 0 (the original's phase at GO
  // is whatever its runs since power-on left: the conversion's choice).
  const period = inputs.stripe * inputs.metres;
  const { go } = context;
  const strips: StripElementDocument[] = [];
  type Edge = number | Lateral | null;
  type StripColor = ReturnType<typeof stretchColor>;
  const strip = (a: number, b: number, left: Edge, right: Edge, color: StripColor | null, material: string | null) =>
    stripElement(at(a), at(b), left, right, color, material);
  /** Color `h`'s half of each of `stripe`'s periods from GO over stations `[a, b]` in `color`. */
  const halves = (h: 0 | 1, stripe: StripeRate, a: number, b: number, left: Edge, right: Edge, color: StripColor) =>
    stripeHalves((h ^ stripe.first) as 0 | 1, period * stripe.share, go, a, b, (from, to) =>
      strip(from, to, left, right, color, null),
    );
  const two = (pair: ColorPair | readonly [number, number]) =>
    ('rgb555' in pair ? pair.rgb555 : pair) as readonly [number, number];
  const own = context.stretches
    .map((t) => ({ ...t, from: Math.max(t.from, origin), to: Math.min(t.to, origin + size) }))
    .filter((t) => stations.apart(t.from - origin, t.to - origin));
  /** A stretch's sections' colors: its own and, within a change, the one it mixes from. */
  const shown = (t: ColorStretch<StretchColors>) => [t.colors, t.before ?? t.colors];
  /** Over a stretch, colors `pick` over the half `h` of each period where they differ from the half beneath, `under`. */
  const differ = (
    t: ColorStretch<StretchColors>,
    pick: (c: StretchColors) => readonly [number, number],
    under: (c: StretchColors) => readonly [number, number],
    h: 0 | 1,
  ) => shown(t).some((c) => pick(c)[h] !== under(c)[h]);
  // The ground everywhere, then its material between the boundaries.
  const ground = (c: StretchColors) => two(c.ground);
  const whole = (pick: (c: StretchColors) => readonly [number, number]) => (c: StretchColors) =>
    [pick(c)[1], pick(c)[1]] as const;
  for (const t of own) {
    strips.push(
      strip(
        t.from,
        t.to,
        null,
        null,
        stretchColor(t, (c) => ground(c)[1]),
        null,
      ),
    );
    if (differ(t, ground, whole(ground), 0))
      strips.push(
        ...halves(
          0,
          inputs.stripes.ground,
          t.from,
          t.to,
          null,
          null,
          stretchColor(t, (c) => ground(c)[0]),
        ),
      );
  }
  // Its material, each stretch's section's by its two colors (`stageGround`).
  for (const t of own)
    strips.push(
      strip(
        t.from,
        t.to,
        boundary('outer-left'),
        boundary('outer-right'),
        null,
        stageGround('super-hang-on', t.colors.section, 'left', ground(t.colors)),
      ),
    );
  // The road: its surface to the edge bands' outer edges, then lines, edge bands and centre line over it.
  const edgeColors = (c: StretchColors) => two(c.road.edges);
  const features: {
    left: number;
    right: number;
    colors: (c: StretchColors) => readonly [number, number];
    stripe: StripeRate;
  }[] = [
    ...[-1, 1].map((side) => ({
      left: lateral(side < 0 ? -xs.linesOut * unit : xs.linesIn * unit),
      right: lateral(side < 0 ? -xs.linesIn * unit : xs.linesOut * unit),
      colors: (c: StretchColors) => two(c.road.lines),
      stripe: inputs.stripes.lines,
    })),
    ...[-1, 1].map((side) => ({
      left: lateral(side < 0 ? -asphalt : xs.edgesIn * unit),
      right: lateral(side < 0 ? -xs.edgesIn * unit : asphalt),
      colors: edgeColors,
      stripe: inputs.stripes.edges,
    })),
    {
      left: lateral(-xs.centre * unit),
      right: lateral(xs.centre * unit),
      colors: (c: StretchColors) => two(c.road.centreLine),
      stripe: inputs.stripes.centreLine,
    },
  ];
  const surface = (c: StretchColors) => two(c.road.surface);
  for (const t of own) {
    const [left, right] = [lateral(-asphalt), lateral(asphalt)];
    strips.push(
      strip(
        t.from,
        t.to,
        left,
        right,
        stretchColor(t, (c) => surface(c)[1]),
        ROAD_MATERIAL,
      ),
    );
    if (differ(t, surface, whole(surface), 0))
      strips.push(
        ...halves(
          0,
          inputs.stripes.surface,
          t.from,
          t.to,
          left,
          right,
          stretchColor(t, (c) => surface(c)[0]),
        ),
      );
  }
  // Its edge bands, outside its lanes, kerbs where their two colors are (`isKerb`): their material.
  for (const t of own)
    if (isKerb(two(t.colors.road.edges), surface(t.colors)))
      for (const f of features.filter((f) => f.colors === edgeColors))
        strips.push(strip(t.from, t.to, f.left, f.right, null, 'KERB'));
  for (const f of features)
    for (const t of own)
      for (const h of [0, 1] as const)
        if (differ(t, f.colors, surface, h))
          strips.push(
            ...halves(
              h,
              f.stripe,
              t.from,
              t.to,
              f.left,
              f.right,
              stretchColor(t, (c) => f.colors(c)[h]),
            ),
          );

  // The gates.
  const gates: CourseGateDocument[] = [];
  // The grids at GO.
  if (context.first) gates.push(startGate(at, context.grid));
  gates.push(...sectionGates(stations, origin, context.checkpoints, context.finish));

  // The skies: the section's from the span's start, the next section's from where the original brings it in, 6 m
  // before the bike reaches it; each facing as the original's heading 0 does.
  const skyOrder = (s: number) => {
    let order = Math.min(span.order, context.skyChanges.length);
    if (order < context.skyChanges.length && s >= context.skyChanges[order]!) order++;
    return order;
  };
  // The original's heading 0 in the span's frame: the road's turn from the course's start, as a direction.
  const turned = ((path.pose(span.from).heading - context.startHeading) * 180) / Math.PI;
  const yawOrigin = sectionYawOrigin(inputs.yawOrigin, turned);
  // At the Section's start a change already running runs on.
  const environment = (s: number) => ({
    at: at(s),
    name: inputs.name,
    background: { image: inputs.sky(skyOrder(s)), horizonY: SKY_HORIZON, yawOrigin: micrometre(yawOrigin) },
    window: null,
    transition: s === origin ? 0 : inputs.change,
  });
  const environments = [environment(origin)];
  const change = context.skyChanges[span.order];
  if (change !== undefined && change > origin + WRITTEN_SLACK && change < origin + size - WRITTEN_SLACK)
    environments.push(environment(change));

  return {
    id: span.id,
    plan: elements,
    profile: sectionProfile(context.profile, origin, origin + size, !context.first, !context.last).map(
      ({ s, y, curveLength }) => ({ at: { joint, offset: computedValue(s - origin) }, y, curveLength }),
    ),
    lanes,
    centerLane: 'a',
    centerLateral: micrometre(-inputs.lane / 2),
    boundaries: [
      {
        id: 'outer-left',
        knots: [origin, origin + size].map((s) => ({ at: at(s), lateral: lateral(-inputs.lane - context.ground) })),
      },
      {
        id: 'outer-right',
        knots: [origin, origin + size].map((s) => ({ at: at(s), lateral: lateral(inputs.lane + context.ground) })),
      },
    ],
    strips,
    walls: [],
    ceilings: [],
    sprites: repeated(
      [...context.objects]
        .sort(
          (a, b) =>
            a.s - b.s ||
            (a.block?.lateral ?? a.lateral) - (b.block?.lateral ?? b.lateral) ||
            (a.block?.order ?? 0) - (b.block?.order ?? 0),
        )
        .map((o) =>
          spriteElement({
            image: o.image ?? context.image(o.picture.use),
            palette: o.picture.palette,
            at: at(o.s),
            lateral: o.lateral,
            groundOffset: o.groundOffset,
            body: o.body,
          }),
        ),
    ),
    crossings: [],
    environments,
    weather: [],
    gates,
  };
}

type Lateral = { readonly boundary: string; readonly offset: number };
const boundary = (id: string): Lateral => ({ boundary: id, offset: 0 });
