import { SIM_DT } from '../race/fixed-step.js';
import type { TextLayer } from '../view/text-layer.js';
import type { DevStatus } from './dev-page.js';
import { createLoadFailedScreen } from './loading-screen.js';
import type { createMenuMusic } from './menu-music.js';
import { createPreRaceScreen, preRaceCardOf } from './prerace-screen.js';
import { assemblePlayedRun, type Run, type RunPage } from './run-assembly.js';
import { createPageRun } from './run-owner.js';
import type { RunRequest } from './run-request.js';
import { createRunScreen, createRunScreenState } from './run-screen.js';
import { TRANSITION_STEPS, type createScreenHost } from './screen-host.js';
import type { createSelectionFlow } from './selection-flow.js';

/**
 * The page's played runs, one at a time, from request to end: the PRE-RACE card stands while a run loads, then the run
 * screen shows it, whose menu starts another or returns to the `selection`.
 */
export function createPlayedRuns(
  page: RunPage,
  view: {
    readonly host: Pick<ReturnType<typeof createScreenHost>, 'show' | 'cut' | 'refresh'>;
    readonly text: TextLayer;
    readonly menuMusic: ReturnType<typeof createMenuMusic>;
    /** DEV's status line; null without DEV. */
    readonly status: DevStatus | null;
    readonly selection: () => ReturnType<typeof createSelectionFlow>;
  },
) {
  const { shell } = page,
    { host, text, menuMusic, status, selection } = view;
  const present = () => shell.present();
  const pageRun = createPageRun<Run>();
  const toTitle = () => selection().title();
  // Leaving a run for a selection screen ends it.
  const leave = (show: () => void) => {
    pageRun.end();
    show();
  };

  /** Show LOAD FAILED, whose RETRY does `retry` and BACK `back`; the reason goes to the console and DEV's status. */
  const fail = (error: unknown, retry: () => void, back: () => void = toTitle) => {
    console.error('Course could not start', error);
    status?.failed(error, retry);
    host.show(
      createLoadFailedScreen(shell.framebuffer, text, present, {
        retry,
        back() {
          status?.clear();
          back();
        },
      }),
    );
  };

  /**
   * Load the run `next` and show it once its PRE-RACE card has stood its time. `back` leaves LOAD FAILED, to the screen
   * that requested the run. A `direct` run's card leaves once it is loaded, without black between.
   */
  const request = async (next: RunRequest, back = toTitle, direct = false): Promise<void> => {
    const again = () => void request(next, back);
    const state = createRunScreenState(() => host.refresh());
    let card: ReturnType<typeof createPreRaceScreen>;
    let stood = () => {};
    const standing = new Promise<void>((resolve) => (stood = resolve));
    await pageRun.request(
      () => {
        status?.loading();
        card = createPreRaceScreen(
          shell.framebuffer,
          text,
          present,
          preRaceCardOf(next, page.series, page.courses),
          () => stood(),
        );
        host.show(card.screen);
        shell.playRecording('effects/prerace', 'effects');
        return assemblePlayedRun(page, next, state, {
          progress: (fraction) => card.progress(fraction),
          prepared: (facts) => card.facts(facts),
        });
      },
      async (run) => {
        card.loaded();
        if (!direct) await standing;
        status?.clear();
        // The title track fades out over the black transition into READY.
        menuMusic.fadeOut(TRANSITION_STEPS * SIM_DT);
        const screen = createRunScreen(state, run, shell.framebuffer, text, {
          retry: again,
          changeVehicle: () => leave(() => selection().vehicle(next)),
          select: () => leave(() => selection().select(next)),
          title: () => leave(toTitle),
        });
        if (direct) host.cut(screen);
        else host.show(screen);
      },
      (error) => fail(error, again, back),
    );
  };
  return Object.freeze({ request, fail });
}
