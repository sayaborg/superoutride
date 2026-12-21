import { SIM_DT } from '../race/fixed-step.js';
import type { PresenceEvent } from '../race/course-race.js';
import type { RunEntry } from '../race/run-setup.js';
import type { RunMessage } from '../race/run-plan.js';
import { HUD_DURATIONS } from './run-hud.js';

const MESSAGE_STEPS = Math.round(HUD_DURATIONS.message / SIM_DT);

/**
 * A run's messages (K, 2026-12-07): each rival's message for the joins and forks the race publishes, its entry's own,
 * at a fork its `fork` one where it leaves and its `onward` one elsewhere (K, 2026-12-20), the one for which of it and
 * the player passed there first (K, 2026-12-08), shown one at a time in the
 * order they came, each for `HUD_DURATIONS.message` of fixed steps.
 */
export function createRunMessages(entries: readonly RunEntry[]) {
  const messages = new Map(entries.map((entry) => [entry.id, entry.messages]));
  const waiting: RunMessage[] = [];
  // The fixed steps the first message has shown.
  let shownSteps = 0;
  return {
    /** After each fixed step: the shown message counts the step, and the step's joins and forks queue theirs. */
    step(events: readonly PresenceEvent[]) {
      if (waiting.length > 0 && ++shownSteps >= MESSAGE_STEPS) {
        waiting.shift();
        shownSteps = 0;
      }
      for (const event of events) {
        const own = messages.get(event.competitorId);
        const message =
          event.kind === 'join'
            ? own?.join
            : own?.[event.leaves ? 'fork' : 'onward']?.[event.ahead ? 'ahead' : 'behind'];
        if (message) waiting.push(message);
      }
    },
    /** The message showing; null for none. */
    get shown(): RunMessage | null {
      return waiting[0] ?? null;
    },
  };
}
