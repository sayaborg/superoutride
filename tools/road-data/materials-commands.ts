/**
 * The materials research command ([Development](../../docs/development.md#research-tools)): for every registered
 * original, each stage's ground colors and the edge bands its road draws, as the conversion reads them from the ROMs
 * (its pens' roles and its stages' palettes), never from the courses written. It writes nothing: each row is research
 * output for K's decision on the materials (Stage MT-1), one JSON line each, table A the ground's colors, table B the
 * edge bands, table C the documentation's disagreements found on the way.
 */
import { command, readSource, type RoadDataCommands } from './road-data-commands.js';
import { MATERIAL_ORIGINALS, type MaterialRows } from './materials/materials-originals.js';
import { ORIGINALS } from './originals-register.js';

/** Fields joined where rows differ in them alone: one row then names every color set and source it holds for. */
const JOINED = ['set', 'source', 'note'] as const;

/** Rows that differ only in their sets, sources and notes as one, each of those its distinct values joined. */
function merged(rows: readonly Record<string, unknown>[]) {
  const out = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const key = JSON.stringify(Object.entries(row).filter(([k]) => !(JOINED as readonly string[]).includes(k)));
    const known = out.get(key);
    if (!known) out.set(key, { ...row });
    else
      for (const k of JOINED) {
        const values = [known[k], row[k]].flatMap((v) => (v === undefined || v === '' ? [] : String(v).split(' | ')));
        if (values.length) known[k] = [...new Set(values)].join(' | ');
      }
  }
  return [...out.values()];
}

export const MATERIALS_COMMANDS: RoadDataCommands = Object.freeze({
  /**
   * Every original's rows (`--original` one of them): table A's ground colors, table B's edge bands and table C's
   * disagreements. An original whose ROMs or reading fail gives one row naming why and the rest still run.
   */
  'research-materials': command({ '--original': 'value' }, async function* (options) {
    const only = options.get('--original');
    for (const original of ORIGINALS) {
      const name = original.source.original;
      if (only !== undefined && only !== name) continue;
      const rows = MATERIAL_ORIGINALS[name];
      if (!rows) {
        yield { table: 'unread', original: name, reason: 'no reader of its materials' };
        continue;
      }
      try {
        const { set } = await readSource(original.source, new Map());
        yield* merged([...(rows as MaterialRows)(set)] as Record<string, unknown>[]);
      } catch (error) {
        yield { table: 'unread', original: name, reason: String((error as Error)?.message ?? error) };
      }
    }
  }),
});
