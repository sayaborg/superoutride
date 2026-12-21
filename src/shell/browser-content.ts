import { loadContentManifest, type ContentDelivery, type ContentTransport } from '../content/content-delivery.js';
import {
  WORKBENCH_DELIVERY,
  WORKBENCH_REQUEST,
  type WorkbenchFileAnswer,
  type WorkbenchFileRequest,
} from '../content/workbench-delivery.js';

/** Seconds a page opened by the workbench waits for its delivery. */
const WORKBENCH_TIMEOUT_SECONDS = 10;

let delivery: Promise<ContentDelivery> | undefined;

/**
 * The page's delivery. A page with the `workbench` parameter takes the delivery of the workbench page that opened it,
 * through the same manifest and digest checks; without that page it fails. Every other page fetches `../delivery/`.
 */
export function browserContent() {
  const root = new URL('../delivery/', import.meta.url);
  return (delivery ??= loadContentManifest(root, isWorkbenchRun() ? workbenchTransport(root) : undefined));
}

/**
 * Whether this page runs a local build with the originals ([Development](../../docs/development.md#local-originals)):
 * such a build lists them in `originals.json` beside its delivery. A published build has no such file.
 */
export async function isOriginalsBuild(): Promise<boolean> {
  try {
    return (await fetch(new URL('../originals.json', import.meta.url), { cache: 'no-store' })).ok;
  } catch {
    return false;
  }
}

/** Whether this page runs the workbench's build. */
export function isWorkbenchRun(): boolean {
  return new URLSearchParams(location.search).has('workbench');
}

/**
 * Each requested file's bytes, asked by path under `root` on the port the opening workbench sends once: it serves the
 * delivery held for this page, so a later compile does not change it. A request fails once the workbench has closed.
 */
function workbenchTransport(root: URL): ContentTransport {
  const workbench = window.opener as Window | null;
  const port = new Promise<MessagePort>((resolve, reject) => {
    if (!workbench) {
      reject(new Error('No workbench: this page was not opened by the workbench'));
      return;
    }
    const timer = setTimeout(
      () => reject(new Error('The workbench did not send its build')),
      WORKBENCH_TIMEOUT_SECONDS * 1000,
    );
    const receive = ({ data, source, origin, ports }: MessageEvent) => {
      if (source !== workbench || origin !== location.origin || data?.type !== WORKBENCH_DELIVERY) return;
      clearTimeout(timer);
      removeEventListener('message', receive);
      resolve(ports[0]!);
    };
    addEventListener('message', receive);
    workbench.postMessage({ type: WORKBENCH_REQUEST }, location.origin);
  });
  // The requests waiting for an answer, by id; a watch while any wait fails them all once the workbench closes.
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
    if (workbench!.closed) throw new Error('The workbench closed');
    const id = ++requests;
    return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
      waiting.set(id, { resolve, reject });
      watch ??= setInterval(() => {
        if (!workbench!.closed) return;
        for (const id of [...waiting.keys()]) end(id)!.reject(new Error('The workbench closed'));
      }, 1000);
      served.postMessage({ id, path } satisfies WorkbenchFileRequest);
    });
  };
}
