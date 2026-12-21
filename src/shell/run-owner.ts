/** What a run owner holds: a run, or anything else made with it that ends it. */
export interface Disposable {
  dispose(): void;
}

/**
 * Hands what `assembling` makes to `accept` once it is made: until `accept` has returned, its requester holds it, and
 * disposes of it when `accept` fails. A failed assembly leaves nothing to dispose of.
 */
export async function handOver<R extends Disposable, T>(
  assembling: Promise<R>,
  accept: (made: R) => T | Promise<T>,
): Promise<T> {
  const made = await assembling;
  try {
    return await accept(made);
  } catch (error) {
    made.dispose();
    throw error;
  }
}

/**
 * The page's one played run and its single owner. `request` ends the run it holds, then assembles the next; the
 * request holds that run while it loads and until `accept` has given it its screen, and only then does the page hold
 * it. A run that fails to assemble or to be accepted is disposed of before `failed` is told why. One request runs at a
 * time; a request made while one runs is ignored. `end` disposes of the run the page holds.
 */
export function createPageRun<R extends Disposable>() {
  let held: R | null = null,
    requesting = false;
  const end = () => {
    held?.dispose();
    held = null;
  };
  return Object.freeze({
    async request(
      assemble: () => Promise<R>,
      accept: (run: R) => void | Promise<void>,
      failed: (error: unknown) => void,
    ): Promise<void> {
      if (requesting) return;
      requesting = true;
      end();
      try {
        held = await handOver(assemble(), async (run) => {
          await accept(run);
          return run;
        });
      } catch (error) {
        failed(error);
      } finally {
        requesting = false;
      }
    },
    end,
  });
}
