import { STRIP_ACTIVE_LIMIT, type RenderMeasurements } from '../view/renderer.js';

/** How many of the latest scene renders `max120` is the slowest of. */
const RECENT_RENDERS = 120;
/** How long the HUD measures between reports, in milliseconds. */
const WINDOW_MILLISECONDS = 500;

/**
 * Host measurements; the HUD reports observations and makes no device qualification claim. The page has one line for
 * them, and the returned function starts a run's own measurement on its course, of which nothing outlives the run.
 */
export function createCoursePerformanceHud(lines: HTMLElement) {
  const output = document.createElement('output');
  output.className = 'course-performance';
  output.setAttribute('aria-label', 'Course performance');
  output.setAttribute('aria-live', 'off');
  lines.append(output);
  return (course: { readonly id: string; readonly maxActiveStrips: number }) => {
    output.textContent = '';
    // The open window's start and the latest frame's end, both the start of the run's first frame until it ends.
    let first: number | null = null,
      last = 0;
    let frames = 0,
      stepTotal = 0,
      frameMax = 0,
      stepMax = 0,
      intervalMax = 0,
      activeMax = 0;
    const recentRenders: number[] = [];
    return {
      step(milliseconds: number) {
        stepTotal += milliseconds;
        stepMax = Math.max(stepMax, milliseconds);
      },
      /**
       * A frame from `started` until now; `render` is the scene render's CPU milliseconds, timed by the caller around
       * the renderer, and `puffs` the puffs alive.
       */
      frame(started: number, strip: RenderMeasurements['stripGround'], render: number, puffs: number) {
        if (first === null) first = last = started;
        recentRenders.push(render);
        if (recentRenders.length > RECENT_RENDERS) recentRenders.shift();
        activeMax = Math.max(activeMax, strip.activeStrips);
        const now = performance.now();
        frameMax = Math.max(frameMax, stepTotal + now - started);
        intervalMax = Math.max(intervalMax, now - last);
        stepTotal = 0;
        last = now;
        frames += 1;
        if (now - first < WINDOW_MILLISECONDS) return;
        const fps = (frames * 1000) / (now - first);
        const detail = `Strips · active ${activeMax} visible / ${course.maxActiveStrips} course max / ${STRIP_ACTIVE_LIMIT} limit · render ${render.toFixed(2)} ms / max${RECENT_RENDERS} ${Math.max(...recentRenders).toFixed(2)} ms · puffs ${puffs}`;
        output.textContent = `${course.id} · ${fps.toFixed(0)} fps · frame ${frameMax.toFixed(1)} ms · step ${stepMax.toFixed(1)} ms · interval ${intervalMax.toFixed(1)} ms · ${detail}`;
        first = now;
        frames = frameMax = stepMax = intervalMax = activeMax = 0;
      },
    };
  };
}
