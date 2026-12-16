import { readdir, readFile, rm } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { formatSavedJson } from '../../src/content/saved-json.js';
import { atomicWrite, reportError } from '../course/authoring-io.js';
import { drawPuffPictures, puffPictureNamesOf, type PuffPictureKind } from '../graphics/drawn/puffs.js';
import { createNodeContentStore } from './node-content-store.js';
import { writeDrawnSprite } from './drawn-sprite.js';

/**
 * The puff pictures command: `npm run puff-pictures` draws every puff picture deterministically from the puff document's
 * kinds (`content/puffs/default.json`: each kind's particles, dot size and the diameters its life passes through) as a
 * production-only source with its recipe under `content/sprite-sources/`, makes its course image as `npm run sprite --
 * import` does, writes each kind's picture names into the document and removes every other puff picture.
 */
const content = new URL('../../content/', import.meta.url);
const documentPath = new URL('puffs/default.json', content).pathname;
const store = createNodeContentStore();

try {
  const document = JSON.parse(await readFile(documentPath, 'utf8')) as {
    kinds: Record<string, PuffPictureKind & { pictures: string[][] }>;
  };
  const written: string[] = [];
  const drawn = drawPuffPictures(document.kinds);
  for (const { name, raster, palettes } of drawn)
    written.push(await writeDrawnSprite(content, store, PNG, name, raster, palettes));
  for (const [name, kind] of Object.entries(document.kinds)) kind.pictures = puffPictureNamesOf(name, kind);
  await atomicWrite(documentPath, formatSavedJson(document));
  // Every other puff picture, its image and its source, is gone.
  const kept = new Set(drawn.map((picture) => picture.name));
  const removed: string[] = [];
  for (const folder of ['images', 'sprite-sources'])
    for (const file of await readdir(new URL(`${folder}/`, content)))
      if (file.startsWith('puff-') && !kept.has(file.replace(/\.(json|png)$/, ''))) {
        await rm(new URL(`${folder}/${file}`, content));
        removed.push(`content/${folder}/${file}`);
      }
  console.log(JSON.stringify({ ok: true, written, removed }));
} catch (error) {
  reportError(error);
}
