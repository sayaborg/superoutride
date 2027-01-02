import type { MusicTrack } from '../audio/music-document.js';
import type { RaceTrack } from '../content/course-sounds.js';
import type { MusicCatalog } from '../content/recording-catalog.js';
import type { RaceStatus } from '../race/race-judgement.js';
import type { BrowserDrivingShell } from './driving-shell.js';
import type { RecordingHandle } from './recording-player.js';

/**
 * Play `track` from its start, looped, on the music bus, rising over `fadeInSeconds` when given: a run's tracks, the
 * title tracks and the audition use this one form.
 */
export function playTrack(
  shell: Pick<BrowserDrivingShell, 'playRecording'>,
  track: MusicTrack,
  fadeInSeconds = 0,
): RecordingHandle {
  return shell.playRecording(`music/${track.id}`, 'music', { loop: track.loop, fadeInSeconds });
}

/** What a run's music reads of its race. */
interface SoundedRace {
  readonly outcome: { readonly status: RaceStatus };
  /** The stage the player is in. */
  readonly stage: number;
}

/**
 * The one owner of when a run's tracks play. The first starts from its beginning at GO, when the race is
 * first RUNNING after the signal (K, 2026-11-11), and each other as the player comes to its stage, in place of the one
 * before; each loops. The track pauses while the run is not live and continues from there when it is again; at GOAL or
 * GAME OVER it fades out with the music fade and stays silent through RESULT. A new run (a DEV rebuild) stops the
 * previous run's track, and its own start at its GO. It reads only the race's status and stage and whether the run is
 * live, never a clock. A run with MUSIC OFF, or of a course without race tracks, plays none.
 */
export function createRunMusic(
  shell: Pick<BrowserDrivingShell, 'playRecording' | 'prepareRecording'>,
  music: MusicCatalog,
  tracks: readonly RaceTrack[],
) {
  let race: SoundedRace | null = null,
    /** How many of `tracks` have come: the next to play is `tracks[come]`. */
    come = 0,
    handle: RecordingHandle | null = null,
    ended = false,
    paused = false;
  // The next track is decoded ahead, so that it starts as it is due.
  const prepareNext = () => {
    if (come < tracks.length) shell.prepareRecording(`music/${tracks[come]!.track}`);
  };
  return {
    /** Each drawn frame: the current run's race and whether the run is live. */
    update(current: SoundedRace, live: boolean): void {
      if (current !== race) {
        handle?.stop();
        [race, come, handle, ended, paused] = [current, 0, null, false, false];
        prepareNext();
      }
      if (ended) return;
      const { status } = current.outcome;
      const next = tracks[come];
      if (status === 'RUNNING' && next && next.stage <= current.stage) {
        handle?.stop();
        handle = playTrack(
          shell,
          music.find(({ id }) => id === next.track)!,
        );
        come += 1;
        paused = false;
        prepareNext();
      }
      if (!handle) return;
      if (status === 'GOAL' || status === 'GAME_OVER') {
        handle.fadeOut();
        ended = true;
      } else if (live === paused) {
        paused = !live;
        if (paused) handle.pause();
        else handle.resume();
      }
    },
    /** The run is left: its track stops. */
    stop(): void {
      handle?.stop();
      ended = true;
    },
  };
}
