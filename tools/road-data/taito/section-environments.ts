/**
 * A Section's environments on the two courses of Taito's that run through tunnels, CHASE H.Q.'s and TOP SPEED's
 * ([Tunnels](../../../docs/original-road-data.md#tunnels), [Sky baking](../../../docs/original-road-data.md#sky-baking)):
 * the sky's knots, but those that begin within a tunnel, and each tunnel's two, the near mouth's the inside's color and
 * the far mouth's the sky in force there, each with its mouth's window.
 */
import type { CoursePosition, EnvironmentDocument } from '../../../src/course/course-document.js';
import type { CoursePath } from '../shared/course-path.js';
import type { RoadSpan } from '../shared/road-layout.js';
import { micrometre } from '../shared/section-writing.js';
import { sectionYawOrigin, SKY_HORIZON } from '../shared/sky-baking.js';

/** A tunnel's mouth: its station, its face's image and its lateral, metres right of the Section's P. */
export interface MouthWindow {
  readonly s: number;
  readonly image: string;
  readonly lateral: number;
}

/** What a course's environments are made of. */
export interface CourseSkies {
  readonly path: CoursePath;
  /** Its sky's knots: each its picture from its station over its transition, facing as at `shown`. */
  readonly skyKnots: readonly {
    readonly s: number;
    readonly shown: number;
    readonly image: string;
    readonly transition: number;
  }[];
  /** The sky's yaw origin where it is shown. */
  readonly yawOrigin: number;
  readonly tunnels: readonly { readonly entry: MouthWindow; readonly exit: MouthWindow }[];
  /** Its tunnels' inside color. */
  readonly inside: number;
  /** An environment's name at a station. */
  readonly nameAt: (s: number) => string;
}

interface Knot {
  readonly s: number;
  readonly background: EnvironmentDocument['background'];
  readonly window: EnvironmentDocument['window'];
  readonly transition: number;
}

/** The environments of a Section over `span` of a course of skies `skies`. */
export function sectionEnvironments(
  { path, skyKnots, yawOrigin, tunnels, inside, nameAt }: CourseSkies,
  span: RoadSpan,
  positionAt: (s: number) => CoursePosition,
): EnvironmentDocument[] {
  const inTunnel = (s: number) => tunnels.some((t) => s > t.entry.s + 1e-6 && s < t.exit.s - 1e-6);
  const skyAt = (s: number) => [...skyKnots].reverse().find((k) => k.s <= s + 1e-6)!;
  // A knot's sky: its picture facing as where the original shows it, turned as the road turns from there.
  const sky = (k: (typeof skyKnots)[number]) => ({
    image: k.image,
    horizonY: SKY_HORIZON,
    yawOrigin: micrometre(
      sectionYawOrigin(yawOrigin, ((path.pose(span.from).heading - path.pose(k.shown).heading) * 180) / Math.PI),
    ),
  });
  const mouth = ({ s, image, lateral }: MouthWindow, background: Knot['background']): Knot => ({
    s,
    background,
    window: { image, lateral, groundOffset: 0 },
    transition: 0,
  });
  const knots: Knot[] = [
    ...skyKnots
      .filter((k) => !inTunnel(k.s))
      .map((k) => ({ s: k.s, background: sky(k), window: null, transition: micrometre(k.transition) })),
    ...tunnels.flatMap(({ entry, exit }) => [mouth(entry, { color: inside }), mouth(exit, sky(skyAt(exit.s)))]),
  ].sort((a, b) => a.s - b.s);
  // At the Section's start, the knot in force there: a change begun in a Section before continues into this one, which
  // begins with its new sky; within a tunnel, the inside without a window.
  const before = [...knots].reverse().find((k) => k.s <= span.from + 1e-6)!;
  const opening: Knot =
    before.s >= span.from - 1e-6
      ? before
      : {
          s: span.from,
          background: inTunnel(span.from) ? { color: inside } : before.background,
          window: null,
          transition: 0,
        };
  return [opening, ...knots.filter((k) => k.s > span.from + 1e-6 && k.s < span.to - 1e-6)].map(({ s, ...knot }) => ({
    at: positionAt(s),
    name: nameAt(s),
    ...knot,
  }));
}
