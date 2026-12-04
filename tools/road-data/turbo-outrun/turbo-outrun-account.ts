/**
 * TURBO OUTRUN's read account ([TURBO OUTRUN road data](../../../docs/turbo-outrun-road-data.md#turbo-outruns-read-account)):
 * for each table its display routines read, its records over the legs raised, those the outputs show and why the rest
 * are not shown.
 */
import { accountRow, readAccount, tally, type NotPlacedReason } from '../shared/read-account.js';
import { readStartFigures, readAllStartObjects } from './turbo-outrun-start.js';
import type { TurboOutrunStage } from './turbo-outrun-road.js';
import type { ItemRead, StandingObject } from './turbo-outrun-scenery.js';

/** A ground's palette words, the 15th and 16th its two colors, the 14 before the far ground's (`farColors`). */
const GROUND_WORDS = 16;
const GROUND_COLORS = [14, 15];

/**
 * How a record a leg's run read ended: placed where it stood, but wholly below the road (`belowGround`, off the
 * course); never reaching the car's line (a start object at line 0, which never moves and never shows) draws nothing.
 */
const reasonOf = (read: ItemRead, belowGround: ReadonlySet<StandingObject>): NotPlacedReason | 'placed' =>
  read.stood === null ? 'empty' : belowGround.has(read.stood) ? 'off-course' : 'placed';

/** A record read several times: placed where any read placed it, else as the first read says. */
function across(reasons: readonly (NotPlacedReason | 'placed')[]): NotPlacedReason | 'placed' {
  return reasons.includes('placed') ? 'placed' : reasons[0]!;
}

/**
 * TURBO OUTRUN's account over its four legs: the scenery types' items and start objects their runs read (`reads`),
 * the objects that stood wholly below the road (`belowGround`), the legs' start figures, and each stage's background,
 * colors and ground; `legs` the stages of each leg in running order.
 */
export function turboOutrunAccount(
  main: Uint8Array,
  inputs: {
    readonly stages: readonly TurboOutrunStage[];
    /** The ground's words the far ground's colors take, by index (`farColors`). */
    readonly far: ReadonlySet<number>;
    readonly legs: readonly (readonly number[])[];
    readonly reads: readonly ItemRead[];
    readonly belowGround: ReadonlySet<StandingObject>;
  },
) {
  const { stages, legs } = inputs;
  const items = new Map<string, (NotPlacedReason | 'placed')[]>();
  for (const read of inputs.reads) {
    const key =
      'type' in read.item ? `${read.item.type} ${read.item.index}` : `start ${read.item.leg} ${read.item.start}`;
    items.set(key, [...(items.get(key) ?? []), reasonOf(read, inputs.belowGround)]);
  }
  const scenery = [...items].filter(([key]) => !key.startsWith('start')).map(([, reasons]) => reasons);
  // Each leg's start list, items 0 to c: the one written over is never shown, and draws nothing.
  const starts = readAllStartObjects(main).flatMap(({ items: list }, leg) =>
    list.map((_, k) => items.get(`start ${leg} ${k}`) ?? ['empty' as const]),
  );
  // A stage's road colors as the outputs show them: each color's first two words, its halves; its next two, road 1's,
  // shown where they are road 0's; the centre line's, which the road ROM's picture does not draw, none.
  const roadWords = (s: TurboOutrunStage) =>
    (['centreLine', 'laneLines', 'edges', 'surface'] as const).flatMap((name) =>
      s.colors[name].words.map((w, k): NotPlacedReason | 'placed' =>
        name === 'centreLine' ? 'empty' : k < 2 || w === s.colors[name].words[k % 2] ? 'placed' : 'unread',
      ),
    );
  const perStage = (table: string, read: string) => accountRow({ table, read, ...tally(stages, () => 'placed') });
  return readAccount([
    accountRow({ table: "scenery types' items", read: 'M 0x5E6A', ...tally(scenery, across) }),
    accountRow({ table: 'start objects', read: 'M 0xFE78', ...tally(starts, across) }),
    accountRow({
      table: 'start figures',
      read: 'M 0x5446',
      ...tally(
        legs.flatMap((_, leg) => readStartFigures(main, leg)),
        () => 'placed',
      ),
    }),
    perStage('backgrounds', 'M 0x1CDCA'),
    perStage('sky ramps', 'M 0x15A10'),
    perStage('tile palettes', 'M 0x1D386'),
    accountRow({
      table: 'stage changes',
      read: 'M 0x10832',
      ...tally(
        legs.flatMap((leg) => leg.slice(1)),
        () => 'placed',
      ),
    }),
    accountRow({ table: 'road colors', read: 'M 0x1800', ...tally(stages.flatMap(roadWords), (reason) => reason) }),
    accountRow({
      table: 'grounds',
      read: 'M 0x1800',
      ...tally(
        stages.flatMap(() =>
          Array.from({ length: GROUND_WORDS }, (_, k) => GROUND_COLORS.includes(k) || inputs.far.has(k)),
        ),
        (shown) => (shown ? 'placed' : 'unread'),
      ),
    }),
  ]);
}
