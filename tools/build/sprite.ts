import { PNG } from 'pngjs';
import { createNodeContentStore } from './node-content-store.js';
import { reportError } from '../course/authoring-io.js';
import { requireInput } from '../authoring/authoring-error.js';
import { importedImageFiles, importSpriteSource, SPRITE_SOURCES_DIRECTORY } from '../graphics/sprite-import.js';

/**
 * The sprite command: the workbench's sprite operations over `content/`. `import` makes a course image master from a
 * saved source and recipe (`content/sprite-sources/<name>.png` and `.json`), or from every source with `--all`, and
 * writes it as its named file, and its reflection as `<name>-mirrored` when the recipe mirrors it; with `--check` it
 * compares every file with the saved one and writes nothing, failing and naming each that differs or is missing.
 */
const USAGE = 'Usage: npm run sprite -- import <name> | --all [--check]';
const store = createNodeContentStore();

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, k) => byte === b[k]);
const saved = (path: string) =>
  store.read(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });

const [verb, ...args] = process.argv.slice(2);
try {
  const check = args.includes('--check');
  const subjects = args.filter((arg) => arg !== '--check');
  requireInput(verb === 'import' && subjects.length === 1 && args.length - subjects.length <= 1, '/arguments', USAGE);
  const names =
    subjects[0] === '--all'
      ? (await store.list(SPRITE_SOURCES_DIRECTORY))
          .filter((file) => file.endsWith('.json'))
          .map((file) => file.slice(0, -'.json'.length))
      : subjects;
  const images: string[] = [],
    changed: string[] = [],
    missing: string[] = [];
  for (const name of names) {
    const { recipe, master } = await importSpriteSource(store, name, PNG);
    for (const file of importedImageFiles(recipe, master)) {
      const path = `content/${file.path}`,
        committed = await saved(file.path);
      images.push(path);
      if (committed && same(committed, file.bytes)) continue;
      (committed ? changed : missing).push(path);
      if (!check) await store.write(file.path, file.bytes);
    }
  }
  if (check && (changed.length || missing.length)) {
    const diagnostic = (path: string, message: string) => ({
      kind: 'tool',
      code: 'invalid_input',
      path: `/${path}`,
      message: `${path} ${message}`,
    });
    throw Object.assign(new Error('The import differs'), {
      diagnostics: [
        ...changed.map((path) => diagnostic(path, "is not its source's import")),
        ...missing.map((path) => diagnostic(path, 'is missing')),
      ],
    });
  }
  console.log(JSON.stringify({ ok: true, checked: check, images, changed, missing }));
} catch (error) {
  // An operation's or the PNG decoder's refusal is the caller's input error.
  reportError(
    error instanceof RangeError
      ? { diagnostics: [{ kind: 'tool', code: 'invalid_input', path: '/arguments', message: error.message }] }
      : error,
  );
}
