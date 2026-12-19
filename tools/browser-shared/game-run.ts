import { WORKBENCH_DELIVERY, WORKBENCH_REQUEST } from '../../src/content/workbench-delivery.js';
import { layoutDelivery } from '../authoring/delivery-layout.js';
import type { DeliveredFile } from '../authoring/compile-content.js';
import type { CompileState, CompiledState } from './editor-context.js';

type Layout = ReadonlyMap<string, Uint8Array<ArrayBuffer>>;

/**
 * Running the game on a compile: `run` opens the game page in a new tab with `dev=1`, `workbench=<commit>` and the
 * place's parameters, and the page answers that tab's request with the delivery laid out from the compile's products
 * when it opened (asked of the compile worker then, `delivery`), which the game takes through its own manifest and
 * digest checks; later edits do not reach an open game. It must be called within a click, so the browser allows the
 * tab; it returns false when the browser blocks it.
 */
export function createGameRunner(commit: string, delivery: (step: number) => Promise<readonly DeliveredFile[] | null>) {
  // Each open game's delivery, laid out when it opened; a closed game's is dropped.
  const games = new Map<Window, Promise<Layout>>();
  addEventListener('message', ({ data, source, origin }: MessageEvent) => {
    for (const game of games.keys()) if (game.closed) games.delete(game);
    const delivery = games.get(source as Window);
    if (!delivery || origin !== location.origin || data?.type !== WORKBENCH_REQUEST) return;
    void delivery.then((files) =>
      (source as Window).postMessage({ type: WORKBENCH_DELIVERY, files: [...files] }, location.origin),
    );
  });
  return (place: Readonly<Record<string, string>>, compiled: CompiledState): boolean => {
    const parameters = new URLSearchParams({ dev: '1', workbench: commit, ...place });
    // The window opens within the click, so the browser allows it; the delivery is laid out meanwhile.
    const game = open(new URL(`index.html?${parameters}`, siteRoot()));
    if (!game) return false;
    games.set(
      game,
      delivery(compiled.step).then((files) => {
        if (files) return layoutDelivery(files);
        game.close();
        alert('The content compiled again before the game opened: run it again.');
        return new Map();
      }),
    );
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
