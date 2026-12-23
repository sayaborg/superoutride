/**
 * Every original raised again from its ROM zips at once
 * ([Raising the originals again](../../docs/originals/README.md#raising-the-originals-again)): each original's
 * conversion in one order, each reading its zips from its ROM directory, and the originals' place made exactly what
 * they write; and every original's read account, a line a table.
 */
import { courseImageNames, type CourseDocument } from '../../src/course/course-document.js';
import { namingSources } from './shared/conversion-errors.js';
import { conversionName, ORIGINALS, type RegisteredOriginal } from './originals-register.js';
import { command, readSource, zipOptions, type RoadDataCommands, type RoadDataOptions } from './road-data-commands.js';
import {
  authoredMaterials,
  concludeOriginals,
  originalsContent,
  outputsDiagnostics,
  raise,
  settleOutputs,
  told,
  type OriginalsContent,
} from './original-outputs.js';
import { tableKey } from './shared/sprite-rules.js';

/** An error's diagnostics, else its message as one. */
function diagnosticsOf(error: unknown): readonly unknown[] {
  const { diagnostics, diagnostic } = (error ?? {}) as { diagnostics?: readonly unknown[]; diagnostic?: unknown };
  return (
    diagnostics ?? (diagnostic ? [diagnostic] : [{ kind: 'tool', code: 'failed', path: '', message: String(error) }])
  );
}

const IMAGE = /^images\/(.+)\.json$/;

/** Those of `courses`, by their ids, whose document or one of whose images is among `changed`. */
const changedCourses = (courses: ReadonlyMap<string, CourseDocument>, changed: ReadonlySet<string>) =>
  [...courses]
    .filter(([id, course]) =>
      [`courses/${id}.course.json`, ...courseImageNames(course).map((name) => `images/${name}.json`)].some((place) =>
        changed.has(place),
      ),
    )
    .map(([id]) => id);

/** `original` raised from its zips and compared with the committed files of `store`; it writes nothing. */
async function compared(
  { conversion, source }: RegisteredOriginal,
  options: RoadDataOptions,
  store: OriginalsContent['store'],
  materials: Awaited<ReturnType<typeof authoredMaterials>>,
) {
  const { zips, set } = await readSource(source, options);
  const { outputs, courses, report } = await raise(conversion, set, materials);
  const settled = await settleOutputs(outputs, store);
  /** Its result's line: its report and what differs, for a check a failure naming each file. */
  const line = (check: boolean) => {
    const diagnostics = check ? outputsDiagnostics(settled) : [];
    return diagnostics.length
      ? { ok: false, outputs: told(settled), diagnostics }
      : { ok: true, zips, ...report, outputs: told(settled) };
  };
  return { outputs, courses, settled, line };
}

/**
 * The originals' commands ([Road data commands](../../docs/guide/development.md#road-data-commands)): each conversion's
 * own, `<original>-course`, from the register, comparing its outputs alone; `originals`, raising them all, the one that
 * writes them; and `account`.
 */
export const ORIGINALS_COMMANDS: RoadDataCommands = Object.freeze({
  ...Object.fromEntries(
    ORIGINALS.map((original) => {
      const { source } = original,
        name = conversionName(original);
      return [
        name,
        command(
          zipOptions(source),
          async function* (options) {
            using content = await originalsContent(name, true);
            const materials = await authoredMaterials(content.store);
            yield (await compared(original, options, content.store, materials)).line(true);
          },
          [source],
        ),
      ];
    }),
  ),
  originals: command({ '--check': 'flag' }, async function* (options) {
    // Every original's outputs from its zips, compared with the committed files: each conversion's result one line. A
    // conversion that fails is reported and the rest still run; the raise is then judged once (`concludeOriginals`).
    const check = options.has('--check');
    using content = await originalsContent('originals', check);
    const materials = await authoredMaterials(content.store);
    const failed: string[] = [],
      writers = new Map<string, string[]>(),
      writes = new Map<string, Uint8Array>(),
      drawn = new Set<string>(),
      changed: string[] = [],
      pictures: string[] = [];
    for (const original of ORIGINALS) {
      const name = conversionName(original);
      try {
        const { outputs, courses, settled, line } = await compared(original, new Map(), content.store, materials);
        for (const place of outputs.paths) writers.set(place, [...(writers.get(place) ?? []), name]);
        // K's table judges pictures some original draws: an image written or a piece a joined one draws.
        for (const piece of [...outputs.paths.flatMap((place) => IMAGE.exec(place)?.[1] ?? []), ...outputs.pieces])
          drawn.add(tableKey(piece));
        for (const [place, bytes] of settled.writes) writes.set(place, bytes);
        const touched = new Set(settled.writes.keys());
        changed.push(...changedCourses(courses, touched));
        pictures.push(...[...touched].filter((place) => IMAGE.test(place)));
        yield { command: name, ...line(check) };
      } catch (error) {
        failed.push(name);
        yield { ok: false, command: name, diagnostics: diagnosticsOf(namingSources(error, [original.source])) };
      }
    }
    const concluded = await concludeOriginals({ failed, writers, writes, drawn, changed }, content);
    yield { ...concluded, changedPictures: pictures.length };
  }),
  account: command({}, async function* () {
    // Every original's read account, a line a table ([The read
    // account](../../docs/originals/README.md#the-read-account)): a table with records `unread` is not ok. A conversion
    // that fails is reported and the rest still run.
    for (const original of ORIGINALS) {
      const { conversion, source } = original;
      try {
        const { set } = await readSource(source, new Map());
        for (const row of conversion(set).report.account)
          yield { ok: !row.notPlaced.unread, original: source.original, ...row };
      } catch (error) {
        yield {
          ok: false,
          original: source.original,
          diagnostics: diagnosticsOf(namingSources(error, [source])),
        };
      }
    }
  }),
});
