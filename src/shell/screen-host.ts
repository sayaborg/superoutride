import { createFrameLoop } from './frame-loop.js';
import type { MenuCommand, InputRoute } from '../input/menu-input.js';
import type { TilePicture } from '../image/tile-picture.js';
import { THINNING_STEPS } from '../view/line-thinning.js';

/**
 * What a menu command did: confirmed PRESS START (`start`), moved the cursor or changed a value, slid SELECT SERIES to another series, confirmed
 * something, confirmed the choice that starts the run (`entry`), confirmed an item that offers nothing (`deny`), or
 * went back.
 */
export type MenuResponse = 'start' | 'move' | 'slide' | 'confirm' | 'entry' | 'deny' | 'back';

/** A screen owns the frame while it is current: it advances one fixed step and draws one frame. */
export interface Screen {
  /** Whether the player's driving input and sound are live on this screen; only a running run is. */
  readonly live: boolean;
  /**
   * Whether a vehicle the player does not drive is driven on this screen, so vehicle sound is live: SELECT VEHICLE's
   * card revving the engine of the vehicle in focus. Absent is false.
   */
  readonly vehicleDriven?: boolean;
  /** One fixed step; it may answer a command it held over a motion, whose sound the host plays as a command's. */
  tick(): MenuResponse | null | void;
  render(): void;
  /** One menu command and what it did; nothing for a command that does nothing. While live only PAUSE arrives. */
  command(command: MenuCommand): MenuResponse | null | void;
  /** The host made another screen current. */
  leave?(): void;
  /**
   * The picture the screen stands on, drawn under everything else it draws: a series' image. Screens that stand
   * on the same picture are one place, between which the host changes at once.
   */
  readonly wallpaper?: TilePicture | null;
  /**
   * Whether a change from this screen goes by line thinning rather than through black: the frame it showed last gives
   * way line by line to the next screen's. LOADING is left so. Absent is false.
   */
  readonly thinsAway?: boolean;
}

/** The devices the host routes: driving input, sound and menu commands, and the sound of what a command did. */
export interface ScreenDevices {
  /** The input route, and whether vehicle sound is live: while a vehicle is driven. */
  setRoute(route: InputRoute, vehicleSound: boolean): void;
  /** Read the devices for this fixed step and return the menu commands since the last call. */
  menuCommands(): MenuCommand[];
  menuSound(response: MenuResponse): void;
  /** The brightness the next frames are presented at, in eighths of full. */
  setBrightness(eighths: number): void;
  /** Hold the frame presented last, which line thinning shows on the lines not yet the next frames'. */
  holdFrame(): void;
  /** The share of lines, 0 to 1, the next frames are presented on; the held frame shows on the rest. */
  setThinning(share: number): void;
}

/** Fixed steps the frame takes to darken to black, and the next screen to brighten from it. */
export const TRANSITION_STEPS = 8;

/**
 * The one owner of the current screen and of whether the page runs. The one frame loop runs while the page is visible
 * and advances and draws the current screen. A change of screen goes through black: the frame darkens to black over
 * `TRANSITION_STEPS` fixed steps, then the next screen brightens from black over as many; meanwhile no screen advances
 * and menu commands are dropped. A change between two screens standing on the same wallpaper, asked for while no
 * transition runs, is immediate: the next frame draws the next screen at full brightness. It owns the input route: driving (driving input and sound live, only PAUSE as a menu
 * command) exactly while the page is visible, no transition runs and the current screen is live, menu while it is
 * visible otherwise, and off while hidden. Vehicle sound is live while a vehicle is driven: while the page is visible,
 * no transition runs and the current screen is live or drives a vehicle; each fixed step reads it again. It alone watches document visibility and page hiding, and reloads a page
 * restored from the back/forward cache. A change from a screen that thins away goes instead by line thinning over
 * `THINNING_STEPS` fixed steps: the next screen is current at once and drawn on a growing share of lines, the frame
 * the screen showed last on the rest; meanwhile too no screen advances and menu commands are dropped. A fixed step
 * delivers its menu commands, then its tick, to the screen current at its start, and none of what remains once a
 * command has changed the screen or begun to: a screen left or being left receives nothing more.
 */
export function createScreenHost(
  target: Window,
  visibilityDocument: Document,
  devices: ScreenDevices,
  initial: Screen,
) {
  // The page starts from black. `next` is the screen a transition darkens toward; `brightness` is in eighths; `thinning`
  // counts a line thinning's steps.
  let screen = initial,
    next: Screen | null = null,
    brightness = 0,
    thinning: number | null = null,
    hidden = visibilityDocument.hidden,
    route: InputRoute | null = null,
    vehicleSound: boolean | null = null;
  const steady = () => next === null && brightness === TRANSITION_STEPS && thinning === null;
  // Each start begins a new frame clock, so stopped real time never enters the simulation. Each step first delivers
  // the menu commands to the current screen.
  const loop = createFrameLoop(
    () => {
      const commands = devices.menuCommands();
      if (!steady()) {
        // A transition: thin the lines over to the current screen, darken toward the next screen, which is made current
        // at black, or brighten the current one.
        if (thinning !== null) {
          if (++thinning === THINNING_STEPS) thinning = null;
        } else if (next === null) brightness++;
        else if (brightness === 0 || --brightness === 0) {
          screen.leave?.();
          [screen, next] = [next, null];
        }
        update();
        return;
      }
      // The step belongs to the screen current at its start, and ends for it once it changes or begins to change: what
      // remains of the step reaches no screen. The one place a menu command's sound is decided: from what the screen
      // says the command did.
      const owner = screen;
      const owns = () => screen === owner && steady();
      for (const command of commands) {
        if (!owns()) break;
        const response = owner.command(command);
        if (response) devices.menuSound(response);
      }
      const held = owns() ? owner.tick() : null;
      if (held) devices.menuSound(held);
      update();
    },
    () => {
      devices.setBrightness(brightness);
      devices.setThinning(thinning === null ? 1 : thinning / THINNING_STEPS);
      screen.render();
    },
  );
  const update = () => {
    if (hidden) loop.stop();
    else loop.start();
    const next: InputRoute = hidden ? 'off' : steady() && screen.live ? 'driving' : 'menu';
    const sound = !hidden && steady() && (screen.live || screen.vehicleDriven === true);
    if (next === route && sound === vehicleSound) return;
    route = next;
    vehicleSound = sound;
    devices.setRoute(route, vehicleSound);
  };
  visibilityDocument.addEventListener('visibilitychange', () => {
    hidden = visibilityDocument.hidden;
    update();
  });
  target.addEventListener('pagehide', () => {
    hidden = true;
    update();
  });
  target.addEventListener('pageshow', (event) => {
    if (event.persisted) target.location.reload();
  });
  /** Make `target` the current screen at once, at full brightness. */
  const cut = (target: Screen) => {
    if (target !== screen) screen.leave?.();
    [screen, next, brightness, thinning] = [target, null, TRANSITION_STEPS, null];
    update();
  };
  update();
  return Object.freeze({
    get screen() {
      return screen;
    },
    get live() {
      return route === 'driving';
    },
    /**
     * Make `target` the current screen through black, by line thinning from a screen that thins away, or at once when
     * it stands on the current screen's wallpaper; the last two only while no transition runs. The screen it replaces
     * is told it was left. A later request during the transition replaces
     * its target; one for the current screen while darkening brightens it again.
     */
    show(target: Screen) {
      if (steady() && target.wallpaper && target.wallpaper === screen.wallpaper) return cut(target);
      if (steady() && screen.thinsAway && target !== screen) {
        devices.holdFrame();
        screen.leave?.();
        [screen, thinning] = [target, 0];
        return update();
      }
      next = target === screen ? null : target;
      update();
    },
    /** Make `target` the current screen at once, at full brightness: a run the URL starts directly. */
    cut,

    /** The current screen's `live` may have changed. */
    refresh: update,
  });
}
