export type RunStatus = 'RUNNING' | 'GOAL' | 'GAME_OVER';

/**
 * The one owner of the run outcome from GO: RUNNING, then GOAL, or GAME OVER as the clock expires. The state before
 * GO belongs to the start phase; the ending's race time is the race clock's, which stops there.
 */
export function createRunOutcome() {
  let status: RunStatus = 'RUNNING';
  return Object.freeze({
    get status() {
      return status;
    },
    /** Ends a running run once. */
    end(ending: Exclude<RunStatus, 'RUNNING'>) {
      if (status !== 'RUNNING') throw new Error('Only a running run ends');
      status = ending;
    },
  });
}
