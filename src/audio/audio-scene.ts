import { deepFreeze } from '../core/admission.js';
import type { ProcessingReport } from './processing-meter.js';
import { clamp } from '../core/math.js';
import { follow } from './audio-parameter.js';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings, type RivalSettings } from './audio-settings.js';
import { createEngineVoice } from './engine-voice.js';
import { engineGain } from './engine-chain.js';
import { createSoundGraph, isLiveBus, type SoundBus } from './sound-graph.js';
import { createTireVoice } from './tire-voice.js';
import { createRecordingPlayback, type RecordingPlayback, type PlaybackOptions } from './recording-playback.js';
import type { SurfaceSound } from './surface-sounds.js';
import type { VehicleEngineSound } from './vehicle-engine-sound.js';
import type { VehicleAudioObservation } from './vehicle-audio-observation.js';
import { resolveRangedSettings, type SettingRange } from './setting-ranges.js';

/** Physical world position in meters. */
export interface AudioPosition {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Physical world position in meters and heading in radians. */
export interface AudioPose extends AudioPosition {
  readonly yaw: number;
}

/** Consumer-owned read contract: one competitor's acoustic observation, identity and world pose. */
export interface VehicleAudioEmitter extends VehicleAudioObservation, AudioPose {
  readonly id: string;
  /** The competitor's vehicle, whose engine sound voices it. */
  readonly vehicleId: string;
}

export const RIVAL_SETTING_RANGES: Readonly<Record<keyof RivalSettings, SettingRange>> = deepFreeze({
  audibleMeters: { min: 20, max: 300, step: 5 },
  referenceMeters: { min: 1, max: 20, step: 0.5 },
  panMinimumMeters: { min: 1, max: 20, step: 0.5 },
});

export function resolveRivalSettings(overrides: Partial<RivalSettings> = {}): RivalSettings {
  return resolveRangedSettings(RIVAL_SETTING_RANGES, DEFAULT_AUDIO_SETTINGS.rival, overrides);
}

/** Inverse-distance (spherical spreading) pressure law, unity within the reference distance. */
export function rivalAudioGain(distanceMeters: number, settings: RivalSettings = DEFAULT_AUDIO_SETTINGS.rival): number {
  return settings.referenceMeters / Math.max(settings.referenceMeters, distanceMeters);
}

/** Lateral displacement is supplied in the listener's yaw frame by the audio scene. */
export function rivalAudioPan(
  lateralMeters: number,
  distanceMeters: number,
  settings: RivalSettings = DEFAULT_AUDIO_SETTINGS.rival,
): number {
  return lateralMeters / Math.max(settings.panMinimumMeters, distanceMeters);
}

/** Physical world distance, independent of raster depth and local stage chainage. */
export function nearestAudibleRival<T extends AudioPosition>(
  listener: AudioPosition,
  rivals: readonly T[],
  audibleMeters = DEFAULT_AUDIO_SETTINGS.rival.audibleMeters,
): T | null {
  // Candidates are the race's observed rivals and traffic, which never include the listener.
  let nearest: T | null = null;
  let distanceSquared = audibleMeters ** 2;
  for (const candidate of rivals) {
    const d2 = (candidate.x - listener.x) ** 2 + (candidate.y - listener.y) ** 2 + (candidate.z - listener.z) ** 2;
    if (d2 < distanceSquared) {
      nearest = candidate;
      distanceSquared = d2;
    }
  }
  return nearest;
}

export function rivalSpatialization(
  listener: AudioPose,
  rival: AudioPosition,
  settings: RivalSettings = DEFAULT_AUDIO_SETTINGS.rival,
): { readonly gain: number; readonly pan: number } {
  const dx = rival.x - listener.x,
    dy = rival.y - listener.y,
    dz = rival.z - listener.z;
  const distance = Math.hypot(dx, dy, dz);
  const lateral = dx * Math.cos(listener.yaw) - dz * Math.sin(listener.yaw);
  return { gain: rivalAudioGain(distance, settings), pan: rivalAudioPan(lateral, distance, settings) };
}

/**
 * Loads the generators, owns the voices (player engine, rival engine and its panner, player tires) on the
 * sound graph's buses and whether those on live buses run, and gives the rival voice the nearest vehicle: which one
 * sounds, and when the next may, is the voice's. Every settings record it receives is an admitted one; `surfaces` are
 * numbered by `materialIds`.
 */
export async function createAudioScene(
  context: AudioContext,
  materialIds: readonly string[],
  initial: AudioSettings,
  surfaces: readonly SurfaceSound[],
) {
  // The worklet's module, by its place under the build's root: every module of the build, bundled or not, lies one
  // directory under it, as the delivery's `../delivery/` is reached.
  await context.audioWorklet.addModule(new URL('../audio/vehicle-processor.js', import.meta.url));
  const graph = createSoundGraph(context);
  const playerEngine = createEngineVoice(context, graph.input('engine'), initial.control);
  const rivalPan = context.createStereoPanner();
  rivalPan.connect(graph.input('engine'));
  const rivalEngine = createEngineVoice(context, rivalPan, initial.control);
  const tires = createTireVoice(context, graph.input('tire'), materialIds, { ...initial, surfaces });
  const voices = [
    { voice: playerEngine, bus: 'engine' },
    { voice: rivalEngine, bus: 'engine' },
    { voice: tires, bus: 'tire' },
  ] as const satisfies readonly { voice: { rest(at: number | null): void }; bus: SoundBus }[];
  // Unknown until the first setLive applies it.
  let live: boolean | null = null;
  let settings = initial;
  let disposed = false;
  const configure = (value: AudioSettings, surfaces: readonly SurfaceSound[]): void => {
    settings = value;
    graph.setMixSettings(value.mix);
    graph.setControlSettings(value.control);
    playerEngine.setControl(value.control);
    rivalEngine.setControl(value.control);
    tires.configure({ ...value, surfaces });
  };
  configure(initial, surfaces);
  return {
    /** Sound with these settings and surface records from now on; the voices replace only what changed for them. */
    configure,
    /**
     * The player's and the nearest vehicle's voices. `engineOf` names each vehicle's engine sound and its measured
     * loudness (null when not measured), which sets its gain. All are heard from `listener`, the player's own place
     * unless given.
     */
    update(
      player: VehicleAudioEmitter,
      rivals: readonly VehicleAudioEmitter[],
      engineOf: (vehicleId: string) => { readonly sound: VehicleEngineSound; readonly lufs: number | null },
      listener: AudioPose = player,
    ): void {
      const {
        rival,
        control,
        mix: { engineDriveLufs },
      } = settings;
      const own = rivalSpatialization(listener, player, rival).gain;
      const playerSound = engineOf(player.vehicleId);
      playerEngine.update(player.id, player, playerSound.sound, engineGain(engineDriveLufs, playerSound.lufs), own);
      tires.update(player, own);
      const nearest = nearestAudibleRival(listener, rivals, rival.audibleMeters);
      if (!nearest) {
        rivalEngine.silence();
        return;
      }
      const { gain, pan } = rivalSpatialization(listener, nearest, rival);
      const rivalSound = engineOf(nearest.vehicleId);
      const rivalGain = engineGain(engineDriveLufs, rivalSound.lufs);
      if (rivalEngine.update(nearest.id, nearest, rivalSound.sound, rivalGain, gain))
        follow(rivalPan.pan, clamp(pan, -1, 1), context.currentTime, control.panSeconds);
    },
    /**
     * Whether a vehicle is driven. The live buses' gate closes, and their voices' worklets rest when its silence fade
     * (`fadeToSilence`) is silent; they wake at once, follow the observations for `transitionSeconds`, and are heard when
     * the gate opens.
     */
    setLive(value: boolean): void {
      if (value === live) return;
      live = value;
      const silent = graph.setLive(value);
      const restAt = value ? null : silent;
      for (const { voice, bus } of voices) if (isLiveBus(bus)) voice.rest(restAt);
    },
    setBusGain(bus: SoundBus, value: number): void {
      graph.setBusGain(bus, value);
    },
    setMasterGain(value: number): void {
      graph.setMasterGain(value);
    },
    /** Decode a recording's delivered bytes; the bytes stay with the caller. */
    decodeRecording(bytes: Uint8Array): Promise<AudioBuffer> {
      return context.decodeAudioData(bytes.slice().buffer);
    },
    /** A playback of a decoded recording on `bus`, not yet playing. */
    createPlayback(buffer: AudioBuffer, bus: SoundBus, options?: PlaybackOptions): RecordingPlayback {
      return createRecordingPlayback(context, graph.input(bus), buffer, () => settings.control, options);
    },
    /** DEV: report each worklet's processing to `listener`, or stop with null. */
    measureProcessing(listener: ((report: ProcessingReport) => void) | null): void {
      for (const { voice } of voices) voice.measureProcessing(listener);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      playerEngine.dispose();
      rivalEngine.dispose();
      tires.dispose();
      rivalPan.disconnect();
      graph.dispose();
    },
  };
}
