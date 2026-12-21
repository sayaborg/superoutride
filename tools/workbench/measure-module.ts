import type { CompileState, EditorContext, EditorModule } from '../browser-shared/editor-context.js';
import type { MeasureMessage, MeasureRequest } from './measure-protocol.js';
import { make } from '../browser-shared/dom.js';

/** Workers measuring at once: the measurement tool's four, fewer on a smaller machine. */
const WORKERS = Math.max(1, Math.min(4, navigator.hardwareConcurrency || 1));

/**
 * The measured products: which are stale, and measuring them with the measurement tool's implementation, off the
 * page's thread, for this build only. The results are preview measurements: used while current, never saved, never a
 * step of the history. Only `npm run measure` writes the saved products.
 */
export const measureModule: EditorModule = {
  id: 'measure',
  title: 'Measure',
  mount(element: HTMLElement, context: EditorContext) {
    const summary = make('p', 'Measurements are checked after each compile.');
    const stale = make('ul');
    const measure = make('button', 'Measure stale', { type: 'button' });
    const everything = make('button', 'Measure everything', { type: 'button' });
    const cancel = make('button', 'Cancel', { type: 'button', disabled: '' });
    const progress = make('p', '', { role: 'status', class: 'measure-progress' });
    const report = make('pre', '', { class: 'diff' });
    report.hidden = true;
    // Which measurements the build uses, always shown.
    const source = make('p', '', { class: 'measure-source' });
    element.append(
      make('h2', 'Measured products'),
      source,
      summary,
      stale,
      measure,
      ' ',
      everything,
      ' ',
      cancel,
      progress,
      report,
    );

    // One coordinator at a time, run or check; every one ends through `end`: its last answer, an error it answers, its
    // worker failing (it cannot load, it stops, a message cannot be read) or a cancel.
    let coordinator: { readonly worker: Worker; readonly run: boolean } | null = null;
    const start = (run: boolean, all: boolean, onMessage: (message: MeasureMessage) => void) => {
      coordinator?.worker.terminate();
      // Found from the build root (the page is `tools/workbench/workbench.html` in it), as the frame finds its worker.
      const worker = new Worker(new URL('../../tools/workbench/measure-worker.js', location.href), { type: 'module' });
      coordinator = { worker, run };
      const current = () => coordinator?.worker === worker;
      worker.addEventListener('message', ({ data }: MessageEvent<MeasureMessage>) => {
        if (current()) onMessage(data);
      });
      const failed = (message: string) => {
        if (current()) onMessage({ type: 'error', message: `the measurement worker failed: ${message}` });
      };
      worker.addEventListener('error', (event) => failed(event.message || 'it could not run'));
      worker.addEventListener('messageerror', () => failed('a message could not be read'));
      worker.postMessage({
        role: 'coordinator',
        root: context.root,
        // Preview measurements count as measured: only what they do not cover is stale.
        changes: [...context.changes(), ...context.preview()],
        everything: all,
        run,
        workers: WORKERS,
      } satisfies MeasureRequest);
    };
    const end = (text: string) => {
      coordinator?.worker.terminate();
      coordinator = null;
      measure.disabled = everything.disabled = false;
      cancel.disabled = true;
      progress.textContent = text;
      draw();
    };

    // What is stale is the plan of one compile: the one a measurement runs, while it runs, else the current compile's,
    // asked once for each compile that only measurements fail. The heading and the list are drawn from it alone; a plan
    // of an older compile arriving late is not shown, and the current compile is asked about once it ends.
    type Plan = Extract<MeasureMessage, { type: 'plan' }>;
    let plan: { readonly of: CompileState; readonly message: Plan } | null = null,
      asked: CompileState | null = null;
    const draw = () => {
      const state = context.compile();
      const previewed = [...context.preview().keys()];
      source.textContent =
        state.status === 'ok'
          ? state.measurements === 'saved'
            ? 'Using the saved measurements.'
            : `Using preview measurements, not saved: ${previewed.join(', ')}.`
          : state.status === 'failed' && state.unmeasured
            ? `Measurements are stale${previewed.length ? `; preview kept while current: ${previewed.join(', ')}` : ''}.`
            : '';
      const shown = plan && (plan.of === state || coordinator?.run) ? plan.message : null;
      if (!shown) {
        stale.replaceChildren();
        const unmeasured = state.status === 'failed' && !!state.unmeasured;
        summary.textContent =
          state.status === 'ok'
            ? 'Measurements are current.'
            : unmeasured
              ? 'Finding which measurements are stale…'
              : 'Measurements are checked after each compile.';
        if (unmeasured && !coordinator && asked !== state) check(state);
        return;
      }
      const items = shown.jobs.map((job) =>
        make(
          'li',
          `${job.vehicle}: ${[
            ...job.courses.map((course) => `reference times on ${course}`),
            ...(job.loudness ? ['engine loudness'] : []),
          ].join(', ')}`,
        ),
      );
      for (const course of shown.racingLines) items.push(make('li', `${course}: racing lines`));
      for (const path of shown.extra) items.push(make('li', `${path}: owned by nothing measured`));
      stale.replaceChildren(...items);
      summary.textContent = items.length ? `${items.length} stale:` : 'Measurements are current.';
    };
    const check = (state: CompileState) => {
      asked = state;
      start(false, false, (message) => {
        if (message.type === 'plan') {
          plan = { of: state, message };
          end('');
        } else if (message.type === 'error') end(message.message);
      });
    };
    context.subscribe(() => {
      if (context.compile().status !== 'running') draw();
    });

    const run = (all: boolean) => {
      measure.disabled = everything.disabled = true;
      cancel.disabled = false;
      report.hidden = true;
      let jobs = 0;
      progress.textContent = 'Compiling and planning…';
      const of = context.compile();
      start(true, all, (message) => {
        if (message.type === 'plan') {
          plan = { of, message };
          jobs = message.jobs.length;
          draw();
        } else if (message.type === 'progress')
          progress.textContent = `Measuring: ${message.done} of ${jobs} vehicles done · ${message.vehicle}: ${message.phase}`;
        else if (message.type === 'done') {
          // The plan's one change set, removals included, as preview measurements.
          const files = message.files.map(
            ([path, text]) => [path, text === null ? null : new TextEncoder().encode(text)] as const,
          );
          report.textContent = JSON.stringify(message.report, null, 2);
          report.hidden = !message.report.length;
          end(
            files.length
              ? `Measured in ${message.seconds.toFixed(1)} s for this build only: ${files.length} preview change${files.length === 1 ? '' : 's'}, not saved. The saved measurements come from npm run measure -- generate.`
              : 'Nothing to measure.',
          );
          if (files.length) context.addPreview(files);
        } else end(`Measurement failed: ${message.message}`);
      });
    };
    measure.addEventListener('click', () => run(false));
    everything.addEventListener('click', () => run(true));
    cancel.addEventListener('click', () => end('Measurement cancelled.'));
  },
};
