/**
 * What a conversion writes ([Raising the originals again](../../docs/original-road-data.md#raising-the-originals-again)):
 * the files it raises from the ROMs, each by its path in the originals' place, saved or compared together.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyContentChanges, createNodeContentStore, ioFailure } from '../node/node-content-store.js';
import { ORIGINALS_PLACE } from '../authoring/content-places.js';
import type { RomSet, RomSource } from './shared/rom-set.js';
import { command, readSource, zipOptions, type RoadDataCommand } from './road-data-commands.js';
import { originalFile, OriginalOutputs, type Conversion } from './shared/conversion.js';
import { takeFootShadows } from './shared/foot-shadows.js';
import { clearGrids } from './shared/clear-grids.js';
import { compileSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { authoredDocumentSource } from '../../src/content/document-catalog.js';
import { readCourseDocumentBytes } from '../../src/course/course-document.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { spriteTable } from './shared/sprite-rules.js';

/** The content of the working directory. */
const contentRoot = () => pathToFileURL(`${path.resolve('content')}/`);

/** The authored surface materials, which the courses' grids are read on (`clearGrids`). */
async function authoredMaterials() {
  const path = 'content/materials/surface.json';
  const source = await authoredDocumentSource('surface', path, JSON.parse(await readFile(path, 'utf8')));
  return requireLoaded(compileSurfaceMaterials([source]));
}

/**
 * A conversion's outputs and report from `set`, the shadows at its standing pictures' feet taken ([Shadows at the
 * feet](../../docs/original-road-data.md#shadows-at-the-feet)) and told in its report (`footShadows`), and its courses
 * as they are written, each read as the program reads one, by its id.
 */
export async function raise(conversion: Conversion, set: RomSet) {
  const { outputs, report } = conversion(set);
  const footShadows = takeFootShadows(outputs);
  await clearGrids(outputs, await authoredMaterials());
  const courses = new Map(
    outputs.courses.map(({ name }) => {
      const place = `courses/${name}.course.json`;
      return [name, requireLoaded(readCourseDocumentBytes(outputs.bytes(place), originalFile(place)))];
    }),
  );
  return { outputs, courses, report: { ...report, footShadows } };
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
 * The originals' place made what every check found it should be: each file of `writes` written and each of `removals`
 * removed, as one change set (`applyContentChanges`), all or none.
 */
export function writeOriginals(writes: ReadonlyMap<string, Uint8Array>, removals: readonly string[] = []) {
  return applyContentChanges(
    [
      ...[...writes].map(([place, bytes]) => ({ path: `${ORIGINALS_PLACE}/${place}`, bytes })),
      ...removals.map((place) => ({ path: `${ORIGINALS_PLACE}/${place}`, bytes: null })),
    ],
    // The `content/` the place was read from (`originalFile`).
    contentRoot(),
  );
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

/** Every file in the originals' place, by its path there; none where the place is not there yet. */
async function placedOriginals(): Promise<string[]> {
  const paths = await createNodeContentStore(contentRoot()).paths(ORIGINALS_PLACE);
  return paths.map((found) => found.slice(ORIGINALS_PLACE.length + 1));
}

/**
 * What raising every original gave: the conversions that failed, by name; each output's writers, by its path; the
 * outputs that differ from the committed files, the bytes each is to become; and the pictures some original draws, by
 * their table keys (`tableKey`).
 */
export interface Raised {
  readonly failed: readonly string[];
  readonly writers: ReadonlyMap<string, readonly string[]>;
  readonly writes: ReadonlyMap<string, Uint8Array>;
  readonly drawn: ReadonlySet<string>;
}

/**
 * The originals raised, judged once ([Raising the originals again](../../docs/original-road-data.md#raising-the-originals-again)):
 * a raise is sound when every conversion ran, no two write one file and K's table (`judged`, its pictures' ids) judges
 * only pictures some original draws. What is not sound is a fault and nothing is written. A sound raise is written,
 * the place made exactly its outputs, a file no conversion writes removed; with `check`, nothing is written and it is
 * ok only where the place already is so, each file that differs, is missing or is extra named.
 */
export async function concludeOriginals(
  raised: Raised,
  check: boolean,
  judged: Iterable<string> = spriteTable().keys(),
) {
  const { failed, writers, writes, drawn } = raised;
  const ran = failed.length === 0;
  const diagnostic = (path: string, message: string) => ({ kind: 'tool', code: 'invalid_input', path, message });
  // Which files no conversion writes, and which pictures none draws, can be told only once every conversion has run.
  const extra = ran ? (await placedOriginals()).filter((place) => !writers.has(place)) : null;
  const faults = [
    ...[...writers]
      .filter(([, names]) => names.length > 1)
      .map(([place, names]) =>
        diagnostic(`/${originalFile(place)}`, `${originalFile(place)} is written by ${names.join(' and ')}`),
      ),
    ...(ran ? [...judged].filter((id) => !drawn.has(id)) : []).map((id) =>
      diagnostic(
        `/tools/road-data/shared/sprite-table.json/pictures/${id}`,
        `K's table judges ${id}, a picture no original draws`,
      ),
    ),
  ];
  const sound = ran && faults.length === 0;
  const differences = check && extra ? outputsDiagnostics({ changed: [], missing: [] }, extra) : [];
  const written = sound && !check;
  if (written) await writeOriginals(writes, extra!);
  const diagnostics = [...faults, ...differences];
  return {
    ok: sound && (!check || (writes.size === 0 && differences.length === 0)),
    checked: check,
    written,
    failed,
    extra,
    ...(diagnostics.length ? { diagnostics } : {}),
  };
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
