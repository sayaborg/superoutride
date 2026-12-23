import {
  joinCandidates,
  mergeCandidates,
  offStepValues,
  ROUNDED_VALUES,
  unneededKnotCandidates,
  type CleaningCandidate,
  type CleaningProposal,
} from './course-cleaning.js';
import type { Json } from './json-pointer.js';

/** The kinds of finding, each with the cleaning operation that answers it (none for unused declarations). */
export const FINDING_KINDS = {
  digits: 'round',
  'unneeded-knot': 'remove-knots',
  near: 'join',
  referable: 'join',
  repeatable: 'merge',
  'near-color': 'merge',
  'equal-width': 'merge',
  unused: null,
  'zero-median': null,
} as const;
export type FindingKind = keyof typeof FINDING_KINDS;

/**
 * A finding: something in the course data worth tidying, where it is, the operation that tidies it and the candidate of
 * that operation it was found as (none without an operation). A value off the step holds round's proposal unmeasured:
 * measuring every such value's shift costs a reading of its Section each, after every change.
 */
export interface CourseFinding {
  readonly kind: FindingKind;
  readonly pointer: string;
  readonly description: string;
  readonly operation: (typeof FINDING_KINDS)[FindingKind];
  readonly candidate: CleaningCandidate | CleaningProposal | null;
}

/** The step a value is meaningful to, the distance things count as near and the colour steps colours do. */
export interface FindingOptions {
  readonly step: number;
  readonly tolerance: number;
  readonly colorTolerance: number;
}

/** Every Boundary the references written in a value name (a lateral's `boundary`). */
function boundariesNamed(value: Json | undefined, found = new Set<string>()) {
  if (value !== null && typeof value === 'object')
    for (const [key, item] of Object.entries(value))
      if (key === 'boundary' && typeof item === 'string') found.add(item);
      else boundariesNamed(item, found);
  return found;
}

/** Declarations nothing uses: Boundaries no lateral or parting of their Section names, and medians of no width. */
function unusedDeclarations(document: Json): CourseFinding[] {
  const record = (value: Json | undefined) =>
    value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const findings: CourseFinding[] = [];
  const sections = record(document).sections;
  (Array.isArray(sections) ? sections : []).forEach((section, i) => {
    const boundaries = record(section).boundaries;
    const { roadNotTaken } = record(record(section).parting);
    const named = boundariesNamed(section, new Set(Array.isArray(roadNotTaken) ? roadNotTaken.map(String) : []));
    (Array.isArray(boundaries) ? boundaries : []).forEach((boundary, b) => {
      const pointer = `/sections/${i}/boundaries/${b}`;
      const id = record(boundary).id;
      if (typeof id === 'string' && !named.has(id))
        findings.push({
          kind: 'unused',
          pointer,
          description: `Boundary ${id} is not used`,
          operation: null,
          candidate: null,
        });
    });
    // A median whose width is zero throughout separates nothing.
    const lanes = record(section).lanes;
    (Array.isArray(lanes) ? lanes : []).forEach((element, l) => {
      const v = record(element);
      const width = v.width;
      const zero = width === 0 || (Array.isArray(width) && width.every((knot) => record(knot).width === 0));
      if (v.kind === 'median' && zero)
        findings.push({
          kind: 'zero-median',
          pointer: `/sections/${i}/lanes/${l}`,
          description: `The median at /sections/${i}/lanes/${l} is zero wide throughout`,
          operation: null,
          candidate: null,
        });
    });
  });
  return findings;
}

/**
 * What in a course document is worth tidying, without changing it: values off the step (meaningless digits), knots
 * nothing needs, near things that could be one, absolute laterals a reference could write, runs that could be a
 * repeat, near colours and declarations nothing uses. Each finding has its kind, Pointer, description, the cleaning
 * operation that answers it and the candidate it was found as; the step and tolerances are arguments. The build does
 * not read findings.
 */
export function courseFindings(document: Json, options: FindingOptions): CourseFinding[] {
  const findings: CourseFinding[] = [];
  const add = (kind: FindingKind, candidate: CleaningCandidate | CleaningProposal) =>
    findings.push({
      kind,
      pointer: candidate.pointer,
      description: candidate.description,
      operation: FINDING_KINDS[kind],
      candidate,
    });
  for (const value of offStepValues(document, { step: options.step, values: ROUNDED_VALUES })) add('digits', value);
  for (const knot of unneededKnotCandidates(document, { tolerance: 0 })) add('unneeded-knot', knot);
  for (const join of joinCandidates(document, { tolerance: options.tolerance }))
    add(join.operation === 'join-reference' ? 'referable' : 'near', join);
  for (const merge of mergeCandidates(document, { colorTolerance: options.colorTolerance }))
    add(
      merge.operation === 'combine' ? 'repeatable' : merge.operation === 'merge-width' ? 'equal-width' : 'near-color',
      merge,
    );
  findings.push(...unusedDeclarations(document));
  return findings;
}

/** How many findings of each kind, every kind listed. */
export function countFindings(findings: readonly CourseFinding[]): Record<FindingKind, number> {
  const counts = Object.fromEntries(Object.keys(FINDING_KINDS).map((kind) => [kind, 0])) as Record<FindingKind, number>;
  for (const finding of findings) counts[finding.kind]++;
  return counts;
}
