import {
  applyCleaning,
  ROUNDED_VALUES,
  type CleaningCandidate,
  type CleaningProposal,
  type CleaningRequest,
  type CleaningResult,
  type CleaningScope,
} from '../authoring/course-cleaning.js';
import type { Json } from '../authoring/json-pointer.js';
import { make } from '../browser-shared/dom.js';
import { finiteNumber } from '../browser-shared/pending-edit.js';
import { stripColor } from './course-plan-view.js';
import { createCourseSearch } from './course-search.js';
import type { SearchAnswer } from './findings-worker.js';

/** What the cleaning panel reads from the course module, and how it shows and commits candidates. */
export interface CleaningPanelHost {
  document(): Json | null;
  /** The document's text, null when there is no document. */
  text(): string | null;
  /** The open Section's id. */
  section(): string | null;
  /** The selection and the elements chosen with it. */
  chosen(): readonly string[];
  /** Ring the candidates' elements on the plan (empty to stop). */
  mark(pointers: readonly string[]): void;
  /** Draw the chosen candidates applied (null to stop). */
  preview(result: CleaningResult | null): void;
  /** Select an element on the plan and in the document. */
  select(pointer: string): void;
  commit(document: Json, label: string): void;
  /** Whether the open course takes edits; an original course is read-only, so its candidates are only listed. */
  editable(): boolean;
}

const STALE =
  'Applying any changes the course, so its measured products become stale; the driving changes only where the shift is not 0.';

const OPERATIONS = {
  round: 'Round values',
  knots: 'Remove unneeded knots',
  join: 'Join near things',
  merge: 'Merge equal things',
} as const;

/**
 * The cleaning operations in two phases: "Find candidates" lists each with what it changes and its shift (whether the
 * driving changes) and rings it on the plan; "Apply chosen" makes the checked ones one step, after a preview of their
 * shift and each Section's centreline shift and length change. What is written alike is shown below, unchanged.
 */
export function createCleaningPanel(host: CleaningPanelHost) {
  const panel = make('details', '', { class: 'course-cleaning' });
  const operation = make('select');
  for (const [value, label] of Object.entries(OPERATIONS)) operation.append(make('option', label, { value }));
  const scope = make('select');
  for (const [value, label] of [
    ['course', 'Whole course'],
    ['section', 'This Section'],
    ['chosen', 'Selection'],
  ] as const)
    scope.append(make('option', label, { value }));
  const step = make('input', '', { type: 'number', step: 'any', min: '0', value: '0.1' });
  const tolerance = make('input', '', { type: 'number', step: 'any', min: '0', value: '0' });
  const values = make('span');
  for (const value of ROUNDED_VALUES) {
    const box = make('input', '', { type: 'checkbox', value });
    box.checked = value === 'length' || value === 'radius';
    const label = make('label');
    label.append(box, ` ${value} `);
    values.append(label);
  }
  const find = make('button', 'Find candidates', { type: 'button' });
  const status = make('p', '', { class: 'hint', role: 'status' });
  const list = make('div', '', { class: 'course-candidates' });
  const groups = make('div', '', { class: 'course-groups' });
  const field = (text: string, control: HTMLElement) => {
    const label = make('label', `${text} `);
    label.append(control);
    return label;
  };
  const stepField = field('Step (m)', step),
    toleranceField = field('Tolerance', tolerance);
  // Each operation's parameters.
  const showParameters = () => {
    const kind = operation.value as keyof typeof OPERATIONS;
    stepField.hidden = values.hidden = kind !== 'round';
    toleranceField.hidden = kind === 'round';
    toleranceField.firstChild!.textContent = kind === 'merge' ? 'Colour tolerance (5-bit steps) ' : 'Tolerance (m) ';
    if (kind === 'join' && tolerance.value === '0') tolerance.value = '0.1';
  };
  operation.addEventListener('change', showParameters);
  showParameters();

  // The candidates belong to the document they were found in; a changed document discards them. They are found, and
  // a finding's proposal measured, in a worker of the panel's own (`createCourseSearch`), apart from the compile and
  // the findings: a newer search ends the one under way, and the worker ends with its answer, holding nothing.
  const worker = createCourseSearch();
  // The candidates belong to the request they were found by, too: a change of operation, scope or amount discards
  // them, so what is applied is what was found.
  let candidates: CleaningCandidate[] = [],
    found: CleaningRequest | null = null,
    source: Json | null = null,
    // The document the search under way was asked for.
    searching: Json | null = null,
    searches = 0;
  const checked = () =>
    candidates.filter((_, i) => list.querySelector<HTMLInputElement>(`input[data-candidate="${i}"]`)?.checked);
  const clear = () => {
    host.preview(null);
    host.mark([]);
  };
  const discard = () => {
    clear();
    searches++;
    candidates = [];
    found = null;
    source = null;
    list.replaceChildren();
  };
  for (const input of [operation, scope, step, tolerance, values])
    input.addEventListener('change', () => {
      if (!candidates.length && searching === null) return;
      discard();
      status.textContent = 'The search changed; find the candidates again.';
    });
  /** Find the chosen operation's candidates over the chosen scope, each checked. */
  const search = () => {
    const document = host.document();
    if (!document) return;
    const where: CleaningScope =
      scope.value === 'section'
        ? { section: host.section() ?? '' }
        : scope.value === 'chosen'
          ? { pointers: host.chosen() }
          : {};
    status.textContent = 'Finding…';
    discard();
    const kind = operation.value as keyof typeof OPERATIONS;
    const amount = finiteNumber(tolerance.value) ?? 0;
    const request: CleaningRequest =
      kind === 'round'
        ? {
            operation: kind,
            step: finiteNumber(step.value) ?? 0.1,
            values: [...values.querySelectorAll<HTMLInputElement>('input:checked')].map(
              (box) => box.value as (typeof ROUNDED_VALUES)[number],
            ),
            scope: where,
          }
        : kind === 'merge'
          ? { operation: kind, colorTolerance: amount, scope: where }
          : { operation: kind, tolerance: amount, scope: where };
    // Only the latest search not discarded, while its document stands, shows its candidates.
    const ticket = searches;
    searching = document;
    void worker.ask({ kind: 'candidates', text: host.text()!, request }).then((answer) => {
      worker.stop();
      searching = null;
      if (ticket !== searches) return;
      if (host.document() !== document) {
        status.textContent = 'The document changed; find the candidates again.';
        return;
      }
      if (!answer.candidates) {
        status.textContent = answer.error ?? '';
        return;
      }
      candidates = [...answer.candidates];
      found = request;
      source = document;
      status.textContent = `${candidates.length} candidate${candidates.length === 1 ? '' : 's'} · ${Math.round(answer.milliseconds ?? 0)} ms. ${STALE}`;
      showCandidates();
    });
  };
  find.addEventListener('click', () => search());

  const showCandidates = () => {
    host.mark(candidates.map((c) => c.pointer));
    const table = make('table', '', { class: 'course-form-changes' });
    // Each candidate is chosen unless its move is measured at points alone (its plan changes) or it changes a value a
    // candidate chosen before it changes (two near Positions each taking the other's): K chooses those.
    const chosen: CleaningCandidate[] = [];
    candidates.forEach((candidate, i) => {
      const row = make('tr');
      const box = make('input', '', { type: 'checkbox', 'data-candidate': String(i) });
      box.checked = candidate.exact && applyCleaning(source!, [...chosen, candidate]).ok;
      if (box.checked) chosen.push(candidate);
      const where = make('button', candidate.description, { type: 'button', class: 'link' });
      where.addEventListener('click', () => host.select(candidate.pointer));
      const moves = Number.isFinite(candidate.shift)
        ? !candidate.exact
          ? `the plan changes: driving changes by at least ${candidate.shift.toFixed(3)} m`
          : candidate.shift === 0
            ? 'no change to driving'
            : `driving changes: ${candidate.shift.toFixed(3)} m`
        : 'does not resolve';
      const cell = make('td');
      cell.append(box);
      const description = make('td');
      description.append(where);
      row.append(cell, description, make('td', moves));
      table.append(row);
    });
    const preview = make('button', 'Preview chosen', { type: 'button' }),
      apply = make('button', 'Apply chosen', { type: 'button' }),
      drop = make('button', 'Clear', { type: 'button' });
    const summary = make('div', '', { class: 'hint' });
    // Candidates found within a tolerance are applied together only within it.
    const within = () => (found && 'tolerance' in found ? found.tolerance : null);
    preview.addEventListener('click', () => {
      const document = host.document();
      if (!document || document !== source) return;
      const result = applyCleaning(document, checked(), within());
      if (!result.ok) {
        host.preview(null);
        summary.textContent = `Not applicable together: ${result.reason}.`;
        return;
      }
      host.preview(result);
      summary.textContent = `Shift ${result.exact ? '' : 'at least '}${result.shift.toFixed(3)} m · ${result.sections
        .map(
          (s) =>
            `${s.id}: centreline ${s.centreline.toFixed(3)} m, length ${s.length >= 0 ? '+' : ''}${s.length.toFixed(3)} m`,
        )
        .join(' · ')}`;
    });
    apply.addEventListener('click', () => {
      const document = host.document(),
        chosen = checked();
      if (!document || document !== source || !found || !chosen.length) return;
      const result = applyCleaning(document, chosen, within());
      if (!result.ok) {
        summary.textContent = `Not applied: ${result.reason}.`;
        return;
      }
      const label = `${OPERATIONS[found.operation]}: ${chosen.length}`;
      discard();
      host.commit(result.document, label);
    });
    drop.addEventListener('click', () => {
      discard();
      status.textContent = '';
    });
    list.replaceChildren(table, preview, ...(host.editable() ? [apply] : []), drop, summary);
  };

  /** What is written alike: colours with their uses, reference groups and absolute values. */
  // What is written alike is read in a worker of its own once for each document, while the panel is open.
  const alikeWorker = createCourseSearch();
  let grouped: Json | null = null;
  const showGroups = () => {
    const document = host.document();
    if (!document || !panel.open || document === grouped) return;
    grouped = document;
    groups.replaceChildren(make('p', 'Reading what is written alike…', { class: 'hint' }));
    void alikeWorker.ask({ kind: 'same', text: host.text()! }).then((answer) => {
      alikeWorker.stop();
      if (grouped !== document) return;
      if (answer.groups) showAlike(answer.groups);
      else groups.replaceChildren(make('p', answer.error ?? '', { class: 'hint' }));
    });
  };
  const showAlike = (alike: NonNullable<SearchAnswer['groups']>) => {
    const colours = make('div');
    for (const { color, count } of alike.colors) {
      const swatch = make('span', '', {
        class: 'swatch',
        title: `RGB555 ${color}`,
        style: `background:${stripColor(color)}`,
      });
      colours.append(swatch, ` ${color} ×${count}  `);
    }
    groups.replaceChildren(
      make('h4', 'Written alike'),
      colours,
      make(
        'div',
        `References: ${alike.references.map((r) => `${r.boundary} ${r.offset >= 0 ? '+' : ''}${r.offset} ×${r.count}`).join(', ')}`,
      ),
      make('div', `Absolute laterals: ${alike.absolutes.map((a) => `${a.value} ×${a.count}`).join(', ')}`),
    );
  };
  panel.addEventListener('toggle', showGroups);
  /**
   * Show a finding's candidate alone and checked, with the operation, scope (the whole course) and amount it was found
   * with; a proposal is measured first. "Find candidates" then searches as chosen.
   */
  const show = (
    kind: keyof typeof OPERATIONS,
    candidate: CleaningCandidate | CleaningProposal,
    document: Json,
    amount: number,
  ) => {
    panel.open = true;
    operation.value = kind;
    scope.value = 'course';
    showParameters();
    (kind === 'round' ? step : tolerance).value = String(amount);
    if (kind === 'round') for (const box of values.querySelectorAll<HTMLInputElement>('input')) box.checked = true;
    discard();
    if (host.document() !== document) {
      status.textContent = 'The document changed; find the candidates again.';
      return;
    }
    const request: CleaningRequest =
      kind === 'round'
        ? { operation: kind, step: amount, values: ROUNDED_VALUES, scope: {} }
        : kind === 'merge'
          ? { operation: kind, colorTolerance: amount, scope: {} }
          : { operation: kind, tolerance: amount, scope: {} };
    const shown = (measured: CleaningCandidate) => {
      candidates = [measured];
      found = request;
      source = document;
      status.textContent = `The finding's candidate. ${STALE}`;
      showCandidates();
    };
    if ('shift' in candidate) return shown(candidate);
    // A proposal (a value off the step) is measured in the worker: reading its Section twice takes over 0.1 s.
    status.textContent = 'Measuring…';
    const ticket = searches;
    searching = document;
    void worker.ask({ kind: 'shifts', text: host.text()!, proposals: [candidate] }).then((answer) => {
      worker.stop();
      searching = null;
      if (ticket !== searches) return;
      if (host.document() !== document) {
        status.textContent = 'The document changed; find the candidates again.';
        return;
      }
      if (answer.candidates?.[0]) shown(answer.candidates[0]);
      else status.textContent = answer.error ?? '';
    });
  };

  panel.append(
    make('summary', 'Clean'),
    field('Operation', operation),
    ' ',
    field('Scope', scope),
    ' ',
    stepField,
    ' ',
    toleranceField,
    make('br'),
    values,
    find,
    status,
    list,
    groups,
  );
  /**
   * Follow the host's state: a document other than the candidates' discards them (a selection change keeps them), and
   * what is written alike is shown again.
   */
  const refresh = () => {
    // A search under way for a document that has changed stops at once.
    if ((source !== null && host.document() !== source) || (searching !== null && host.document() !== searching)) {
      worker.stop();
      searching = null;
      discard();
      status.textContent = 'The document changed; find the candidates again.';
    }
    showGroups();
  };
  return { element: panel, show, refresh };
}
