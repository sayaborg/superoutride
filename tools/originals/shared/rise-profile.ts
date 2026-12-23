/**
 * A rise table's profile ([Original road data](../../../docs/original-road-data.md#profile-from-a-rise-table)): its
 * grades, each at its position, as vertical curves over its runs, each the grades one line holds within a unit and a
 * half of the table's own units, at their lines' rates, joined over the steps between them.
 */
import { runValue, tableRounding, tableRuns } from './heading-plan.js';
import { bendOf, profileOf, type Change } from './road-profile.js';

/**
 * The profile of the rise table `values`, one a position from position 0, in its own units, a unit a grade of `unit`,
 * as changes of grade at stations `station(position)`: its runs found as a heading table's (`tableRuns`, within
 * `RUN_UNITS` of its units), each run's vertical curve over its positions and each join's over the step to the next
 * run, from the grade the profile has reached to its end's on the lines, the road level before the table. With its runs'
 * count and the most its grade departs from the table's at a position.
 */
export function riseProfile(values: readonly number[], unit: number, station: (position: number) => number) {
  const positions = values.map((_, i) => i);
  const runs = tableRuns(positions, values);
  // The grade reached and each change, in the table's own numbers, each change times `unit`; a change of rounding's
  // size (`tableRounding`) is none.
  const changes: Change[] = [];
  const rounding = tableRounding(values);
  let grade = 0;
  const reach = (from: number, to: number, target: number) => {
    if (to <= from || Math.abs(target - grade) <= rounding) return;
    changes.push({ from: station(from), to: station(to), change: (target - grade) * unit });
    grade = target;
  };
  runs.forEach((run, k) => {
    const [a, b] = [positions[run.from]!, positions[run.to]!];
    reach(a, b, runValue(run, b - a));
    const next = runs[k + 1];
    if (next) reach(b, positions[next.from]!, runValue(next, 0));
  });
  const profile = profileOf(changes.map(bendOf));
  const departure = positions.reduce(
    (most, p, i) => Math.max(most, Math.abs(profile.grade(station(p)) - values[i]! * unit)),
    0,
  );
  return { changes, runs: runs.length, departure };
}
