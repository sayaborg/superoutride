import { contentDigest } from '../../src/core/content-digest.js';
import { requireLoaded, type ContentKind } from '../../src/content/content-load-error.js';
import { CONTENT_MANIFEST_FORMAT, readContentManifest, type ContentEntry } from '../../src/content/content-manifest.js';
import type { DeliveredFile } from './compile-content.js';

function contentPath(kind: ContentKind, id: string, sha256: string): string {
  switch (kind) {
    case 'vehicle':
      return `vehicles/${id}.json`;
    case 'vehicle-listing':
      return `vehicle-listings/${id}.json`;
    case 'vehicle-sprite-set':
      return `sprites/${id}.json`;
    case 'vehicle-sprite-index':
      return 'vehicle-sprite-index.json';
    case 'driving':
      return `driving/${id}.json`;
    case 'material':
      return `materials/${id}.json`;
    case 'engine-sound':
      return `engine-sounds/${id}.json`;
    case 'surface-sound':
      return `surface-sounds/${id}.json`;
    case 'audio':
      return `audio/${id}.json`;
    case 'puffs':
      return `puffs/${id}.json`;
    case 'recording':
      return `recordings/${id}.m4a`;
    case 'music':
      return `music/${id}.json`;
    case 'image':
      return `images/${sha256}.json`;
    case 'screen-picture':
      return `screen-pictures/${id}.json`;
    case 'course':
      return `courses/${id}.course.json`;
    case 'course-index':
      return 'course-index.json';
    case 'front-end':
      return `front-end/${id}.json`;
    case 'explosion':
      return `explosions/${id}.json`;
    case 'explosion-picture':
      return `explosion-pictures/${id}.json`;
    case 'class':
      return `classes/${id}.class.json`;
    case 'series':
      return `series/${id}.series.json`;
    case 'reference-times':
      return `reference-times/${id}.json`;
    case 'racing-line':
      return `racing-lines/${id}.json`;
    case 'engine-loudness':
      return `engine-loudness/${id}.json`;
  }
}

/**
 * The delivery layout, its sole authority: each delivered file's bytes at its path, and `manifest.json` indexing them.
 * The manifest comes last. Consumers resolve logical identities through it. The compile names each kind and ID once,
 * and the manifest admits no name twice. `digest` is each file's SHA-256 (one that keeps digests saves hashing again).
 */
export async function layoutDelivery(
  files: readonly DeliveredFile[],
  digest: (bytes: Uint8Array<ArrayBuffer>) => Promise<string> = contentDigest,
): Promise<ReadonlyMap<string, Uint8Array<ArrayBuffer>>> {
  const entries: ContentEntry[] = [];
  const layout = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const { kind, id, bytes } of files) {
    const sha256 = await digest(bytes);
    const path = contentPath(kind, id, sha256);
    entries.push({ kind, id, path, sha256, size: bytes.length });
    layout.set(path, bytes);
  }
  const manifest = { ...CONTENT_MANIFEST_FORMAT, files: entries };
  requireLoaded(readContentManifest(manifest));
  layout.set('manifest.json', new TextEncoder().encode(JSON.stringify(manifest) + '\n'));
  return layout;
}
