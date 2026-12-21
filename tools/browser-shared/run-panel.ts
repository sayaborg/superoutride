import type { EditorContext } from './editor-context.js';
import type { OfferedRun } from './compile-protocol.js';
import { make, offer } from './dom.js';
import { createGameRunner, runProducts } from './game-run.js';
import { runParameters, SESSION_NAMES } from '../../src/race/run-address.js';

/**
 * The one Run of the editing pages, the course editor's and the workbench's: run `course` on this compile in a new tab
 * of the game page (`createGameRunner`, `dev=1`, `workbench=<commit>`). It offers the runs the compile planned on the
 * course (`OfferedRun`), each in the vehicles its class offers; a class of one vehicle leaves none to choose. While the
 * measurements are stale it offers each class once, as a trial (`trialPlan`). Later edits do not reach an open game.
 * The page calls `update` when its course changes.
 */
export function createRunPanel(context: EditorContext, course: () => string | null) {
  const run = make('select');
  const vehicle = make('select');
  const go = make('button', 'Run', { type: 'button' });
  const note = make('span', '', { role: 'status', class: 'hint' });
  const label = make('label', 'Vehicle ');
  label.append(vehicle);
  const element = make('div', '', { class: 'course-run' });
  element.append(run, ' ', label, ' ', go, ' ', note);
  // The runs offered, and the chosen one's vehicles, each at its option's place.
  let runs: readonly OfferedRun[] = [];
  let vehicles: readonly string[] = [];
  const offerVehicles = () => {
    const chosen = vehicles[vehicle.selectedIndex];
    vehicles = runs[run.selectedIndex]?.vehicles ?? [];
    offer(vehicle, vehicles, chosen === undefined ? 0 : vehicles.indexOf(chosen));
    label.hidden = vehicles.length < 2;
  };
  const update = () => {
    const current = runProducts(context.compile());
    const chosen = runs[run.selectedIndex];
    runs = (current?.compiled.runs ?? []).filter(
      ({ courseId, session }) => courseId === course() && (current!.measured || session === 'RACE'),
    );
    offer(
      run,
      runs.map(
        ({ seriesId, classId, session }) =>
          `${current!.measured ? SESSION_NAMES[session] : 'TRIAL'} ${seriesId}/${classId}`,
      ),
      runs.findIndex(
        (r) => r.seriesId === chosen?.seriesId && r.classId === chosen.classId && r.session === chosen.session,
      ),
    );
    offerVehicles();
    go.disabled = runs.length === 0;
    note.textContent = !current
      ? context.compile().status === 'running'
        ? 'Compiling…'
        : 'The compile failed: fix its diagnostics to run.'
      : current.measured
        ? 'Opens the game in a new tab with this compile; later edits do not reach it.'
        : 'Measurements are stale: a trial, the player alone without a time limit.';
  };
  run.addEventListener('change', offerVehicles);
  context.subscribe(update);
  update();
  const runGame = createGameRunner(context.commit, context.holdDelivery);
  go.addEventListener('click', () => {
    const current = runProducts(context.compile()),
      chosen = runs[run.selectedIndex],
      vehicleId = vehicles[vehicle.selectedIndex];
    if (!current || !chosen || !vehicleId) return;
    const place = runParameters({ ...chosen, vehicleId, trial: !current.measured });
    if (!runGame(place, current.compiled)) note.textContent = 'The browser blocked the new tab: allow pop-ups.';
  });
  return { element, update };
}
