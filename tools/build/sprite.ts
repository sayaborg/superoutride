import { PNG } from 'pngjs';
import { openContent, openContentToRead } from '../node/node-content-store.js';
import { reportError } from '../node/authoring-io.js';
import { requireInput } from '../authoring/authoring-error.js';
import { spriteImportChanges, spriteSourceNameFault, SPRITE_SOURCES_DIRECTORY } from '../graphics/sprite-import.js';

/**
 * The sprite command: the sprite operations over `content/`. `import` makes a course image master from a
 * saved source and recipe (`content/sprite-sources/<name>.png` and `.json`), or from every source with `--all`, and
 * writes it as its named file, and its reflection as `<name>-mirrored` when the recipe mirrors it, removing a reflection
 * it no longer makes (`spriteImportChanges`); with `--check` it writes nothing and fails naming each of those changes.
 */
const USAGE = 'Usage: npm run sprite -- import <name> | --all [--check]';

const [verb, ...args] = process.argv.slice(2);
try {
  const check = args.includes('--check');
  const subjects = args.filter((arg) => arg !== '--check');
  requireInput(verb === 'import' && subjects.length === 1 && args.length - subjects.length <= 1, '/arguments', USAGE);
  using writing = check ? null : await openContent('npm run sprite', 'author');
  using reading = writing ? null : openContentToRead('npm run sprite');
  const { store } = (writing ?? reading)!;
  const names =
    subjects[0] === '--all'
      ? (await store.list(SPRITE_SOURCES_DIRECTORY))
          .filter((file) => file.endsWith('.json'))
          .map((file) => file.slice(0, -'.json'.length))
      : subjects;
  const misnamed = names.map(spriteSourceNameFault).filter((fault) => fault !== null);
  requireInput(!misnamed.length, '/arguments', misnamed.join('; '));
  // The one change set, which `--check` reports and an import applies.
  const changes: Awaited<ReturnType<typeof spriteImportChanges>> = [];
  for (const name of names) changes.push(...(await spriteImportChanges(store, name, PNG)));
  const saved = new Set((await store.list('images')).map((file) => `images/${file}`));
  const named = (kept: (change: (typeof changes)[number]) => boolean) =>
    changes.filter(kept).map((change) => `content/${change.path}`);
  const changed = named((change) => change.bytes !== null && saved.has(change.path)),
    missing = named((change) => change.bytes !== null && !saved.has(change.path)),
    removed = named((change) => change.bytes === null);
  if (check && changes.length) {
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
        ...removed.map((path) => diagnostic(path, 'is a reflection its source no longer makes')),
      ],
    });
  }
  await writing?.apply(changes);
  console.log(JSON.stringify({ ok: true, checked: check, changed, missing, removed }));
} catch (error) {
  // An operation's or the PNG decoder's refusal is the caller's input error.
  reportError(
    error instanceof RangeError
      ? { diagnostics: [{ kind: 'tool', code: 'invalid_input', path: '/arguments', message: error.message }] }
      : error,
  );
}
