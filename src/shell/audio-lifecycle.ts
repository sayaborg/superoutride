import { mountSoundControls } from './controls/sound-controls.js';
import { createAudioScene, type AudioPose } from '../audio/audio-scene.js';
import type { EngineSoundCatalog } from '../audio/engine-sound-document.js';
import { compileVehicleEngineSound, type VehicleEngineSound } from '../audio/vehicle-engine-sound.js';
import { resolveSurfaceSoundRecords, type CompiledSurfaceSounds, type SurfaceSound } from '../audio/surface-sounds.js';
import { SOUND_BUSES, type SoundBus } from '../audio/sound-graph.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import type { CompetitorObservation } from '../race/competitor-observation.js';
import { createVehicleAudioEmitter, readVehicleAudio } from './vehicle-audio.js';
import type { PlayerRecord, VolumeName } from './player-record.js';
import { createRecordingPlayer } from './recording-player.js';
import { EFFECT_RECORDINGS, IMPACT_RECORDINGS, recordingId, type ImpactRecording } from '../audio/recordings.js';
import { impactVolume } from '../audio/impact-acoustics.js';
import { SYNTHESIS_RATE_DOMAIN, supportsSynthesisRate } from '../audio/noise.js';
import type { ProcessingReport } from '../audio/processing-meter.js';
import type { InputRoute } from '../input/menu-input.js';
import type { AudioSettings } from '../audio/audio-settings.js';

/** DEV: what the audio timing HUD reads of the audio lifetime. */
export interface AudioTimingSource {
  /** The current AudioContext, or null before the audio starts or after it fails. */
  context(): AudioContext | null;
  /** Report every worklet's processing to `listener`, including scenes built later; null stops it. */
  measureProcessing(listener: ((report: ProcessingReport) => void) | null): void;
  /** The recordings that could not be decoded, by manifest ID. */
  recordingFailures(): readonly string[];
}

/** The player record's volume that sets a bus's gain; the other buses take the DEV mix values. */
const BUS_VOLUMES: Readonly<Partial<Record<SoundBus, VolumeName>>> = Object.freeze({
  music: 'music',
  effects: 'effects',
});

// Touch activation arrives on release; pointerdown activates only a mouse.
const GESTURE_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const;

type AudioScene = Awaited<ReturnType<typeof createAudioScene>>;

/** An open context and, once its worklets have loaded, the scene built on it. */
interface Graph {
  readonly status: 'open';
  readonly context: AudioContext;
  scene: AudioScene | null;
}

/**
 * The audio's one graph, or why there is none: none asked for yet (`idle`), one that failed (`retry`), a browser or
 * device without the synthesis (`unavailable`), or the page gone (`disposed`).
 */
type AudioState =
  | Graph
  | {
      readonly status: 'idle' | 'retry' | 'unavailable' | 'disposed';
      readonly context?: never;
      readonly scene?: never;
    };

function disposeScene(scene: AudioScene | null): void {
  try {
    scene?.dispose();
  } catch {
    // A node or port fault must not prevent closing the context.
  }
}

/**
 * DOM, permission and failure boundary. Presentation updates fail closed without stopping gameplay.
 *
 * Each competitor's engine sounds its own vehicle's engine sound, from the vehicle catalog, at the gain of its measured
 * `engineLoudness`; a sound the DEV ENGINE SOUNDS
 * panel changed is sounded as each vehicle using it sounds it (`compileVehicleEngineSound`), still at the loudness
 * measured for the delivered values. The DEV sound controls
 * start from the delivered audio document's `settings` and the delivered surface and engine `sounds`, whose records the
 * scene numbers once (surfaces in the material catalog's order). The player record is the one owner of the MASTER, MUSIC and
 * EFFECTS volumes: `setVolume` changes them, the DEV stepper shows MASTER, and every sync sets the master gain and the
 * buses from the record. This lifecycle syncs the controls' values to the scene, owns the AudioContext and plays
 * recordings read through `recordingBytes`.
 */
export function createAudioLifecycle(
  vehicles: readonly CompiledVehicleDefinition[],
  sounds: {
    readonly materialIds: readonly string[];
    readonly surfaces: CompiledSurfaceSounds;
    readonly engines: EngineSoundCatalog;
    /** An engine sound's delivered document, which the DEV export reads. */
    engineDocument(id: string): Promise<unknown>;
    /** Each vehicle's measured engine loudness, or null for a delivery without it. */
    readonly engineLoudness: ReadonlyMap<string, number> | null;
  },
  settings: AudioSettings,
  player: PlayerRecord,
  recordingBytes: (id: string) => Promise<Uint8Array>,
) {
  let state: AudioState = {
    status: typeof AudioContext !== 'undefined' && typeof AudioWorkletNode !== 'undefined' ? 'idle' : 'unavailable',
  };
  // What the screen host shows: a hidden page (`off`), or one on which no vehicle sounds (`quiet`) or one does (`live`).
  let route: 'off' | 'quiet' | 'live' = 'off';
  /** The SOUND switch. */
  let enabled = true;
  // DEV: the processing listener, applied to every scene built while it is set.
  let processingListener: ((report: ProcessingReport) => void) | null = null;
  // The DEV panel's engine sounds by ID, taken at each sync; each vehicle sounds its own as its engine sounds it.
  let engineSounds: EngineSoundCatalog = sounds.engines;
  const voiced = new Map(
    vehicles.map((vehicle) => [
      vehicle.compiledVehicle.id,
      {
        vehicle,
        source: sounds.engines[vehicle.sound.id],
        sound: vehicle.sound,
        lufs: sounds.engineLoudness?.get(vehicle.compiledVehicle.id) ?? null,
      },
    ]),
  );
  const engineOf = (vehicleId: string): { readonly sound: VehicleEngineSound; readonly lufs: number | null } => {
    const entry = voiced.get(vehicleId);
    if (!entry) throw new Error(`No engine sound for vehicle ${vehicleId}`);
    const source = engineSounds[entry.vehicle.sound.id]!;
    if (source !== entry.source) {
      entry.source = source;
      entry.sound = compileVehicleEngineSound(source, entry.vehicle.compiledVehicle.powertrain);
    }
    return entry;
  };
  const playerEmitter = createVehicleAudioEmitter();
  const rivalEmitters: ReturnType<typeof createVehicleAudioEmitter>[] = [];
  const presentRivals: ReturnType<typeof createVehicleAudioEmitter>[] = [];
  const recordingFailures: string[] = [];
  const recordings = createRecordingPlayer(recordingBytes, (id, error) => {
    recordingFailures.push(id);
    console.error(`Recording ${id} could not be read or decoded`, error);
  });
  // The panels' records at the scene's numbers, numbered again only when a panel changed them.
  const numbered = <T, U>(number: (value: T) => U) => {
    let last: { readonly value: T; readonly numbered: U } | null = null;
    return (value: T) => (last?.value === value ? last : (last = { value, numbered: number(value) })).numbered;
  };
  const surfaceRecords = numbered((surfaces: Readonly<Record<string, SurfaceSound>>) =>
    resolveSurfaceSoundRecords({ ...sounds.surfaces, surfaces }, sounds.materialIds),
  );
  // Numbered at once, so a material without a surface sound, or one without a material, fails the page at startup.
  surfaceRecords(sounds.surfaces.surfaces);
  const controls = mountSoundControls(document, settings, sounds, player.settings.volumes.master, {
    onChange() {
      unlock();
      sync();
    },
    onVolume: (percent) => setVolume('master', percent),
    onToggle: toggle,
  });
  /** The one way a volume changes: the player record keeps it and the scene follows. */
  function setVolume(name: VolumeName, percent: number): void {
    player.updateSettings((latest) => ({ ...latest, volumes: { ...latest.volumes, [name]: percent } }));
    if (name === 'master') controls.showVolume(percent);
    sync();
  }
  controls.setEnabled(state.status !== 'unavailable');
  showSoundState();
  function showSoundState(): void {
    const { status, context, scene } = state;
    if (status === 'disposed') return;
    const text =
      status === 'unavailable'
        ? 'SOUND UNAVAILABLE'
        : status === 'retry'
          ? 'SOUND RETRY'
          : !enabled
            ? 'SOUND OFF'
            : context?.state !== 'running'
              ? 'SOUND START'
              : scene
                ? 'SOUND ON'
                : 'SOUND…';
    controls.showSoundState(text, enabled && status !== 'unavailable');
  }
  /** Give up the graph, if there is one; from here on nothing it still loads is taken. */
  function release(status: 'retry' | 'unavailable' | 'disposed'): void {
    const { context, scene = null } = state;
    state = { status };
    recordings.setScene(null);
    disposeScene(scene);
    try {
      if (context) context.onstatechange = null;
      void context?.close().catch(() => {});
    } catch {
      // A synchronous browser close failure also stays inside the audio boundary.
    }
    showSoundState();
  }
  /** DEV: whether the measured engine loudness still describes the panels' engines. */
  function showEngineLoudness(current: AudioSettings, engines: EngineSoundCatalog): void {
    const same = <T extends object>(left: T, right: T) =>
      (Object.keys(left) as (keyof T)[]).every((key) => left[key] === right[key]);
    controls.showEngineLoudness(
      !sounds.engineLoudness
        ? 'Engine loudness is not measured in this build: engines are not levelled.'
        : same(current.control, settings.control) &&
            Object.keys(engines).every((id) => engines[id] === sounds.engines[id])
          ? 'Engine loudness is measured for these TIMING and ENGINE SOUNDS values.'
          : 'Engine loudness is stale: measured for the delivered TIMING and ENGINE SOUNDS values, not these. Adopt them and run npm run measure -- generate.',
    );
  }
  function sync(): void {
    showSoundState();
    const { settings: current, surfaces, engines, busVolumes } = controls.read();
    showEngineLoudness(current, engines);
    const { context, scene } = state;
    if (!scene) return;
    try {
      engineSounds = engines;
      const { volumes } = player.settings;
      scene.configure(current, surfaceRecords(surfaces));
      for (const bus of SOUND_BUSES) {
        const volume = BUS_VOLUMES[bus];
        scene.setBusGain(bus, volume ? volumes[volume] / 100 : (busVolumes[bus] ?? 1));
      }
      scene.setMasterGain(enabled && route !== 'off' ? volumes.master / 100 : 0);
      scene.setLive(route === 'live');
      // Only a hidden page suspends the context; SOUND OFF only silences the output.
      if (route === 'off') void context.suspend().catch(() => {});
    } catch {
      release('retry');
    }
  }
  /** Create the audio, within a user gesture, so that the browser lets it run. */
  function open(): void {
    try {
      recordings.begin();
      const context = new AudioContext();
      const graph: Graph = { status: 'open', context, scene: null };
      state = graph;
      if (!supportsSynthesisRate(context.sampleRate)) {
        const { minRate, maxRate } = SYNTHESIS_RATE_DOMAIN;
        console.error(`Audio output at ${context.sampleRate} Hz is outside the synthesis's ${minRate}–${maxRate} Hz`);
        controls.setEnabled(false);
        release('unavailable');
        return;
      }
      context.onstatechange = showSoundState;
      // Resume may remain pending for permission; the scene loads independently of that promise.
      const resumed = context.resume().then(
        () => true,
        () => false,
      );
      const { settings: current, surfaces } = controls.read();
      void load(graph, createAudioScene(context, sounds.materialIds, current, surfaceRecords(surfaces)), resumed);
    } catch {
      release('retry');
    }
  }
  // Only the present graph takes its scene or fails: one released meanwhile must not touch a newer retry's.
  async function load(graph: Graph, built: Promise<AudioScene>, resumed: Promise<boolean>): Promise<void> {
    try {
      const scene = await built;
      if (state !== graph) return disposeScene(scene);
      graph.scene = scene;
      recordings.setScene(scene);
      // Effects and impacts are decoded ahead, so the first of each sounds when it happens.
      for (const name of EFFECT_RECORDINGS) recordings.prepare(recordingId('effects', name));
      for (const name of IMPACT_RECORDINGS) recordings.prepare(recordingId('impacts', name));
      if (processingListener) scene.measureProcessing(processingListener);
      if (!(await resumed)) throw new Error('audio resume failed');
      if (state === graph) sync();
    } catch {
      if (state === graph) release('retry');
    }
  }
  function resume(context: AudioContext): void {
    void context
      .resume()
      .then(sync)
      .catch(() => {});
  }
  /**
   * A user gesture while the page shows: any resumes the clock; only one meant for sound (`asked`), or any while a
   * vehicle is driven, creates the audio, and SOUND OFF creates none.
   */
  function start(asked: boolean): void {
    const { status, context } = state;
    if (route === 'off') return;
    if (context) {
      if (context.state !== 'running') resume(context);
    } else if (enabled && (asked || route === 'live') && (status === 'idle' || status === 'retry')) open();
  }
  function unlock(event?: Event): void {
    if (event?.type === 'pointerdown' && (event as PointerEvent).pointerType !== 'mouse') return;
    if (!controls.isSoundToggle(event?.target ?? null)) start(false);
  }
  /**
   * A user gesture that asks for sound, on whatever screen: the sound toggle, or one before a run, which then
   * sounds from its start.
   */
  function enable(): void {
    if (enabled) start(true);
  }
  function toggle(): void {
    // A first tap or interrupted context needs a start/resume, not a mute toggle.
    const { context } = state;
    enabled = !enabled || !context || (route !== 'off' && context.state !== 'running');
    enable();
    sync();
  }
  // A page hidden without entering the back/forward cache ends the audio lifetime.
  function hide(event: PageTransitionEvent): void {
    if (!event.persisted) dispose();
  }
  function dispose(): void {
    for (const type of GESTURE_EVENTS) window.removeEventListener(type, unlock);
    window.removeEventListener('pagehide', hide);
    controls.dispose();
    release('disposed');
  }
  for (const type of GESTURE_EVENTS) window.addEventListener(type, unlock);
  window.addEventListener('pagehide', hide);
  return {
    setVolume,
    /** Play a recording on a bus; see {@link createRecordingPlayer}. Without audio it stays silent. */
    playRecording: recordings.play,
    /** Decode a recording ahead of its first play, on the present scene. */
    prepareRecording: recordings.prepare,
    /**
     * A contact of the player's that began, with its damper term's work `work` (J): its counterpart's impact recording
     * once on the contact bus, at `W / (W + reference)` with the IMPACT settings' reference work.
     */
    playImpact(counterpart: ImpactRecording, work: number): void {
      const volume = impactVolume(controls.read().settings.impact, counterpart, work);
      if (volume > 0) recordings.play(recordingId('impacts', counterpart), 'contact', { volume });
    },
    enable,
    update(
      player: CompetitorObservation,
      rivals: readonly CompetitorObservation[],
      listener: AudioPose | null = null,
    ): void {
      const { context, scene } = state;
      if (!scene || context.state !== 'running' || !enabled || route !== 'live') return;
      try {
        readVehicleAudio(player, playerEmitter);
        while (rivalEmitters.length < rivals.length) rivalEmitters.push(createVehicleAudioEmitter());
        presentRivals.length = rivals.length;
        for (let i = 0; i < rivals.length; i += 1) {
          readVehicleAudio(rivals[i]!, rivalEmitters[i]!);
          presentRivals[i] = rivalEmitters[i]!;
        }
        scene.update(playerEmitter, presentRivals, engineOf, listener ?? undefined);
      } catch {
        release('retry');
      }
    },
    /** DEV only: the audio timing HUD's source. */
    timing: Object.freeze<AudioTimingSource>({
      context: () => state.context ?? null,
      measureProcessing(listener) {
        processingListener = listener;
        state.scene?.measureProcessing(listener);
      },
      recordingFailures: () => recordingFailures,
    }),
    /**
     * The screen host's route: the context runs while the page is visible and is suspended while it is hidden; the
     * live buses sound only while a vehicle is driven (`vehicleSound`): a run, or SELECT VEHICLE's ENGINE page.
     */
    setRoute(input: InputRoute, vehicleSound: boolean): void {
      route = input === 'off' ? 'off' : vehicleSound ? 'live' : 'quiet';
      sync();
      if (route !== 'off' && state.context) resume(state.context);
    },
  };
}
