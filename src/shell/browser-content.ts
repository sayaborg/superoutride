import { loadContentManifest, type ContentDelivery } from '../content/content-delivery.js';

let delivery: Promise<ContentDelivery> | undefined;

/** The page's delivery, its build's. */
export const browserContent = () => (delivery ??= loadContentManifest(new URL('../delivery/', import.meta.url)));

/**
 * Whether this page runs a local build with the originals
 * ([Development](../../docs/guide/development.md#local-originals)): such a build lists them in `originals.json` beside
 * its delivery. A published build has no such file.
 */
export async function isOriginalsBuild(): Promise<boolean> {
  try {
    return (await fetch(new URL('../originals.json', import.meta.url), { cache: 'no-store' })).ok;
  } catch {
    return false;
  }
}
