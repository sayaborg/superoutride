/**
 * What a conversion writes ([Raising the originals again](../../docs/original-road-data.md#raising-the-originals-again)):
 * the files it raises from the ROMs, each by its path in the originals' place, saved or compared together.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AuthoringError } from '../authoring/authoring-error.js';
import type { RomSet, RomSource } from './shared/rom-set.js';
import { command, readSource, zipOptions, type RoadDataCommand } from './road-data-commands.js';
import { originalFile, OriginalOutputs, type Conversion } from './shared/conversion.js';
import { takeFootShadows } from './shared/foot-shadows.js';
import { clearGrids } from './shared/clear-grids.js';
import { compileSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { authoredDocumentSource } from '../../src/content/document-catalog.js';
import { requireLoaded } from '../../src/content/content-load-error.js';

/**
 * A conversion's outputs and report from `set`, the shadows at its standing pictures' feet taken ([Shadows at the
 * feet](../../docs/original-road-data.md#shadows-at-the-feet)) and told in its report (`footShadows`).
 */
/** The authored surface materials, which the courses' grids are read on (`clearGrids`). */
async function authoredMaterials() {
  const path = 'content/materials/surface.json';
  const source = await authoredDocumentSource('surface', path, JSON.parse(await readFile(path, 'utf8')));
  return requireLoaded(compileSurfaceMaterials([source]));
}

export async function raise(conversion: Conversion, set: RomSet) {
  const { outputs, report } = conversion(set);
  const footShadows = takeFootShadows(outputs);
  await clearGrids(outputs, await authoredMaterials());
  return { outputs, report: { ...report, footShadows } };
}

/**
 * The outputs that differ from the committed files, and those not committed; each a path in the originals' place.
 * `writes` holds the bytes each of them is to become.
 */
export interface OutputsSettled {
  readonly files: number;
  readonly changed: readonly string[];
  readonly missing: readonly string[];
  readonly writes: ReadonlyMap<string, Uint8Array>;
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, k) => byte === b[k]);

/** An I/O failure at a file of the originals' place, as a diagnostic naming it and its code, its cause kept. */
const ioFailure = (file: string, what: string, error: unknown) =>
  new AuthoringError(
    [
      {
        kind: 'tool',
        code: 'io_failed',
        path: `/${file}`,
        message: `${file} cannot be ${what} (${(error as NodeJS.ErrnoException).code ?? error})`,
      },
    ],
    { cause: error },
  );

/**
 * Every output compared with its committed file, naming every difference and every file not committed; it writes
 * nothing. A committed file that cannot be read (but missing) is a failure naming it, never taken as missing.
 */
export async function settleOutputs(outputs: OriginalOutputs): Promise<OutputsSettled> {
  const changed: string[] = [],
    missing: string[] = [],
    writes = new Map<string, Uint8Array>();
  for (const place of outputs.paths) {
    const file = originalFile(place),
      bytes = outputs.bytes(place);
    let committed: Uint8Array | null;
    try {
      committed = await readFile(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw ioFailure(file, 'read', error);
      committed = null;
    }
    if (committed && same(committed, bytes)) continue;
    (committed ? changed : missing).push(place);
    writes.set(place, bytes);
  }
  return Object.freeze({ files: outputs.paths.length, changed, missing, writes });
}

/**
 * The originals' place made what every check found it should be, together: each file of `writes` written and each of
 * `removals` removed, only once every new file is written beside its place. A write that fails leaves the place as it
 * was, naming the file; the replacing renames come last.
 */
export async function writeOriginals(writes: ReadonlyMap<string, Uint8Array>, removals: readonly string[] = []) {
  const staged: [temporary: string, file: string][] = [];
  try {
    for (const [place, bytes] of writes) {
      const file = originalFile(place),
        temporary = `${file}.${randomUUID()}.tmp`;
      try {
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(temporary, bytes);
      } catch (error) {
        throw ioFailure(file, 'written', error);
      }
      staged.push([temporary, file]);
    }
    for (const [temporary, file] of staged)
      await rename(temporary, file).catch((error: unknown) => {
        throw ioFailure(file, 'written', error);
      });
    for (const place of removals)
      await rm(originalFile(place)).catch((error: unknown) => {
        throw ioFailure(originalFile(place), 'removed', error);
      });
  } finally {
    for (const [temporary] of staged) await rm(temporary, { force: true });
  }
}

/** What a settlement tells: its counts and the files changed and missing, without their bytes. */
export const told = ({ files, changed, missing }: OutputsSettled) => ({ files, changed, missing });

/** A check that found differences, as diagnostics naming each file. */
export function outputsDiagnostics(
  settled: Pick<OutputsSettled, 'changed' | 'missing'>,
  extra: readonly string[] = [],
) {
  const diagnostic = (place: string, message: string) => ({
    kind: 'tool',
    code: 'invalid_input',
    path: `/${originalFile(place)}`,
    message: `${originalFile(place)} ${message}`,
  });
  return [
    ...settled.changed.map((place) => diagnostic(place, "is not the ROMs'")),
    ...settled.missing.map((place) => diagnostic(place, 'is missing')),
    ...extra.map((place) => diagnostic(place, 'is written by no conversion')),
  ];
}

/** Every file in the originals' place, by its path there. */
export async function placedOriginals(): Promise<string[]> {
  const root = originalFile('');
  return (await readdir(root, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

/**
 * A conversion's command, taking `--check` and the zips of the original whose ROMs it reads (`source`): its outputs
 * compared, then those that differ written together (`writeOriginals`), or with `--check` none, and its report with what
 * changed; a check that differs fails naming every file.
 */
export const conversionCommand = (conversion: Conversion, source: RomSource): RoadDataCommand =>
  command(
    { ...zipOptions(source), '--check': 'flag' },
    async function* (given) {
      const check = given.has('--check');
      const { zips, set } = await readSource(source, given);
      const { outputs, report } = await raise(conversion, set);
      const settled = await settleOutputs(outputs);
      const diagnostics = check ? outputsDiagnostics(settled) : [];
      if (diagnostics.length) throw Object.assign(new Error('The conversion differs'), { diagnostics });
      if (!check) await writeOriginals(settled.writes);
      yield { ok: true, zips, ...report, checked: check, outputs: told(settled) };
    },
    [source],
  );
