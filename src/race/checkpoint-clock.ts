import { STEPS_PER_SECOND } from './fixed-step.js';
import type { CourseTimeBudgets } from '../content/course-time-budgets.js';
import type { RouteRaceEvent } from './route-progress.js';

/**
 * The one conversion to race time: `u` of the way through the fixed step that starts after `steps` whole steps. Race
 * time is made from the count each time, never summed, so a time a whole number of steps after GO is exact.
 */
export function raceSeconds(steps: number, u: number): number {
  return (steps + u) / STEPS_PER_SECOND;
}

/**
 * Race time (seconds since GO) and the checkpoint deadline. The clock owns time only: it counts the whole fixed steps
 * since GO and holds the deadline in whole milliseconds, the budgets' unit, so race time and the deadline are each made
 * by one division and equal exactly when they are equal. It decides each player crossing candidate against the
 * deadline in time order, and a checkpoint's award applies at once to later candidates in the same step. The run
 * outcome belongs to the race.
 */
export function createCheckpointClock(budgets: CourseTimeBudgets | null) {
  // Whole steps since GO; the race time the run ended at, once it has.
  let steps = 0,
    endedSeconds: number | null = null,
    deadlineMs = budgets === null ? Infinity : budgets.initialMs;
  let lastExtension: { readonly ms: number; readonly atSeconds: number } | null = null;
  // The extensions the open step's crossings earned.
  const stepExtensions: { readonly ms: number; readonly atSeconds: number }[] = [];
  const deadline = () => deadlineMs / 1000;
  return Object.freeze({
    /** Race time: the one competitor-independent clock since GO. */
    get elapsedSeconds() {
      return endedSeconds ?? raceSeconds(steps, 0);
    },
    /** The current deadline in race time; null without a time limit. */
    get deadlineSeconds() {
      return budgets === null ? null : deadline();
    },
    /** The latest deadline extension: its amount and the race time of the checkpoint that earned it. */
    get lastExtension() {
      return lastExtension;
    },
    /** Opens one RUNNING step. */
    beginStep() {
      stepExtensions.length = 0;
    },
    /** Race time `u` of the way through the open step. */
    secondsAt(u: number): number {
      return raceSeconds(steps, u);
    },
    /** The extension, in ms, that the open step's crossing at race time `seconds` earned; null when none. */
    extensionAt(seconds: number): number | null {
      return stepExtensions.find((extension) => extension.atSeconds === seconds)?.ms ?? null;
    },
    /**
     * Decides one player crossing candidate of the open step. A crossing past the deadline is refused;
     * one exactly at the deadline is accepted. An accepted checkpoint extends the deadline at once.
     */
    admit(event: Pick<RouteRaceEvent, 'landmark' | 'lap' | 'u' | 'finish'>): boolean {
      const at = raceSeconds(steps, event.u);
      if (deadline() < at) return false;
      if (event.finish || budgets === null) return true;
      const awardMs = budgets.after(event.landmark, event.lap);
      deadlineMs += awardMs;
      lastExtension = Object.freeze({ ms: awardMs, atSeconds: at });
      stepExtensions.push(lastExtension);
      return true;
    },
    /** The deadline when it falls within the open step, else null. */
    get expirySeconds() {
      return deadline() <= raceSeconds(steps, 1) ? deadline() : null;
    },
    /** Closes the open step: whole, or at `endedAt`, the race time the run ended within it, where race time stops. */
    completeStep(endedAt: number | null) {
      if (endedAt === null) steps += 1;
      else endedSeconds = endedAt;
    },
  });
}
