import { readFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { contentDigest } from '../../src/core/content-digest.js';
import { readChangeArchive } from '../authoring/change-archive.js';
import { contentWriter, imagePath, inOriginalsPlace, readContentPlaces } from '../authoring/content-places.js';
import { compileContent } from '../authoring/compile-content.js';
import type { ContentStore } from '../authoring/content-store.js';
import { createLayeredStore } from '../authoring/layered-store.js';
import { staleMeasurements } from '../authoring/measure.js';
import {
  equalBytes,
  spriteImportChanges,
  spriteSourceNameFault,
  SPRITE_SOURCES_DIRECTORY,
} from '../graphics/sprite-import.js';
import { reflectionName } from '../graphics/sprite-mirror.js';
import { reportError } from '../node/authoring-io.js';
import { AuthoringError, requireInput } from '../authoring/authoring-error.js';
import { openContent } from '../node/node-content-store.js';

/**
 * Apply an editing page's archive of changes to `content/` ([Development](../../docs/development.md#applying-changes)).
 * Everything is checked before anything is written, on the checkout seen through the archive: each changed file's
 * digest in the checkout is the one the archive names (an added file must not exist), every changed file is an author's, every sprite source the archive adds or changes imports again here to course images whose names lie outside
 * the originals' place, and the content compiles. Those images are this import's, never the archive's: `<name>` and,
 * with `mirror`, `<name>-mirrored`, a `-mirrored` the import no longer makes being deleted (`spriteImportChanges`, the
 * sprite command's own change set). Then it writes the one change set all or nothing, prints what it wrote, deleted and
 * imported and each picture whose bytes differ from the archive's, and last the courses whose measured products are
 * stale, found without solving or running anything.
 */
const USAGE = 'Usage: npm run apply-changes -- <archive.zip>';

const [file, ...args] = process.argv.slice(2);
try {
  requireInput(file && !args.length, '/arguments', USAGE);
  const read = readChangeArchive(new Uint8Array(await readFile(file!)));
  requireInput(read.ok, '/archive', read.ok ? '' : read.diagnostics.map((d) => d.message).join('; '));
  const { commit, changes } = read.value;
  using content = await openContent('npm run apply-changes', 'author');
  const { store } = content;

  const others = changes.filter((change) => contentWriter(change.path) !== 'author').map((change) => change.path);
  requireInput(!others.length, '/archive', `The archive changes files that are not an author's: ${others}`);
  const moved: string[] = [];
  for (const change of changes) {
    const found = await digestInCheckout(store, change.path);
    if (found !== change.base)
      moved.push(`${change.path} (${change.base === null ? 'added, but it exists' : 'changed in the checkout since'})`);
  }
  requireInput(!moved.length, '/archive', `The checkout differs from build ${commit}: ${moved.join('; ')}`);

  // The sprite sources the archive adds or changes; their course images are this checkout's import, not the archive's.
  const sources = [
    ...new Set(
      changes
        .filter((change) => change.bytes && change.path.startsWith(`${SPRITE_SOURCES_DIRECTORY}/`))
        .map((change) => change.path.slice(SPRITE_SOURCES_DIRECTORY.length + 1).replace(/\.(png|json)$/, '')),
    ),
  ];
  const misnamed = sources.map(spriteSourceNameFault).filter((fault) => fault !== null);
  requireInput(!misnamed.length, '/archive', `Sprite sources the archive adds are misnamed: ${misnamed.join('; ')}`);
  const imagesOf = (name: string) => [`images/${name}.json`, `images/${reflectionName(name)}.json`];
  const ownImages = new Set(sources.flatMap(imagesOf));
  const places = await readContentPlaces(store);
  const taken = sources
    .flatMap((name) => [name, reflectionName(name)])
    .filter((name) => inOriginalsPlace(imagePath(places, name)));
  requireInput(
    !taken.length,
    '/archive',
    `Sprite sources would write pictures the originals hold: ${taken.join(', ')}`,
  );

  // The checkout seen through the archive's files (its images of those sources aside), then through this import.
  const overlay = new Map<string, Uint8Array<ArrayBuffer> | null>(
    changes.filter((change) => !ownImages.has(change.path)).map((change) => [change.path, change.bytes]),
  );
  const seen = createLayeredStore(store, overlay);
  const imported: string[] = [];
  for (const name of sources) {
    // A source that does not import (a PNG that does not decode, a file the archive deletes) is named; a recipe that
    // does not admit names its document in its own diagnostics.
    const made = await spriteImportChanges(seen, name, PNG).catch((error: unknown) => {
      if ((error as { diagnostics?: unknown }).diagnostics) throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw new AuthoringError(
        [
          {
            kind: 'tool',
            code: 'invalid_input',
            path: '/archive',
            message: `Sprite source ${name} (content/${SPRITE_SOURCES_DIRECTORY}/${name}.png and .json) does not import; nothing is written: ${message}`,
          },
        ],
        { cause: error },
      );
    });
    for (const { path, bytes } of made) {
      overlay.set(path, bytes);
      imported.push(path);
    }
  }
  // The archive's own pictures of those sources that this import makes otherwise: each is named in the PR.
  const differing: string[] = [];
  for (const change of changes) {
    if (!ownImages.has(change.path)) continue;
    const ours = await seen.read(change.path).catch(() => null);
    if (!(ours && change.bytes ? equalBytes(ours, change.bytes) : ours === change.bytes)) differing.push(change.path);
  }
  const compiled = await compileContent(seen);
  requireInput(
    compiled.ok,
    '/archive',
    compiled.ok ? '' : `The content would not compile; nothing is written: ${JSON.stringify(compiled.diagnostics)}`,
  );

  // Every target is checked above; the one change set is written all or nothing.
  const all = [...overlay].map(([path, bytes]) => ({ path, bytes }));
  await content.apply(all);
  const written = all.filter((change) => change.bytes && !imported.includes(change.path)).map((change) => change.path),
    deleted = all.filter((change) => !change.bytes).map((change) => change.path);
  // Pictures this checkout's import makes otherwise than the archive's: name each in the PR.
  console.log(JSON.stringify({ ok: true, build: commit, written, deleted, imported, differing }));
  const stale = await staleMeasurements(store, compiled.value);
  console.log(JSON.stringify({ measure: stale.courses, engineLoudness: stale.loudness, stale: stale.reasons }));
} catch (error) {
  reportError(error);
}

/** The digest of `path` in the checkout, or null without the file. */
async function digestInCheckout(store: ContentStore, path: string): Promise<string | null> {
  try {
    return await contentDigest(await store.read(path));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
