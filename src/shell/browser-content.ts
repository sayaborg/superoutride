import { loadContentManifest, type ContentDelivery, type ContentTransport } from '../content/content-delivery.js';
import { servedTransport, WORKBENCH_DELIVERY, WORKBENCH_REQUEST } from '../content/workbench-delivery.js';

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
 * Each requested file's bytes, from the delivery the opening workbench holds for this page and serves on the port it
 * sends once (`servedTransport`), so a later compile does not change it. A request fails once the workbench has closed.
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
  return servedTransport(root, port, () => workbench!.closed);
}
