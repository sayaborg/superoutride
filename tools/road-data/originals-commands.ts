/**
 * Every original raised again from its ROM zips at once
 * ([Raising the originals again](../../docs/original-road-data.md#raising-the-originals-again)): each original's
 * conversion in one order, each reading its zips from its ROM directory, and the originals' place made exactly what
 * they write; and every original's read account, a line a table.
 */
import { courseImageNames, readCourseDocument } from '../../src/course/course-document.js';
import { namingSources } from './shared/conversion-errors.js';
import { conversionName, ORIGINALS } from './originals-register.js';
import { command, readSource, type RoadDataCommands } from './road-data-commands.js';
import { outputsDiagnostics, placedOriginals, raise, settleOutputs, told, writeOriginals } from './original-outputs.js';
import { originalFile, type OriginalOutputs } from './shared/conversion.js';
import { spriteTable, tableKey } from './shared/sprite-rules.js';

/** An error's diagnostics, else its message as one. */
function diagnosticsOf(error: unknown): readonly unknown[] {
  const { diagnostics, diagnostic } = (error ?? {}) as { diagnostics?: readonly unknown[]; diagnostic?: unknown };
  return (
    diagnostics ?? (diagnostic ? [diagnostic] : [{ kind: 'tool', code: 'failed', path: '', message: String(error) }])
  );
}

const COURSE = /^courses\/(.+)\.course\.json$/;
const IMAGE = /^images\/(.+)\.json$/;

/** The courses of `outputs` whose document or one of whose images is among `changed`, by course id. */
function changedCourses(outputs: OriginalOutputs, changed: ReadonlySet<string>): string[] {
  const courses: string[] = [];
  for (const place of outputs.paths) {
    const id = COURSE.exec(place)?.[1];
    if (id === undefined) continue;
    const read = readCourseDocument(JSON.parse(new TextDecoder().decode(outputs.bytes(place))), place);
    if (!read.ok) throw new Error(`${place} does not read`);
    if (changed.has(place) || courseImageNames(read.value).some((name) => changed.has(`images/${name}.json`)))
      courses.push(id);
  }
  return courses;
}

export const ORIGINALS_COMMANDS: RoadDataCommands = Object.freeze({
  originals: command({ '--check': 'flag' }, async function* (options) {
    // Every original's outputs from its zips, compared with the committed files: each conversion's result one line. A
    // conversion that fails is reported and the rest still run. Only once every one has run, none failed and no two
    // write one file is anything written: the originals' place then holds exactly their outputs, a file no conversion
    // writes removed, or with `--check` named, and nothing written. Otherwise the place is left as it was.
    const check = options.has('--check');
    const failed: string[] = [],
      writers = new Map<string, string>(),
      both: { place: string; names: [string, string] }[] = [],
      writes = new Map<string, Uint8Array>(),
      pieces = new Set<string>(),
      changed: string[] = [],
      pictures: string[] = [];
    let differs = false;
    for (const original of ORIGINALS) {
      const { conversion, source } = original,
        name = conversionName(original);
      try {
        const { zips, set } = await readSource(source, new Map());
        const { outputs, report } = await raise(conversion, set);
        const settled = await settleOutputs(outputs);
        for (const place of outputs.paths) {
          const writer = writers.get(place);
          if (writer !== undefined) both.push({ place, names: [writer, name] });
          writers.set(place, name);
        }
        for (const piece of outputs.pieces) pieces.add(piece);
        for (const [place, bytes] of settled.writes) writes.set(place, bytes);
        const touched = new Set(settled.writes.keys());
        changed.push(...changedCourses(outputs, touched));
        pictures.push(...[...touched].filter((place) => IMAGE.test(place)));
        const diagnostics = check ? outputsDiagnostics(settled) : [];
        if (diagnostics.length) {
          differs = true;
          yield { ok: false, command: name, outputs: told(settled), diagnostics };
        } else yield { ok: true, command: name, zips, ...report, checked: check, outputs: told(settled) };
      } catch (error) {
        failed.push(name);
        yield { ok: false, command: name, diagnostics: diagnosticsOf(namingSources(error, [source])) };
      }
    }
    const whole = failed.length === 0 && both.length === 0;
    // Which files no conversion writes can be told only once every conversion has said what it writes.
    const extra = whole ? (await placedOriginals()).filter((place) => !writers.has(place)) : null;
    // K's table judges pictures some original draws: each key the `tableKey` of an image written or a piece a joined one
    // draws; one naming none is stale, told once every conversion has run.
    const drawn = new Set(
      [...[...writers.keys()].flatMap((place) => [IMAGE.exec(place)?.[1] ?? []].flat()), ...pieces].map(tableKey),
    );
    const stale = whole ? [...spriteTable().keys()].filter((id) => !drawn.has(id)) : [];
    const diagnostics = [
      ...both.map(({ place, names }) => ({
        kind: 'tool',
        code: 'invalid_input',
        path: `/${originalFile(place)}`,
        message: `${originalFile(place)} is written by both ${names[0]} and ${names[1]}`,
      })),
      ...(check && extra ? outputsDiagnostics({ changed: [], missing: [] }, extra) : []),
      ...stale.map((id) => ({
        kind: 'tool',
        code: 'invalid_input',
        path: `/tools/road-data/shared/sprite-table.json/pictures/${id}`,
        message: `K's table judges ${id}, a picture no original draws`,
      })),
    ];
    const ok = whole && !differs && diagnostics.length === 0;
    // Written only when every conversion ran, alone in what it writes: one failing leaves the place as it was.
    const written = !check && whole;
    if (written) await writeOriginals(writes, extra ?? []);
    yield {
      ok,
      checked: check,
      written,
      failed,
      extra,
      changedCourses: changed.sort(),
      changedPictures: pictures.length,
      measure: written && changed.length ? 'npm run measure -- generate' : null,
      ...(diagnostics.length ? { diagnostics } : {}),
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
