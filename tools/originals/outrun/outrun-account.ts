/**
 * OUTRUN's read account ([OUTRUN road data](../../../docs/originals/outrun/road-data.md#outruns-read-account)): for
 * each table its display routines read, its records over the roads raised, those the outputs show and why the rest are
 * not shown.
 */
import { accountRow, readAccount, tally, wholeTable, type NotPlacedReason } from '../shared/read-account.js';
import { instruction } from '../cpu/program-words.js';
import type { Colors } from '../out-run-hardware/road-tables.js';
import { OUTRUN_ROUTES } from './outrun-constants.js';
import type { GoalScene } from './outrun-goal-figures.js';
import type { Stage } from './outrun-road.js';
import type { EntryRead, ReadOutcome } from './outrun-scenery.js';

/** A ground's palette words, the 15th and 16th its two colors, the 14 before the far ground's (`farColors`). */
const GROUND_WORDS = 16;
const GROUND_COLORS = [14, 15];
/**
 * The fork's background scroll targets: a word a road position from the table the background's `lea.l` at 0xDABC loads
 * (M 0xDAA8 to 0xDAE6), to where the revs' table at 0x30C80 begins: while the fork's flag is set ($60BDC bit 0) the
 * background's scroll eases toward the word at its road position, in place of the one the road's curve gives.
 */
const SCROLL_TARGETS_LEA = 0xdabc;
const SCROLL_TARGETS_END = 0x30c80;

/** Why a record a road's run read is not placed, by how it ended. */
const reasonOf = (outcome: ReadOutcome): NotPlacedReason | 'placed' =>
  outcome === 'placed' ? 'placed' : outcome === 'unconverted' ? 'unread' : 'off-course';

/**
 * A record read on several roads: placed where any road places it, else unread where any left it so, else as the first
 * road that read it says.
 */
function across(outcomes: Iterable<ReadOutcome>): NotPlacedReason | 'placed' {
  const reasons = [...outcomes].map(reasonOf);
  return reasons.includes('placed') ? 'placed' : reasons.includes('unread') ? 'unread' : reasons[0]!;
}

/**
 * OUTRUN's account over the roads raised: the scenery types' entries their runs brought out (`entries`, every road's),
 * how the start's records and the flag waver ended on each road (`startReads`, each road's in their order, the
 * flag waver last), the scenes of the goals whose roads were raised (`goals`), and each stage's background, colors and ground.
 */
export function outrunAccount(
  main: Uint8Array,
  inputs: {
    readonly stages: readonly Stage[];
    /** The ground's words the far ground's colors take, by index (`farColors`). */
    readonly far: ReadonlySet<number>;
    readonly rows: readonly (readonly number[])[];
    readonly entries: readonly EntryRead[];
    readonly startReads: readonly (readonly ReadOutcome[])[];
    readonly goals: readonly GoalScene[];
  },
) {
  const { stages } = inputs;
  // Each entry once, by its type and place, however many points and roads brought it out.
  const entries = new Map<string, ReadOutcome[]>();
  for (const { type, entry, outcome } of inputs.entries) {
    const key = `${type} ${entry}`;
    entries.set(key, [...(entries.get(key) ?? []), outcome]);
  }
  const starts = inputs.startReads[0]?.length ?? 0;
  const startOutcomes = (k: number) => inputs.startReads.map((reads) => reads[k]!);
  // The forks' sides by row and place, each from the stage table's row: the left to the next row's stage at the same
  // place, the right to the one after it; one is placed where a road raised takes it.
  const taken = new Set(
    OUTRUN_ROUTES.flatMap(({ forks }) => {
      let place = 0;
      return [...forks].map((side, row) => `${row} ${side === 'R' ? place++ : place} ${side}`);
    }),
  );
  const forks = inputs.rows
    .slice(0, -1)
    .flatMap((row, r) => row.flatMap((_, c) => ['L', 'R'].map((s) => `${r} ${c} ${s}`)));
  const [high, low] = instruction(main, SCROLL_TARGETS_LEA, [0x41f9, null, null], "the fork's scroll targets");
  const scrollTargets = high! * 0x10000 + low!;
  // A stage's road colors as the outputs show them: each color's first two words, its halves; its next two, which
  // repeat them, shown where they do; the centre line's, drawn in the surface's halves, shown where it is theirs.
  const roadWords = (s: Stage) =>
    (['centreLine', 'laneLines', 'edges', 'surface'] as const).flatMap((name) => {
      const colors: Colors = s.colors[name];
      const shown = name === 'centreLine' ? s.colors.surface : colors;
      return colors.words.map((w, k) => (name !== 'centreLine' && k < 2) || w === shown.words[k % 2]);
    });
  const perStage = (table: string, read: string) => wholeTable(table, read, stages.length);
  return readAccount([
    accountRow({ table: "scenery types' entries", read: 'M 0x3CB2', ...tally(entries.values(), across) }),
    accountRow({
      table: 'start objects',
      read: 'M 0x3B48',
      ...tally(
        Array.from({ length: starts - 1 }, (_, k) => startOutcomes(k)),
        across,
      ),
    }),
    accountRow({ table: 'the flag waver', read: 'M 0x5E94', ...tally([startOutcomes(starts - 1)], across) }),
    accountRow({
      table: 'the figures after the goals',
      read: 'M 0x588A',
      ...tally(
        inputs.goals.flatMap((scene) => scene.reads),
        (reason) => reason,
      ),
    }),
    perStage("backgrounds' layers", 'M 0xD9C6'),
    perStage('sky ramps', 'M 0x8D06'),
    perStage('tile palettes', 'M 0xDD94'),
    accountRow({
      table: "the forks' stage changes",
      read: 'M 0x8874',
      ...tally(forks, (fork) => (taken.has(fork) ? 'placed' : 'off-course')),
    }),
    // The background's scroll through a fork, which this game's sky takes from the car's heading.
    accountRow({
      table: "the fork's scroll targets",
      read: 'M 0xDAA8',
      records: (SCROLL_TARGETS_END - scrollTargets) / 2,
      placed: 0,
      notPlaced: { effect: (SCROLL_TARGETS_END - scrollTargets) / 2 },
    }),
    accountRow({
      table: 'road colors',
      read: 'M 0x91F8',
      ...tally(stages.flatMap(roadWords), (shown) => (shown ? 'placed' : 'unread')),
    }),
    accountRow({
      table: 'grounds',
      read: 'M 0x91F8',
      ...tally(
        stages.flatMap(() =>
          Array.from({ length: GROUND_WORDS }, (_, k) => GROUND_COLORS.includes(k) || inputs.far.has(k)),
        ),
        (shown) => (shown ? 'placed' : 'unread'),
      ),
    }),
  ]);
}
