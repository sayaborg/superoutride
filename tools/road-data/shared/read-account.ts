/**
 * The read account ([Original road data](../../../docs/original-road-data.md#the-read-account)): for each table an
 * original's display routines read, how many of its records the conversion placed and why it placed none of the rest.
 * One row's shape, one set of reasons and one balance for every original.
 */

/** Why records of a table are not in the outputs: the one set of reasons every original's account takes. */
export const NOT_PLACED_REASONS = Object.freeze([
  /** Off the course: past a stage's end, on the road not taken, above the road. */
  'off-course',
  /** A moving thing, which the course leaves to traffic or rivals. */
  'moving',
  /** A screen effect the board makes and no course holds (a palette's cycling). */
  'effect',
  /** What the screen shows over the race: text, gauges. */
  'hud',
  /** A picture that draws nothing. */
  'empty',
  /** What the conversion does not yet handle: a record read by the original and by no part of the conversion. */
  'unread',
] as const);

export type NotPlacedReason = (typeof NOT_PLACED_REASONS)[number];

/** Records of a table not placed, how many for each reason; a reason with none is left out. */
export type NotPlaced = Readonly<Partial<Record<NotPlacedReason, number>>>;

/**
 * One table of the account: its name as its original's chapter calls it, where the program reads it as the chapter
 * writes it, its records over the range the conversion looks at, how many of them appear in the outputs and how many
 * do not by reason. `records` is `placed` and every `notPlaced` together.
 */
export interface AccountRow {
  readonly table: string;
  readonly read: string;
  readonly records: number;
  readonly placed: number;
  readonly notPlaced: NotPlaced;
}

/** An original's account, a row a table. */
export type ReadAccount = readonly AccountRow[];

const REASONS: ReadonlySet<string> = new Set(NOT_PLACED_REASONS);
const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0;

/**
 * A row of the account, frozen, its reasons in their one order and those with none left out. A row that does not
 * balance, a count that is not a whole number of records or a reason not among `NOT_PLACED_REASONS` is the conversion's
 * fault, an `Error`: an account that does not balance cannot be made.
 */
export function accountRow(row: {
  readonly table: string;
  readonly read: string;
  readonly records: number;
  readonly placed: number;
  readonly notPlaced?: NotPlaced;
}): AccountRow {
  const { table, read, records, placed, notPlaced = {} } = row;
  if (!table || !read) throw new Error(`An account row needs its table's name and where it is read (${table})`);
  for (const reason of Object.keys(notPlaced))
    if (!REASONS.has(reason)) throw new Error(`${table}: ${reason} is not a reason a record is not placed`);
  const counts: [NotPlacedReason, number][] = NOT_PLACED_REASONS.flatMap((reason) => {
    const n = notPlaced[reason];
    return n === undefined || n === 0 ? [] : [[reason, n] as [NotPlacedReason, number]];
  });
  for (const [what, n] of [['records', records], ['placed', placed], ...counts] as const)
    if (!isCount(n)) throw new Error(`${table}: ${what} is ${n}, not a count of records`);
  const sum = placed + counts.reduce((total, [, n]) => total + n, 0);
  if (sum !== records)
    throw new Error(`${table}: ${records} records, but ${placed} placed and ${sum - placed} not placed`);
  return Object.freeze({ table, read, records, placed, notPlaced: Object.freeze(Object.fromEntries(counts)) });
}

/** A table the conversion does not read at all: every one of its records `unread`. */
export const unreadTable = (table: string, read: string, records: number) =>
  accountRow({ table, read, records, placed: 0, notPlaced: { unread: records } });

/** An original's account, its rows frozen in their order. */
export const readAccount = (rows: readonly AccountRow[]): ReadAccount => Object.freeze([...rows]);

/** A row's counts from its records, each `placed` or not placed for the reason `key` gives it. */
export function tally<T>(items: Iterable<T>, key: (item: T) => NotPlacedReason | 'placed') {
  const counts = new Map<NotPlacedReason | 'placed', number>();
  let records = 0;
  for (const item of items) {
    records++;
    const k = key(item);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const { placed = 0, ...notPlaced } = Object.fromEntries(counts) as Partial<
    Record<NotPlacedReason | 'placed', number>
  >;
  return { records, placed, notPlaced };
}
