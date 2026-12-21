import { WORKBENCH_DELIVERY, WORKBENCH_REQUEST } from '../../src/content/workbench-delivery.js';
import type { CompileState, CompiledState, DeliveryHold } from './editor-context.js';

/**
 * Running the game on a compile: `run` opens the game page in a new tab with `dev=1`, `workbench=<commit>` and the
 * place's parameters, and holds the delivery of the compile in the compile worker for that tab (`hold`) until the tab
 * closes. The game asks for a port when its page starts (again on a reload) and reads each file it needs through it,
 * with its own manifest and digest checks; later edits do not reach an open game, and games of one compile share its
 * delivery. It must be called within a click, so the browser allows the tab; it returns false when the browser blocks
 * it.
 */
export function createGameRunner(commit: string, hold: (step: number) => DeliveryHold) {
  const games = new Map<Window, DeliveryHold>();
  // A watch while games are open: a closed game's hold is released within a second.
  let watch: ReturnType<typeof setInterval> | undefined;
  const release = () => {
    for (const [game, held] of games)
      if (game.closed) {
        held.release();
        games.delete(game);
      }
    if (games.size) return;
    clearInterval(watch);
    watch = undefined;
  };
  addEventListener('message', ({ data, source, origin }: MessageEvent) => {
    const held = games.get(source as Window);
    if (!held || origin !== location.origin || data?.type !== WORKBENCH_REQUEST) return;
    const { port1, port2 } = new MessageChannel();
    held.serve(port1);
    (source as Window).postMessage({ type: WORKBENCH_DELIVERY }, location.origin, [port2]);
  });
  return (place: Readonly<Record<string, string>>, compiled: CompiledState): boolean => {
    const parameters = new URLSearchParams({ dev: '1', workbench: commit, ...place });
    // The window opens within the click, so the browser allows it.
    const game = open(new URL(`index.html?${parameters}`, siteRoot()));
    if (!game) return false;
    games.set(game, hold(compiled.step));
    watch ??= setInterval(release, 1000);
    return true;
  };
}

/**
 * The products a run takes now: the compile's, or, while only measured products are stale, the compile's without
 * them (`measured` false: FREE PLAY alone, without rivals, traffic or a time limit); null while there are none.
 */
export function runProducts(
  state: CompileState,
): { readonly compiled: CompiledState; readonly measured: boolean } | null {
  if (state.status === 'ok') return { compiled: state.last, measured: true };
  if (state.status === 'failed' && state.unmeasured) return { compiled: state.unmeasured, measured: false };
  return null;
}

/** The compile's classes, as `<series>/<class>` with the courses each runs, from its delivered series documents. */
export function compiledClasses(
  compiled: CompiledState,
): { readonly id: string; readonly courses: readonly string[] }[] {
  return compiled.series.flatMap((file) => {
    const series = JSON.parse(new TextDecoder().decode(file.bytes)) as {
      classes: { id: string; courses: { course: string }[] | null }[];
    };
    return series.classes.map((c) => ({ id: `${file.id}/${c.id}`, courses: (c.courses ?? []).map((r) => r.course) }));
  });
}

/**
 * The site's root, where the game page is: a build is published at `build/<commit>/` under it, and a local build is
 * `dist/` in the checkout. An editing page is `tools/<page>/<page>.html` inside the build.
 */
export function siteRoot(): URL {
  const build = new URL('../../', location.href);
  return new URL(/\/build\/[0-9a-f]{40}\/$/.test(build.pathname) ? '../../' : '../', build);
}
