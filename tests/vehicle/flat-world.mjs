import { createPlanCoordinateReader } from '../../src/course/geometry/plan-coordinate-reader.js';
import { compilePlanPath } from '../../src/course/geometry/plan-path.js';
import { Profile } from '../../src/course/geometry/profile.js';

const reference = Object.freeze({ id: 'REFERENCE', gripFactor: 1, rollingResistance: 0 });

/**
 * The vehicle tests' one world: `shape` (a 40 km straight by default) laid flat at height 0, 5 km of ground on each side
 * of its centre line, and everywhere the reference surface, of unit grip and no rolling resistance.
 */
export function flatWorld(shape = { length: 40000, curvature: 0 }) {
  const plan = compilePlanPath({ x: 0, z: -20000, heading: 0 }, [shape]);
  const coordinates = createPlanCoordinateReader(plan.segments, plan.length, (_s, out) => {
    out.left = -5000;
    out.right = 5000;
    return out;
  });
  const end = coordinates.domain.end;
  const height = new Profile(end, [
    { s: 0, y: 0, curveLength: 0 },
    { s: end, y: 0, curveLength: 0 },
  ]);
  return {
    extent: { start: coordinates.domain.start, end, terminal: end },
    coordinates,
    height,
    surfaces: {
      read: (_s, _l, out) => void Object.assign(out, { material: reference, tread: null }),
      sample: () => reference,
    },
  };
}
