import type { TextLayer } from '../view/text-layer.js';
import { createMenu, type Menu, type MenuDefinition, type MenuLine } from './menu.js';
import { formatRaceTime } from './race-time.js';
import type { RunResult } from './run-result.js';
import { ornatePalette, TEXT_PALETTES } from '../image/text-tiles.js';
import type { SoftwareSurface } from '../view/software-surface.js';
import type { MenuResponse, Screen } from './screen-host.js';
import type { MenuCommand } from '../input/menu-input.js';

/** The run screen's states besides running: manual PAUSE, and finished after GOAL or GAME OVER. */
export interface RunFacts {
  readonly paused: boolean;
  /** The current run reached RESULT. */
  readonly finished: boolean;
}

/**
 * The run screen's one state: running, paused or finished. The run is live, driven and heard, only while neither fact
 * holds; PAUSE alone stops the race, which goes on under RESULT. Every change is reported to `observe`.
 */
export function createRunScreenState(observe: (facts: RunFacts) => void) {
  let paused = false,
    finished = false,
    stop: object | null = null;
  const state = {
    get paused() {
      return paused;
    },
    get finished() {
      return finished;
    },
    get live() {
      return stop === null;
    },
    /** The hold the run's menu stands for, by which what lasts as long as it does: another each time; null while live. */
    get stop() {
      return stop;
    },
    setPaused(value: boolean) {
      update(value, finished);
    },
    finish() {
      update(paused, true);
    },
    /** A rebuilt run: clear `paused` and `finished`. */
    restart() {
      update(false, false);
    },
  };
  function update(nextPaused: boolean, nextFinished: boolean) {
    if (nextPaused === paused && nextFinished === finished) return;
    paused = nextPaused;
    finished = nextFinished;
    stop = paused || finished ? {} : null;
    observe(state);
  }
  return state;
}
export type RunScreenState = ReturnType<typeof createRunScreenState>;

/** A run's step and frame: the frame draws the scene, then its HUD is written, then it presents after the text. */
export interface RunFrame {
  tick(): void;
  /** Draw the scene, at half brightness when `dim`, under a logical layer left unwritten for the HUD and menus. */
  draw(dim: boolean): { writeHud(text: TextLayer, menu: boolean): void; present(): void };
  /** The ended run's result. */
  result(): RunResult;
}

/** What the PAUSE menu and RESULT lead to; RESUME and BACK on the PAUSE menu resume the run. */
export interface RunScreenActions {
  /** Assemble the same request again, with a new seed. */
  retry(): void;
  /** SELECT VEHICLE with the run's selection. */
  changeVehicle(): void;
  /** The run's first selection screen with its selection. */
  select(): void;
  title(): void;
}

/** RESULT's lines: the rank when there were rivals, race time and a circuit's best lap. */
function resultLines(result: RunResult): readonly MenuLine[] {
  return [
    ...(result.standing
      ? [
          [
            {
              text: `RANK ${result.standing.rank}/${result.standing.count}`,
              palette: ornatePalette('ornateLarge', 'SUNSET'),
              font: 'ornateLarge' as const,
            },
          ],
        ]
      : []),
    `TIME ${formatRaceTime(result.raceSeconds)}`,
    ...(result.bestLapSeconds === null
      ? []
      : [[{ text: `BEST LAP ${formatRaceTime(result.bestLapSeconds)}`, palette: TEXT_PALETTES.WHITE }]]),
  ];
}

/** RESULT: the outcome as its title, over the result. */
function resultMenu(run: RunFrame, actions: RunScreenActions): MenuDefinition {
  const result = run.result(),
    lines = resultLines(result);
  const items = Object.freeze([
    { label: 'RETRY', confirm: () => actions.retry() },
    { label: 'CHANGE VEHICLE', confirm: () => actions.changeVehicle() },
    { label: 'SELECT', confirm: () => actions.select() },
    { label: 'TITLE', confirm: () => actions.title() },
  ]);
  return {
    title: result.outcome,
    titlePalette: ornatePalette('ornateLarge', result.outcome === 'GAME OVER' ? 'RED' : 'SUNSET'),
    titleFont: 'ornateLarge',
    lines: () => lines,
    items: () => items,
  };
}

/**
 * The run screen: the race advances unless paused, and every frame draws the scene. While paused, the PAUSE menu
 * (RESUME / RETRY / QUIT) is drawn over the stopped frame, dimmed to half brightness, and takes the menu commands;
 * PAUSE and BACK resume, and QUIT leaves the run for TITLE. Once finished, RESULT is drawn over the dimmed
 * scene, which goes on (K, 2026-12-31: the flag girl keeps waving), and takes the menu commands.
 */
export function createRunScreen(
  state: RunScreenState,
  run: RunFrame,
  frame: SoftwareSurface,
  text: TextLayer,
  actions: RunScreenActions,
): Screen {
  const resume = () => state.setPaused(false);
  const pauseItems = Object.freeze([
    { label: 'RESUME', confirm: resume },
    { label: 'RETRY', confirm: () => actions.retry() },
    { label: 'QUIT', confirm: () => actions.title() },
  ]);
  // The menu over the scene, RESULT's once finished, else PAUSE's: it goes, and its choice with it, when the
  // stop it stands for ends.
  let held: { readonly stop: object | null; readonly menu: Menu } | null = null;
  const current = () => {
    if (held?.stop !== state.stop) {
      const menu = state.finished
        ? resultMenu(run, actions)
        : { title: 'PAUSED', items: () => pauseItems, back: resume };
      held = { stop: state.stop, menu: createMenu(menu) };
    }
    return held.menu;
  };
  return {
    get live() {
      return state.live;
    },
    tick() {
      if (!state.paused) run.tick();
    },
    /** PAUSE opening the PAUSE menu confirms, and PAUSE closing it goes back; the menus say what theirs did. */
    command(command: MenuCommand): MenuResponse | null {
      if (state.finished) return current().command(command);
      if (command === 'PAUSE') {
        state.setPaused(!state.paused);
        return state.paused ? 'confirm' : 'back';
      }
      return state.paused ? current().command(command) : null;
    },
    render() {
      // The PAUSE menu and RESULT sit over the scene at half brightness; the scene is drawn anew each frame, so
      // the halving never compounds, and the text layer, the HUD included, stays at full brightness.
      const drawn = run.draw(!state.live);
      text.clear();
      drawn.writeHud(text, !state.live);
      if (!state.live) current().write(text);
      text.draw(frame);
      drawn.present();
    },
  };
}
