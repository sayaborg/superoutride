import type { AudioTimingSource } from './audio-lifecycle.js';
import { createAudioTimingHud } from './audio-timing-hud.js';
import { isOriginalsBuild } from './browser-content.js';
import { createCoursePerformanceHud } from './course-performance-hud.js';
import { mustGet } from './dom.js';
import { startFailure } from './start-failure.js';

/** Build the DEV panel from its template in the page. Without `dev=1` none of it exists. */
async function mountDevPanel(): Promise<void> {
  const template = mustGet<HTMLTemplateElement>('dev-panel-template');
  template.replaceWith(template.content.cloneNode(true));
  const panel = mustGet<HTMLDetailsElement>('dev-panel'),
    toggle = panel.querySelector('summary')!;
  // Keys typed in DEV controls never reach driving input.
  panel.addEventListener('keydown', (event) => event.stopPropagation());
  panel.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape') return;
      panel.open = false;
      toggle.focus();
    },
    true,
  );
  // A local build with the originals says so on its DEV toggle: its pictures are the original's, never published.
  if (await isOriginalsBuild()) toggle.prepend('LOCAL ORIGINALS · ');
}

/** Where a loading run, and a failure's reason with Retry, also show outside the frame. */
function createDevStatus(canvas: HTMLCanvasElement) {
  const line = document.createElement('p');
  line.setAttribute('role', 'status');
  // Its Retry is UI: a touch on it starts no driving or menu touch and keeps the browser's click.
  line.setAttribute('data-driving-input', 'ignore');
  canvas.insertAdjacentElement('afterend', line);
  const show = (...content: (string | Node)[]) => {
    line.replaceChildren(...content);
    line.hidden = false;
  };
  return Object.freeze({
    loading: () => show('Loading course…'),
    failed(error: unknown, retry: () => void) {
      const button = document.createElement('button');
      button.textContent = 'Retry';
      button.onclick = retry;
      show(`${startFailure(error)} `, button);
    },
    clear() {
      line.hidden = true;
    },
  });
}

/** What `dev=1` adds to the page around `canvas`: the DEV panel, the status line and the measurement lines. */
export async function createDevPage(canvas: HTMLCanvasElement) {
  await mountDevPanel();
  return Object.freeze({
    status: createDevStatus(canvas),
    /** DEV's measurement lines, at the top of the page, clear of the HUD's lower rows; returns the runs' HUD. */
    mountHuds(audioTiming: AudioTimingSource) {
      const lines = document.createElement('div');
      lines.className = 'dev-lines';
      canvas.insertAdjacentElement('afterend', lines);
      const performanceHud = createCoursePerformanceHud(lines);
      createAudioTimingHud(lines, audioTiming);
      return performanceHud;
    },
  });
}
export type DevStatus = ReturnType<typeof createDevStatus>;
