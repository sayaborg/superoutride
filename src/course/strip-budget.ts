import { CourseInputError } from './course-diagnostics.js';
import { COURSE_DOCUMENT_LIMITS } from './course-limits.js';

/**
 * What a Section's road spends, each with its ceiling: expanded Strip pieces and the expansion's visits to
 * repeats and elements (both `stripExpansion`) and the
 * spans its tables are resolved into, transparent ones too.
 */
const CEILINGS = {
  stripPieces: 'stripExpansion',
  stripWork: 'stripExpansion',
  stripSpans: 'stripSpans',
} as const;
type StripBudgetCount = keyof typeof CEILINGS;

/**
 * A Section's Strip products and work, counted against its ceilings: the road's color and
 * material Strips spend from the one budget, so its tables together stay within each ceiling.
 */
export function createStripBudget() {
  const used: Record<StripBudgetCount, number> = {
    stripPieces: 0,
    stripWork: 0,
    stripSpans: 0,
  };
  const spend = (count: StripBudgetCount, amount: number, path: string, message: string) => {
    used[count] += amount;
    const ceiling = COURSE_DOCUMENT_LIMITS[CEILINGS[count]];
    if (used[count] > ceiling) throw new CourseInputError('resource_limit', path, `${message} exceed ${ceiling}`);
  };
  return Object.freeze({
    /** Spend `amount` of `count`; past the Section's ceiling, a `resource_limit` at `path` with `message`. */
    spend,
    /** One unit of Strip expansion work at `path`. */
    work: (path: string) => spend('stripWork', 1, path, "The Section's Strip expansion visits"),
  });
}
export type StripBudget = ReturnType<typeof createStripBudget>;
