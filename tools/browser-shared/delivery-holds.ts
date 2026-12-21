import { layoutDelivery } from '../authoring/delivery-layout.js';
import type { DeliveredFile } from '../authoring/compile-content.js';
import type { WorkbenchFileAnswer, WorkbenchFileRequest } from '../../src/content/workbench-delivery.js';
import type { DeliveryRequest } from './compile-protocol.js';

/**
 * The compile worker's holds on deliveries for open games (`DeliveryRequest`): each game holds the delivery of the
 * compile it opened on, laid out once for every game of that compile, and its ports answer each file request with a
 * copy of that file alone. A delivery no game holds is the compile's alone again. `latest` is the delivery of the
 * compile the worker answered last, the only one a game can begin to hold.
 */
export function createDeliveryHolds(digest: (bytes: Uint8Array<ArrayBuffer>) => Promise<string>) {
  const held = new Map<number, ReturnType<typeof layoutDelivery>>();
  const layouts = new WeakMap<readonly DeliveredFile[], ReturnType<typeof layoutDelivery>>();
  return (
    request: DeliveryRequest,
    latest: { readonly generation: number; readonly files: readonly DeliveredFile[] } | null,
  ) => {
    if (request.type === 'release') held.delete(request.game);
    else if (request.type === 'hold') {
      if (latest?.generation !== request.generation) return;
      if (!layouts.has(latest.files)) layouts.set(latest.files, layoutDelivery(latest.files, digest));
      held.set(request.game, layouts.get(latest.files)!);
    } else {
      const { game, port } = request;
      port.onmessage = async ({ data: { id, path } }: MessageEvent<WorkbenchFileRequest>) => {
        const layout = held.get(game);
        const bytes = layout && (await layout).get(path)?.slice();
        const answer: WorkbenchFileAnswer = bytes
          ? { id, bytes }
          : {
              id,
              message: layout
                ? `Not in the workbench build: ${path}`
                : 'The workbench holds no build for this game (it compiled again before the game opened): run it again',
            };
        port.postMessage(answer, bytes ? [bytes.buffer] : []);
      };
    }
  };
}
