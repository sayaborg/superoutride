/**
 * Every original raised again from its ROM zips at once
 * ([Raising the originals again](../../docs/original-road-data.md#raising-the-originals-again)): each original's
 * conversion in one order, each reading its zips from its ROM directory, and the originals' place made exactly what
 * they write; and every original's read account, a line a table.
 */
import { courseImageNames, type CourseDocument } from '../../src/course/course-document.js';
import { namingSources } from './shared/conversion-errors.js';
import { conversionName, ORIGINALS } from './originals-register.js';
import { command, readSource, type RoadDataCommands } from './road-data-commands.js';
import {
  concludeOriginals,
  conversionCommand,
  originalsContent,
  outputsDiagnostics,
  raise,
  settleOutputs,
  told,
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

/**
 * The originals' commands ([Road data commands](../../docs/development.md#road-data-commands)): each conversion's own,
 * `<original>-course`, from the register; `originals`, raising them all; and `account`.
 */
export const ORIGINALS_COMMANDS: RoadDataCommands = Object.freeze({
  ...Object.fromEntries(
    ORIGINALS.map((original) => {
      const name = conversionName(original);
      return [name, conversionCommand(name, original.conversion, original.source)];
    }),
  ),
  originals: command({ '--check': 'flag' }, async function* (options) {
    // Every original's outputs from its zips, compared with the committed files: each conversion's result one line. A
    // conversion that fails is reported and the rest still run; the raise is then judged once (`concludeOriginals`).
    const check = options.has('--check');
    using content = await originalsContent('originals', check);
    const failed: string[] = [],
      writers = new Map<string, string[]>(),
      writes = new Map<string, Uint8Array>(),
      drawn = new Set<string>(),
      changed: string[] = [],
      pictures: string[] = [];
    for (const original of ORIGINALS) {
      const { conversion, source } = original,
        name = conversionName(original);
      try {
        const { zips, set } = await readSource(source, new Map());
        const { outputs, courses, report } = await raise(conversion, set);
        const settled = await settleOutputs(outputs, content.store);
        for (const place of outputs.paths) writers.set(place, [...(writers.get(place) ?? []), name]);
        // K's table judges pictures some original draws: an image written or a piece a joined one draws.
        for (const piece of [...outputs.paths.flatMap((place) => IMAGE.exec(place)?.[1] ?? []), ...outputs.pieces])
          drawn.add(tableKey(piece));
        for (const [place, bytes] of settled.writes) writes.set(place, bytes);
        const touched = new Set(settled.writes.keys());
        changed.push(...changedCourses(courses, touched));
        pictures.push(...[...touched].filter((place) => IMAGE.test(place)));
        const diagnostics = check ? outputsDiagnostics(settled) : [];
        if (diagnostics.length) yield { ok: false, command: name, outputs: told(settled), diagnostics };
        else yield { ok: true, command: name, zips, ...report, checked: check, outputs: told(settled) };
      } catch (error) {
        failed.push(name);
        yield { ok: false, command: name, diagnostics: diagnosticsOf(namingSources(error, [source])) };
      }
    }
    const concluded = await concludeOriginals({ failed, writers, writes, drawn }, content);
    yield {
      ...concluded,
      changedCourses: changed.sort(),
      changedPictures: pictures.length,
      measure: concluded.written && changed.length ? 'npm run measure -- generate' : null,
    };
  }),
  account: command({}, async function* () {
    // Every original's read account, a line a table ([The read account](../../docs/original-road-data.md#the-read-account)):
    // a table with records `unread` is not ok. A conversion that fails is reported and the rest still run.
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
