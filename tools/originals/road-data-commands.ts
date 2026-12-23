/**
 * What the road data tool's commands share ([Development](../../docs/guide/development.md#road-data-commands)): their
 * options, where each original's ROM zips and dumps lie, the ROM zips and sets they read, and a course saved or
 * checked.
 */
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ORIGINALS_ROOT } from '../node/originals.js';
import { inputError, requireInput } from '../authoring/authoring-error.js';
import { options, outsideContent, reportError, type OptionKinds } from '../node/authoring-io.js';
import { namingSources } from './shared/conversion-errors.js';
import { RomSet, type RomSource } from './shared/rom-set.js';
import { readZip } from './shared/zip.js';

/** A command's options as given, by name ([`options`](../node/authoring-io.ts)): a flag's value is `yes`. */
export type RoadDataOptions = ReadonlyMap<string, string>;
/**
 * A command: the options it takes and what it does, its results one JSON line each; a result whose `ok` is false fails
 * the command, as does an error, whose diagnostics end it.
 */
export interface RoadDataCommand {
  readonly options: OptionKinds;
  /** The originals whose ROMs it reads, named on its ROM's and conversion's diagnostics. */
  readonly sources: readonly RomSource[];
  run(options: RoadDataOptions): AsyncIterable<unknown>;
}
/** Commands by name. */
export type RoadDataCommands = Readonly<Record<string, RoadDataCommand>>;

/** A command taking `options` and reading the ROMs of `sources`. */
export const command = (
  options: OptionKinds,
  run: RoadDataCommand['run'],
  sources: readonly RomSource[] = [],
): RoadDataCommand =>
  Object.freeze({ options: Object.freeze({ ...options }), run, sources: Object.freeze([...sources]) });

/** Where K's ROM zips of an original lie, and the tool's dumps of them: never committed. */
export const romDirectory = (source: RomSource) => `reference-media/${source.original}/rom`;
export const dumpDirectory = (source: RomSource) => `reference-media/${source.original}/rom-data`;
/** Where a command's dumps of `source` are written and read: `--out`'s directory, or the original's dump directory. */
export const dumpOutput = (options: RoadDataOptions, source: RomSource) =>
  outsideContent(options.get('--out') ?? dumpDirectory(source));

/**
 * Where the originals' assets lie, each in its published path: a local build may use them in place of the published
 * (the local originals' root, `ORIGINALS_ROOT`), from the repository's root.
 */
export const ORIGINALS_DIRECTORY = path.relative(process.cwd(), fileURLToPath(ORIGINALS_ROOT));

/** The option naming a set's zip. */
const zipOption = (set: string) => `--${set}-zip`;

/** The options naming the sources' zips, `--<set>-zip` each. */
export const zipOptions = (...sources: readonly RomSource[]): OptionKinds =>
  Object.fromEntries(sources.flatMap((source) => source.sets.map((set) => [zipOption(set), 'value' as const])));

/**
 * A source's ROM set read from its zips ([Rules of the
 * originals](../../docs/originals/README.md#rules-of-the-originals)): each set's `<set>.zip` in the original's ROM
 * directory, or the file its option names. A zip missing or unreadable is refused naming the original, the set and the
 * file, with the error that showed it.
 */
export async function readSource(source: RomSource, options: RoadDataOptions) {
  const zips = source.sets.map((set) => options.get(zipOption(set)) ?? path.join(romDirectory(source), `${set}.zip`));
  const files = [];
  for (const [k, zip] of zips.entries()) {
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await readFile(zip));
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? String(error);
      throw inputError(
        `/${zip.replace(/^\/+/, '')}`,
        `${source.original}'s zip of MAME ${source.sets[k]} cannot be read at ${zip} (${code})`,
        error,
      );
    }
    files.push(await readZip(bytes, zip));
  }
  return { zips, set: new RomSet(source.sets.join(' and '), files) };
}

/**
 * Whether `version` (`major.minor.patch`) meets every comparator of `range` (`>=24 <25`, as package.json's `engines`
 * writes it), each a full or partial version compared part by part.
 */
function meets(version: string, range: string): boolean {
  const parts = (v: string) => v.split('.').map(Number);
  const compare = (a: number[], b: number[]) => {
    for (let k = 0; k < b.length; k++) if (a[k] !== b[k]) return (a[k] ?? 0) - b[k]!;
    return 0;
  };
  return range.split(/\s+/).every((comparator) => {
    const [, op = '=', bound = ''] = /^(>=|<=|>|<|=)?v?([\d.]+)$/.exec(comparator) ?? [];
    const c = compare(parts(version), parts(bound));
    return { '>=': c >= 0, '<=': c <= 0, '>': c > 0, '<': c < 0, '=': c === 0 }[op as '='];
  });
}

/**
 * A tool of `commands` run on the process's arguments, its command first ([Road data
 * commands](../../docs/guide/development.md#road-data-commands)): each result printed as one JSON line, a result whose
 * `ok` is false or an error ending it with 1, its diagnostics naming the originals whose ROMs it read. It runs on the
 * Node version package.json's `engines` names alone: another may differ in a last digit (`Math.pow`) and fail a check
 * as if the ROMs differed.
 */
export async function runCommands(commands: RoadDataCommands) {
  const [name, ...rest] = process.argv.slice(2);
  let run: RoadDataCommand | undefined;
  try {
    const { node } = (
      JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')) as {
        engines: { node: string };
      }
    ).engines;
    requireInput(
      meets(process.versions.node, node),
      '/node',
      `The road data tool runs on Node ${node} (package.json's engines), not ${process.versions.node}`,
    );
    run = name !== undefined && Object.hasOwn(commands, name) ? commands[name] : undefined;
    requireInput(run, '/arguments', `Unknown command ${name ?? ''}`);
    for await (const result of run.run(options(rest, run.options))) {
      console.log(JSON.stringify(result));
      if ((result as { ok?: unknown }).ok === false) process.exitCode = 1;
    }
  } catch (error) {
    reportError(namingSources(error, run?.sources ?? []));
  }
}
