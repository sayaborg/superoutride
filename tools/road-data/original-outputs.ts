/**
 * What a conversion writes ([Raising the originals again](../../docs/original-road-data.md#raising-the-originals-again)):
 * the files it raises from the ROMs, each by its path in the originals' place, saved or compared together.
 */
import { openContent, openContentToRead, type OpenContent } from '../node/node-content-store.js';
import type { ContentStore } from '../authoring/content-store.js';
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

/** The content a raise compares its outputs with, and, opened by a command that writes them (`openContent`), writes. */
export interface OriginalsContent extends Disposable {
  readonly store: ContentStore;
  /** Null for a check, which writes nothing. */
  readonly apply: OpenContent['apply'] | null;
}

/**
 * The content under `root`, the repository's where none is given, for a raise by `command`: read alone for a check, else
 * opened to write before anything is compared.
 */
export async function originalsContent(command: string, check: boolean, root?: URL): Promise<OriginalsContent> {
  const named = `npm run road-data -- ${command}`;
  return check ? { ...openContentToRead(named, root), apply: null } : openContent(named, 'road data', root);
}

/** The authored surface materials of `store`, which the courses' grids are read on (`clearGrids`). */
export async function authoredMaterials(store: ContentStore) {
  const path = 'materials/surface.json';
  const document: unknown = JSON.parse(new TextDecoder().decode(await store.read(path)));
  return requireLoaded(compileSurfaceMaterials([await authoredDocumentSource('surface', `content/${path}`, document)]));
}

/**
 * A conversion's outputs and report from `set`, the shadows at its standing pictures' feet taken ([Shadows at the
 * feet](../../docs/original-road-data.md#shadows-at-the-feet)) and told in its report (`footShadows`), its courses' grids laid
 * where their places are clear and told in it too (`grids`, `clearGrids`), and its courses
 * as they are written, each read as the program reads one, by its id.
 */
export async function raise(
  conversion: Conversion,
  set: RomSet,
  materials: Awaited<ReturnType<typeof authoredMaterials>>,
) {
  const { outputs, report } = conversion(set);
  const footShadows = takeFootShadows(outputs);
  const grids = await clearGrids(outputs, materials);
  const courses = new Map(
    outputs.courses.map(({ name }) => {
      const place = `courses/${name}.course.json`;
      return [name, requireLoaded(readCourseDocumentBytes(outputs.bytes(place), originalFile(place)))];
    }),
  );
  return { outputs, courses, report: { ...report, footShadows, grids } };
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
 * nothing. A committed file that cannot be read is a failure, never taken as missing.
 */
export async function settleOutputs(outputs: OriginalOutputs, store: ContentStore): Promise<OutputsSettled> {
  const saved = new Set(await store.paths(ORIGINALS_PLACE));
  const changed: string[] = [],
    missing: string[] = [],
    writes = new Map<string, Uint8Array>();
  for (const place of outputs.paths) {
    const file = `${ORIGINALS_PLACE}/${place}`,
      bytes = outputs.bytes(place);
    const committed = saved.has(file) ? await store.read(file) : null;
    if (committed && same(committed, bytes)) continue;
    (committed ? changed : missing).push(place);
    writes.set(place, bytes);
  }
  return Object.freeze({ files: outputs.paths.length, changed, missing, writes });
}

/**
 * The originals' place made what every check found it should be: each file of `writes` written and each of `removals`
 * removed, as one change set, all or none.
 */
function writeOriginals(
  apply: OpenContent['apply'],
  writes: ReadonlyMap<string, Uint8Array>,
  removals: readonly string[] = [],
) {
  return apply([
    ...[...writes].map(([place, bytes]) => ({ path: `${ORIGINALS_PLACE}/${place}`, bytes })),
    ...removals.map((place) => ({ path: `${ORIGINALS_PLACE}/${place}`, bytes: null })),
  ]);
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
async function placedOriginals(store: ContentStore): Promise<string[]> {
  const paths = await store.paths(ORIGINALS_PLACE);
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
  /** The courses, by id, whose document or images it changes. */
  readonly changed: readonly string[];
}

const COURSE = /^courses\/(.+)\.course\.json$/;

/**
 * The originals raised, judged once ([Raising the originals again](../../docs/original-road-data.md#raising-the-originals-again)):
 * a raise is sound when every conversion ran, no two write one file and K's table (`judged`, its pictures' ids) judges
 * only pictures some original draws. What is not sound is a fault and nothing is written. A sound raise is written,
 * the place made exactly its outputs, a file no conversion writes removed; for a check, nothing is written and it is
 * ok only where the place already is so, each file that differs, is missing or is extra named. A course changed or
 * removed is named, and a raise written that did either asks for the measuring again.
 */
export async function concludeOriginals(
  raised: Raised,
  { store, apply }: Pick<OriginalsContent, 'store' | 'apply'>,
  judged: Iterable<string> = spriteTable().keys(),
) {
  const { failed, writers, writes, drawn, changed } = raised,
    check = apply === null;
  const ran = failed.length === 0;
  const diagnostic = (path: string, message: string) => ({ kind: 'tool', code: 'invalid_input', path, message });
  // Which files no conversion writes, and which pictures none draws, can be told only once every conversion has run.
  const extra = ran ? (await placedOriginals(store)).filter((place) => !writers.has(place)) : null;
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
  if (written) await writeOriginals(apply, writes, extra!);
  const diagnostics = [...faults, ...differences];
  const changedCourses = [...changed, ...(extra ?? []).flatMap((place) => COURSE.exec(place)?.[1] ?? [])].sort();
  return {
    ok: sound && (!check || (writes.size === 0 && differences.length === 0)),
    checked: check,
    written,
    failed,
    extra,
    changedCourses,
    measure: written && changedCourses.length ? 'npm run measure -- generate' : null,
    ...(diagnostics.length ? { diagnostics } : {}),
  };
}

/**
 * A conversion's command, taking `--check` and the zips of the original whose ROMs it reads (`source`): its outputs
 * compared, then those that differ written together (`writeOriginals`), or with `--check` none, and its report with what
 * changed; a check that differs fails naming every file.
 */
export const conversionCommand = (name: string, conversion: Conversion, source: RomSource): RoadDataCommand =>
  command(
    { ...zipOptions(source), '--check': 'flag' },
    async function* (given) {
      const check = given.has('--check');
      using content = await originalsContent(name, check);
      const { zips, set } = await readSource(source, given);
      const { outputs, report } = await raise(conversion, set, await authoredMaterials(content.store));
      const settled = await settleOutputs(outputs, content.store);
      const diagnostics = check ? outputsDiagnostics(settled) : [];
      if (diagnostics.length) throw Object.assign(new Error('The conversion differs'), { diagnostics });
      if (content.apply) await writeOriginals(content.apply, settled.writes);
      yield { ok: true, zips, ...report, checked: check, outputs: told(settled) };
    },
    [source],
  );
