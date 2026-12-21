import type { ContentTransport } from './content-delivery.js';

/**
 * The messages between the workbench and a game page it opens on its build. The page asks with `{type:
 * WORKBENCH_REQUEST}`, and the workbench answers with `{type: WORKBENCH_DELIVERY}` and a `MessagePort` that serves the
 * delivery held for that game: the page sends a `WorkbenchFileRequest` for each file it needs, by its path in the
 * delivery layout (`manifest.json` first), and the port answers each with a `WorkbenchFileAnswer`.
 */
export const WORKBENCH_REQUEST = 'superoutride.workbench-delivery-request';
export const WORKBENCH_DELIVERY = 'superoutride.workbench-delivery';

export interface WorkbenchFileRequest {
  readonly id: number;
  readonly path: string;
}

/** The file's bytes, or why there are none. */
export type WorkbenchFileAnswer =
  { readonly id: number; readonly bytes: Uint8Array<ArrayBuffer> } | { readonly id: number; readonly message: string };

/**
 * Each requested file's bytes, asked by path under `root` on the port that serves a delivery (`WorkbenchFileRequest`).
 * Once `gone` (the page serving it has closed), a request fails, and those waiting fail within a second.
 */
export function servedTransport(root: URL, port: Promise<MessagePort>, gone = () => false): ContentTransport {
  // The requests waiting for an answer, by id; a watch while any wait.
  const waiting = new Map<number, { resolve(bytes: Uint8Array<ArrayBuffer>): void; reject(error: Error): void }>();
  let requests = 0;
  let watch: ReturnType<typeof setInterval> | undefined;
  const end = (id: number) => {
    const request = waiting.get(id);
    waiting.delete(id);
    if (!waiting.size) {
      clearInterval(watch);
      watch = undefined;
    }
    return request;
  };
  void port.then(
    (served) => {
      served.onmessage = ({ data }: MessageEvent<WorkbenchFileAnswer>) => {
        const request = end(data.id);
        if ('bytes' in data) request?.resolve(data.bytes);
        else request?.reject(new Error(data.message));
      };
    },
    () => {},
  );
  return async (url) => {
    const path = url.href.startsWith(root.href) ? url.href.slice(root.href.length) : null;
    if (path === null) throw new Error(`Not in the workbench build: ${url.pathname}`);
    const served = await port;
    if (gone()) throw new Error('The workbench closed');
    const id = ++requests;
    return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      watch ??= setInterval(() => {
        if (gone()) for (const id of [...waiting.keys()]) end(id)!.reject(new Error('The workbench closed'));
      }, 1000);
      served.postMessage({ id, path } satisfies WorkbenchFileRequest);
    });
  };
}
