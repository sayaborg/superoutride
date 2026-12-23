import { fadeToSilence, follow } from './audio-parameter.js';
import type { ControlSettings } from './audio-settings.js';

/** A looped recording returns from `end` to `start`, in seconds of the decoded recording. */
export interface RecordingLoop {
  readonly start: number;
  readonly end: number;
}

/**
 * How a recording plays: at `volume` (0–1), once or looped, from the beginning either at full
 * volume or rising linearly over `fadeInSeconds`.
 */
export interface PlaybackOptions {
  readonly volume?: number;
  readonly loop?: RecordingLoop | null;
  readonly fadeInSeconds?: number;
}

/** One playback of a decoded recording on a bus. */
export interface RecordingPlayback {
  /** Play from the current position: from the start the first time, else where it paused. */
  play(): void;
  /** Stop with the silence fade, keeping the position for {@link RecordingPlayback.play}. */
  pause(): void;
  /** Stop with the silence fade; the playback ends. */
  stop(): void;
  /** Fade out linearly over `seconds`, by default the music fade (`musicFadeSeconds`), and end. */
  fadeOut(seconds?: number): void;
}

/**
 * Play `buffer` into `destination` at `volume` (0–1), once or looped. Playbacks of one recording overlap. A loop runs
 * sample-accurately between its points (the source's own loop). A playback starts at full volume, or rises over
 * `fadeInSeconds` when given; one continuing from a pause fades in over `fadeSeconds`, and pause and stop fade out with
 * the silence fade, the source stopping once it is silent. Each play is one source with its own gain, connected until
 * that source ends: whatever ends or starts beside it does not touch it.
 */
export function createRecordingPlayback(
  context: BaseAudioContext,
  destination: AudioNode,
  buffer: AudioBuffer,
  control: () => ControlSettings,
  { volume = 1, loop = null, fadeInSeconds = 0 }: PlaybackOptions = {},
): RecordingPlayback {
  // The latest play's source and gain until it has ended, and whether it is playing rather than fading out.
  let sounding: { readonly source: AudioBufferSourceNode; readonly gain: GainNode; readonly startedAt: number } | null =
    null;
  let playing = false,
    ended = false,
    offset = 0;
  const position = (startedAt: number): number => {
    const elapsed = offset + Math.max(0, context.currentTime - startedAt);
    if (loop && elapsed >= loop.end) return loop.start + ((elapsed - loop.start) % (loop.end - loop.start));
    return Math.min(elapsed, buffer.duration);
  };
  // Fade the latest source to silence and stop it there; the position stays where the fade began.
  const release = (seconds: number): void => {
    if (!sounding) return;
    const { source, gain, startedAt } = sounding;
    if (playing) offset = position(startedAt);
    playing = false;
    source.stop(fadeToSilence(gain.gain, context.currentTime, seconds));
  };
  const end = (seconds: number): void => {
    release(seconds);
    ended = true;
  };
  return {
    play(): void {
      if (ended || playing || (!loop && offset >= buffer.duration)) return;
      const now = context.currentTime,
        gain = context.createGain(),
        source = context.createBufferSource();
      source.buffer = buffer;
      if (loop) {
        source.loop = true;
        source.loopStart = loop.start;
        source.loopEnd = loop.end;
      }
      source.connect(gain).connect(destination);
      const started = { source, gain, startedAt: now };
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (sounding === started) [sounding, ended] = [null, ended || playing];
      };
      const fadesIn = offset > 0 || fadeInSeconds > 0;
      gain.gain.value = 0;
      gain.gain.setValueAtTime(fadesIn ? 0 : volume, now);
      if (offset > 0) follow(gain.gain, volume, now, control().fadeSeconds);
      else if (fadesIn) gain.gain.linearRampToValueAtTime(volume, now + fadeInSeconds);
      source.start(now, offset);
      sounding = started;
      playing = true;
    },
    pause: () => release(control().fadeSeconds),
    stop: () => end(control().fadeSeconds),
    fadeOut: (seconds = control().musicFadeSeconds) => end(seconds),
  };
}
