import { SIM_DT } from '../race/fixed-step.js';
import type { PresenceEvent } from '../race/course-race.js';
import type { RunEntry, RunMessage } from '../race/run-setup.js';
import { HUD_DURATIONS } from './run-hud.js';

const MESSAGE_STEPS = Math.round(HUD_DURATIONS.message / SIM_DT);

/**
 * A run's messages (K, 2026-12-07): each rival's message for the joins and parts the race publishes, its entry's own,
 * shown one at a time in the order they came, each for `HUD_DURATIONS.message` of fixed steps.
 */
export function createRunMessages(entries: readonly RunEntry[]) {
  const messages = new Map(entries.map((entry) => [entry.id, entry.messages]));
  const waiting: RunMessage[] = [];
  // The fixed steps the first message has shown.
  let shownSteps = 0;
  return {
    /** After each fixed step: the shown message counts the step, and the step's joins and parts queue theirs. */
    step(events: readonly PresenceEvent[]) {
      if (waiting.length > 0 && ++shownSteps >= MESSAGE_STEPS) {
        waiting.shift();
        shownSteps = 0;
      }
      for (const event of events) {
        const message = messages.get(event.competitorId)?.[event.kind];
        if (message) waiting.push(message);
      }
    },
    /** The message showing; null for none. */
    get shown(): RunMessage | null {
      return waiting[0] ?? null;
    },
  };
}
