/**
 * A Section's environments of a course of TOP SPEED's ([Tunnels](../../../docs/original-road-data.md#tunnels), [Sky
 * baking](../../../docs/original-road-data.md#sky-baking)): the sky's knots, but those that begin within a tunnel, and
 * each tunnel's two, the near mouth's the inside's color and the far mouth's the sky in force there, each with its
 * mouth's window.
 */
import type { CoursePosition, EnvironmentDocument } from '../../../src/course/course-document.js';
import { CoursePath } from '../shared/course-path.js';
import type { RoadSpan } from '../shared/road-layout.js';
import { micrometre } from '../shared/section-writing.js';
import { bandTurn, sectionYawOrigin, SKY_HORIZON, skyYawOrigin } from '../shared/sky-baking.js';
import { SKY_MIDDLE, SKY_TURN } from './top-speed-backgrounds.js';
import type { TopSpeedLooks } from './top-speed-looks.js';
import type { TopSpeedRoad } from './top-speed-road-laid.js';

interface Knot {
  readonly s: number;
  readonly background: EnvironmentDocument['background'];
  readonly window: EnvironmentDocument['window'];
  readonly transition: number;
}

/** The environments of a Section of course `road` by its span, `inside` its tunnels' inside color. */
export function topSpeedEnvironments(
  { pieces, records, recordOf, shift }: TopSpeedRoad,
  { skyKnots, tunnels }: TopSpeedLooks,
  inside: number,
) {
  const path = new CoursePath(pieces);
  const yawOrigin = skyYawOrigin(SKY_MIDDLE, bandTurn(SKY_TURN));
  const skyAt = (s: number) => [...skyKnots].reverse().find((k) => k.s <= s + 1e-6)!;
  const inTunnel = (s: number) => tunnels.some((t) => s > t.entry.s + 1e-6 && s < t.exit.s - 1e-6);
  const windowOf = ({ face, lateral, s }: (typeof tunnels)[number]['entry']) => ({
    image: face.name,
    lateral: lateral + shift(s),
    groundOffset: 0,
  });
  return (span: RoadSpan, positionAt: (s: number) => CoursePosition): EnvironmentDocument[] => {
    // A knot's sky: its picture facing as where the original shows it, turned as the road turns from there.
    const sky = (k: (typeof skyKnots)[number]) => ({
      image: k.image,
      horizonY: SKY_HORIZON,
      yawOrigin: micrometre(
        sectionYawOrigin(yawOrigin, ((path.pose(span.from).heading - path.pose(k.shown).heading) * 180) / Math.PI),
      ),
    });
    const knots: Knot[] = [
      ...skyKnots
        .filter((k) => !inTunnel(k.s))
        .map((k) => ({ s: k.s, background: sky(k), window: null, transition: micrometre(k.transition) })),
      ...tunnels.flatMap(({ entry, exit }) => [
        { s: entry.s, background: { color: inside }, window: windowOf(entry), transition: 0 },
        { s: exit.s, background: sky(skyAt(exit.s)), window: windowOf(exit), transition: 0 },
      ]),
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
    return [opening, ...knots.filter((k) => k.s > span.from + 1e-6 && k.s < span.to - 1e-6)].map((k) => ({
      at: positionAt(k.s),
      name: `STAGE ${records[recordOf(k.s)]!.stage + 1}`,
      background: k.background,
      window: k.window,
      transition: k.transition,
    }));
  };
}
