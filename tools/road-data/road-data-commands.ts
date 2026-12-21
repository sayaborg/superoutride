/**
 * What the road data tool's commands share ([Development](../../docs/development.md#road-data-commands)): their
 * options, where each original's ROM zips and dumps lie, the ROM zips and sets they read, and a course saved or
 * checked.
 */
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ORIGINALS_ROOT } from '../build/originals.js';
import { inputError, requireInput } from '../authoring/authoring-error.js';
import { RomSet, type RomSource } from './shared/rom-set.js';
import { readZip } from './shared/zip.js';

/** A command's options as given, by name: a flag's value is `yes`. */
export type RoadDataOptions = ReadonlyMap<string, string>;
/** The options a command takes, by name: a flag, or an option taking a value. */
export type OptionKinds = Readonly<Record<string, 'flag' | 'value'>>;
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
 * A source's ROM set read from its zips ([Rules of the originals](../../docs/original-road-data.md#rules-of-the-originals)):
 * each set's `<set>.zip` in the original's ROM directory, or the file its option names. A zip missing or unreadable is
 * refused naming the original, the set and the file, with the error that showed it.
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

/** A number's domain: whole or not, within `least` to `most`. */
export interface NumberDomain {
  readonly whole?: boolean;
  readonly least?: number;
  readonly most?: number;
}

/**
 * An option's number within its domain, or `fallback` where the option is not given; any other value (not a number,
 * not finite, not whole where it must be, out of its range) is refused naming the option and its domain.
 */
export function numberOption(
  options: RoadDataOptions,
  name: string,
  { whole = false, least = -Infinity, most = Infinity }: NumberDomain,
  fallback: number,
): number {
  const text = options.get(name);
  if (text === undefined) return fallback;
  const n = text.trim() === '' ? NaN : Number(text);
  const range = [Number.isFinite(least) ? `at least ${least}` : '', Number.isFinite(most) ? `at most ${most}` : '']
    .filter(Boolean)
    .join(' and ');
  requireInput(
    Number.isFinite(n) && (!whole || Number.isInteger(n)) && n >= least && n <= most,
    `/arguments/${name}`,
    `${name} is a ${whole ? 'whole ' : ''}number${range ? ` ${range}` : ''}, not ${text}`,
  );
  return n;
}

/**
 * What an option names among `candidates`, each by its name (`nameOf`): every candidate where the option is not given;
 * given, those it names, and none is refused, naming what it could name. A check therefore never passes on nothing.
 */
export function namedOption<T>(
  options: RoadDataOptions,
  name: string,
  candidates: readonly T[],
  nameOf: (candidate: T) => string,
): readonly T[] {
  const named = options.get(name);
  if (named === undefined) return candidates;
  const chosen = candidates.filter((candidate) => nameOf(candidate) === named);
  requireInput(
    chosen.length > 0,
    `/arguments/${name}`,
    `${name} ${named} names nothing; it names one of ${[...new Set(candidates.map(nameOf))].join(', ')}`,
  );
  return chosen;
}

/**
 * A command's arguments read by the options it takes: `--name value`, or a flag alone. An option it does not take, one
 * given twice, a value missing and an argument that is no option are refused, naming them.
 */
export function parse(args: readonly string[], kinds: OptionKinds) {
  const options = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const name = args[i]!,
      kind = Object.hasOwn(kinds, name) ? kinds[name] : undefined;
    requireInput(
      kind !== undefined,
      `/arguments/${i}`,
      `${name} is not an option of this command, which takes ${Object.keys(kinds).join(', ') || 'none'}`,
    );
    requireInput(!options.has(name), `/arguments/${i}`, `${name} is given twice`);
    if (kind === 'flag') options.set(name, 'yes');
    else {
      const value = args[++i];
      requireInput(value !== undefined && !value.startsWith('--'), `/arguments/${i}`, `${name} takes a value`);
      options.set(name, value);
    }
  }
  return options;
}
