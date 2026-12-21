import { startEditorPage } from '../browser-shared/editor-frame.js';
import type { CompiledState, CompileState, DeliveryHold } from '../browser-shared/editor-context.js';
import { runProducts } from '../browser-shared/game-run.js';
import {
  COURSE_COMPILED,
  COURSE_PLACE,
  COURSE_VIEW,
  COURSE_VIEW_REQUEST,
  placeOf,
  type CoursePlace,
} from '../browser-shared/course-screen.js';
import { coursePathIn } from '../authoring/content-places.js';
import { createCourseModule } from './course-module.js';

/**
 * The course editor page: the editing frame with the Course module alone, as the course screen holds it
 * ([course-screen](../browser-shared/course-screen.ts)): it opens at the place its address names, tells the screen
 * each place it moves to and each compile, and serves the screen's view the latest compile.
 */
const screen = window.parent === window ? null : window.parent;
const tell = (message: object, transfer: Transferable[] = []) =>
  screen?.postMessage(message, location.origin, transfer);

await startEditorPage('Course editor', [
  createCourseModule({
    start: placeOf(location.search),
    moved: (place) => tell({ type: COURSE_PLACE, place }),
    mounted(context, goTo) {
      // The latest compile a view can show, and the one the view holds, released when it asks again.
      let latest: CompiledState | null = null;
      let held: DeliveryHold | null = null;
      let told: CompileState | null = null;
      context.subscribe(() => {
        const state = context.compile();
        if (state.status === 'running' || state === told) return;
        told = state;
        latest = runProducts(state)?.compiled ?? latest;
        tell({ type: COURSE_COMPILED });
      });
      addEventListener('message', async ({ data, source, origin }: MessageEvent) => {
        if (source !== screen || origin !== location.origin) return;
        if (data?.type === COURSE_PLACE) return goTo(data.place as CoursePlace);
        if (data?.type !== COURSE_VIEW_REQUEST) return;
        const state = context.compile();
        held?.release();
        held = latest && context.holdDelivery(latest.step);
        const channel = held && new MessageChannel();
        if (channel) held!.serve(channel.port1);
        // The document is the compile's only while the compile is of the documents as they stand.
        const path = coursePathIn(context.paths(), data.course as string);
        const document =
          state.status === 'ok'
            ? await context.readFile(path).then(
                ({ bytes }) => bytes,
                () => null,
              )
            : null;
        const problems = state.status === 'failed' ? state.diagnostics.length : 0;
        const note = !latest
          ? 'the working changes have not compiled yet'
          : state.status === 'running'
            ? 'the working changes as last compiled, compiling again'
            : runProducts(state)
              ? 'the working changes'
              : `the working changes as last compiled: the latest compile failed (diagnostics: ${problems})`;
        tell(
          { type: COURSE_VIEW, id: data.id, port: channel?.port2 ?? null, document, note },
          channel ? [channel.port2] : [],
        );
      });
    },
  }),
]);
