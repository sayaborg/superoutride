import type { createAudioLifecycle, AudioTimingSource } from './audio-lifecycle.js';
import {
  createLogicalFrame,
  createSceneFrame,
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  pixelCentre,
  sceneFineness,
} from '../view/display-scale.js';
import { expandRgb555Pixels, scaleRgb555Pixels } from '../image/rgb555.js';
import { UNWRITTEN, type SoftwareSurface } from '../view/software-surface.js';
import { thinLines } from '../view/line-thinning.js';
import { InputManager } from '../input/input-manager.js';
import { TouchPointers } from '../input/touch-pointers.js';
import { GamepadReading } from '../input/gamepads.js';
import { MenuInput, type MenuCommand, type InputRoute } from '../input/menu-input.js';
import type { MenuResponse } from './screen-host.js';
import { createCornerButtons } from './corner-buttons.js';
import { mustGet } from './dom.js';
import { createTouchIndicators } from './touch-indicators.js';
import type { CompetitorObservation } from '../race/competitor-observation.js';
import type { Resolution, VolumeName } from './player-record.js';
import type { RecordingHandle } from './recording-player.js';
import type { PlaybackOptions } from '../audio/recording-playback.js';
import type { SoundBus } from '../audio/sound-graph.js';
import type { EffectRecording, ImpactRecording } from '../audio/recordings.js';

/**
 * The page's display and input, which stand before its audio: the frame is presented and the input routed as soon as the
 * text tiles are read ([Browser](../../docs/browser.md#display-and-scheduling)).
 */
export interface BrowserDevices {
  /**
   * The logical layer, 320×240: text, HUD, menus and cards. A pixel left `UNWRITTEN` shows the scene layer's beneath.
   */
  readonly framebuffer: SoftwareSurface;
  /** The scene layer at the display's fineness, which a scene is drawn into; made anew when that changes. */
  sceneLayer(): SoftwareSurface;
  readonly inputManager: InputManager;
  /**
   * Follow the player's RESOLUTION setting, read through `setting` as each frame is presented; until then ARCADE. A
   * change takes effect from the next frame.
   */
  followResolution(setting: () => Resolution): void;
  /**
   * Compose the two layers per display pixel, the logical layer's where it is written, the scene layer's elsewhere;
   * present that to the canvas at the current brightness and line thinning; update the touch indicators, then draw
   * `overlay` (DEV only) on top in logical pixels.
   */
  present(overlay?: (ctx: CanvasRenderingContext2D) => void): void;
  /** The brightness frames are presented at, in eighths: the screen host's black transition sets it. */
  setBrightness(eighths: number): void;
  /** Hold the frame presented last for line thinning: the screen host's change from a screen that thins away. */
  holdFrame(): void;
  /** The share of lines frames are presented on, the held frame on the rest: the screen host's line thinning sets it. */
  setThinning(share: number): void;
  /**
   * The one procedure that routes devices, called by the screen host when the route changes: driving input is live only
   * while driving and vehicle sound while a vehicle is driven; menu commands follow the route.
   */
  setRoute(route: InputRoute, vehicleSound: boolean): void;
  /** Read the devices for a fixed step and return the menu commands since the last call. */
  menuCommands(): MenuCommand[];
  /**
   * Play what a menu command did: `menu-move`, `series-slide`, `menu-confirm`, `menu-entry`, `menu-deny` or `menu-back`;
   * silent until the audio has joined.
   */
  menuSound(response: MenuResponse): void;
  /**
   * Called within a user gesture outside driving: prepare sound so runs sound from their start, once the audio has
   * joined, and request fullscreen; a refusal is ignored.
   */
  activate(): void;
  /**
   * Join the page's audio, assembled once its catalogs are read: it takes the route the screen host last set at once,
   * and menu sounds and activation reach it from then. It joins once.
   */
  joinAudio(audio: PageAudio): BrowserDrivingShell;
}

/** The page's audio lifetime, its one owner of sound. */
export type PageAudio = ReturnType<typeof createAudioLifecycle>;

/** The page's browser devices with its audio joined. */
export interface BrowserDrivingShell extends Omit<BrowserDevices, 'joinAudio'> {
  /** The run's vehicles for the audio scene. */
  updateAudio(player: CompetitorObservation, rivals: readonly CompetitorObservation[]): void;
  /** Set a volume in percent: the player record keeps it and the sound follows at once. */
  setVolume(name: VolumeName, percent: number): void;
  /** A player contact that began: its counterpart's impact at a volume from its work (J). */
  playImpact(counterpart: ImpactRecording, work: number): void;
  /** Play the delivered recording `id` on `bus`; it sounds once decoded. */
  playRecording(id: string, bus: SoundBus, options?: Omit<PlaybackOptions, 'from'>): RecordingHandle;
  /** DEV only: the audio timing HUD's source. */
  readonly audioTiming: AudioTimingSource;
}

/** The effect each menu response sounds. */
const MENU_SOUNDS: Readonly<Record<MenuResponse, EffectRecording>> = Object.freeze({
  start: 'press-start',
  move: 'menu-move',
  slide: 'series-slide',
  confirm: 'menu-confirm',
  entry: 'menu-entry',
  deny: 'menu-deny',
  back: 'menu-back',
});

/**
 * The page's browser devices: display and input, and audio once it joins. They outlive every screen and run and hold no
 * run. They supply the player's input only; the race owns every competitor's mechanics.
 */
export function createBrowserDevices(): BrowserDevices {
  const canvas = mustGet<HTMLCanvasElement>('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('2D canvas context unavailable');
  const framebuffer = createLogicalFrame();
  let resolution = (): Resolution => 'ARCADE';
  // The display's frame, 4m × 3m pixels: the scene layer, the composed frame presented and the one held for line
  // thinning, the canvas's pixels, and each display column's and row's logical pixel, its centre's.
  let scene = createSceneFrame(1),
    composed = new Uint16Array(0),
    held = new Uint16Array(0),
    imageData: ImageData,
    presented = new Uint32Array(0),
    columns = new Int32Array(0),
    rows = new Int32Array(0);
  // ARCADE's m is 80; DISPLAY's the greatest whose 4m × 3m fits the canvas as shown in device pixels, never below 80.
  const displayM = () => {
    if (resolution() === 'ARCADE') return LOGICAL_WIDTH / 4;
    const box = canvas.getBoundingClientRect(),
      ratio = window.devicePixelRatio || 1;
    return Math.max(LOGICAL_WIDTH / 4, Math.floor(Math.min((box.width * ratio) / 4, (box.height * ratio) / 3)));
  };
  const fit = () => {
    const m = displayM();
    if (scene.width === 4 * m) return;
    scene = createSceneFrame(m);
    const k = sceneFineness(scene),
      { width, height } = scene;
    canvas.width = width;
    canvas.height = height;
    ctx.imageSmoothingEnabled = false;
    imageData = ctx.createImageData(width, height);
    presented = new Uint32Array(imageData.data.buffer);
    composed = new Uint16Array(width * height);
    held = new Uint16Array(width * height);
    columns = Int32Array.from({ length: width }, (_, x) => Math.floor(pixelCentre(x, k)));
    rows = Int32Array.from({ length: height }, (_, y) => Math.floor(pixelCentre(y, k)));
  };
  fit();
  // The page's one touch pointer reader; the whole viewport is the touch area.
  const pointers = new TouchPointers(window);
  const touchArea = () => ({ left: 0, top: 0, width: window.innerWidth, height: window.innerHeight });
  // The page's one gamepad reader, read once per fixed step as the step's menu commands are taken.
  const gamepads = new GamepadReading(window);
  const inputManager = new InputManager(window, pointers, gamepads, touchArea);
  const menuInput = new MenuInput(window, pointers, gamepads, touchArea);
  const corners = createCornerButtons(document, (command) => menuInput.press(command));
  pointers.subscribe({ begin: () => corners.touched(), move: () => {}, end: () => {} });
  const touchIndicators = createTouchIndicators(document);
  // The audio once it joins, and the route the host last set, which it takes when it joins.
  let audio: PageAudio | null = null;
  let route: InputRoute = 'off',
    vehicleSound = false;
  let brightness = 8,
    thinning = 1;
  const shown: Omit<BrowserDevices, 'joinAudio'> = {
    followResolution(setting): void {
      resolution = setting;
    },
    setBrightness(eighths): void {
      brightness = eighths;
    },
    holdFrame(): void {
      held.set(composed);
    },
    setThinning(share): void {
      thinning = share;
    },
    setRoute(next, sound): void {
      [route, vehicleSound] = [next, sound];
      inputManager.setSuspended(route !== 'driving');
      audio?.setRoute(route, vehicleSound);
      menuInput.setRoute(route);
      corners.setRoute(route);
    },
    menuCommands() {
      gamepads.read();
      return menuInput.poll();
    },
    menuSound: (response) => void audio?.playRecording(`effects/${MENU_SOUNDS[response]}`, 'effects'),
    activate(): void {
      audio?.enable();
      const page = document.documentElement;
      if (!document.fullscreenElement && page.requestFullscreen) void page.requestFullscreen().catch(() => {});
    },
    framebuffer,
    sceneLayer: () => scene,
    inputManager,
    present(overlay): void {
      // Every screen draws its whole frame anew: the layers are composed afresh each frame, so scaling the composed
      // frame for a transition never compounds. It is expanded to the canvas's RGBA once per presented frame.
      const { width, height } = scene,
        logical = framebuffer.pixels,
        below = scene.pixels;
      for (let y = 0, i = 0; y < height; y++) {
        const row = rows[y]! * LOGICAL_WIDTH;
        for (let x = 0; x < width; x++, i++) {
          const pixel = logical[row + columns[x]!]!;
          composed[i] = pixel === UNWRITTEN ? below[i]! : pixel;
        }
      }
      scaleRgb555Pixels(composed, brightness);
      if (thinning < 1) thinLines(composed, held, width, height, thinning, sceneFineness(scene));
      expandRgb555Pixels(composed, presented);
      ctx.putImageData(imageData, 0, 0);
      touchIndicators.update(inputManager.touch);
      if (overlay) {
        ctx.setTransform(width / LOGICAL_WIDTH, 0, 0, height / LOGICAL_HEIGHT, 0, 0);
        overlay(ctx);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      // A change of resolution or of the display's size takes effect from the next frame.
      fit();
    },
  };
  return Object.freeze({
    ...shown,
    joinAudio(joined: PageAudio): BrowserDrivingShell {
      if (audio) throw new Error("The page's audio has already joined");
      audio = joined;
      audio.setRoute(route, vehicleSound);
      const shell: BrowserDrivingShell = {
        ...shown,
        setVolume: (name, percent) => joined.setVolume(name, percent),
        playRecording: (id, bus, options) => joined.playRecording(id, bus, options),
        playImpact: (counterpart, work) => joined.playImpact(counterpart, work),
        updateAudio: (player, rivals) => joined.update(player, rivals),
        audioTiming: joined.timing,
      };
      return Object.freeze(shell);
    },
  });
}
