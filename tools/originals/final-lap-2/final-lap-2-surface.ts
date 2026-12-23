/**
 * FINAL LAP 2's road surface ([FINAL LAP 2 road
 * data](../../../docs/originals/final-lap-2/road-data.md#its-road-surface)): its picture's rows along the lap as
 * Strips, each run of one color a Strip while it lasts, the part left of P by the left edge line and the rest where it
 * lies; where the road's width changes, the nearest level stretch's rows instead.
 */
import { romDiffers } from '../shared/conversion-errors.js';
import { sameColor } from '../shared/ground-material.js';
import type { EdgeLine } from './final-lap-2-cross-section.js';
import type { SurfacePart, SurfaceStrip } from '../shared/road-surface.js';
import { laneLateral, micrometre } from '../shared/section-writing.js';
import { LAP_UNITS, STEP_UNITS } from './final-lap-2-road.js';

/** A block of the road picture's steps, the slave's 0x1400's group of 32: its rows' patterns repeat by it. */
const BLOCK_UNITS = 32 * STEP_UNITS;
/** A pattern repeated: so many of its times at one spacing at least. */
const REPEATED = 3;

/** A run of one color along the lap: its side, its columns (the left side's from its row's left edge line), its color. */
interface Run {
  readonly key: string;
  readonly side: 'left' | 'right';
  readonly from: number;
  readonly to: number;
  readonly color: number;
  readonly outer: boolean;
  /** Whether it lies beyond an edge line in a color neither the lap's ground's nor its surface's: a band's (`Band`). */
  readonly beyond: boolean;
}

/**
 * A band beyond an edge line: its columns, as a run's, unbroken in colors neither the ground's nor the surface's, from
 * unit `start` for as long as it keeps them; `runs` its last row's, and whether any of its columns has changed color.
 */
interface Band {
  readonly side: Run['side'];
  readonly from: number;
  readonly to: number;
  readonly start: number;
  runs: readonly Run[];
  striped: boolean;
}

/** A row's runs beyond its edge lines, those side by side together, by their columns. */
function bandsOf(runs: readonly Run[]) {
  const bands: Run[][] = [];
  for (const run of runs) {
    if (!run.beyond) continue;
    const last = bands.at(-1)?.at(-1);
    if (last && last.side === run.side && last.to === run.from) bands.at(-1)!.push(run);
    else bands.push([run]);
  }
  return new Map(bands.map((band) => [`${band[0]!.side} ${band[0]!.from} ${band.at(-1)!.to}`, band]));
}

/** Whether a column of two rows of one band changes color from one to the other. */
const changes = (a: readonly Run[], b: readonly Run[]) =>
  a.some((x) => b.some((y) => x.from < y.to && y.from < x.to && !sameColor(x.color, y.color)));

/**
 * The surface of a course's road from its picture (`pictureRows`): its rows (`rows`, `ids` a unit), its left edge
 * line's column at each step (`edges`), both edge lines as its line's row draws them (`lines`), the column of P
 * (`centre`), a column's width (`metres`), and where a unit lies on the lap as laid (`station`, its length `length`).
 *
 * - **Where the width changes.** A step whose left edge line stands where neither neighbour's does lies where the road
 *   narrows or widens; its rows' part left of P is the nearest level step's, a whole number of blocks away
 *   (`BLOCK_UNITS`), its patterns' place kept, moved with the edge.
 * - **Runs.** Each row's runs of one color, those left of P (cut there) by its left edge line, the rest where they
 *   lie; a run lasts while the rows draw it so, from the unit it begins to the unit it ends.
 * - **Laid.** A run is a Strip of its color, left of P by lane a's left (the left edge line), the picture's first
 *   column where it is drawn, the rest at its laterals. One recurring at one spacing `REPEATED` times or more lies over
 *   the stretch from its first time's curve table position to its last's end, its times at their phase counted from
 *   the line, its length and spacing kept (a unit the lap's length over its units), the stretch's ends cut; any other
 *   lies from its curve table position to the next. Repeats of one side, spacing and count whose first times begin
 *   within a spacing of each other are one pattern; the left side's are drawn first.
 * - **Kerbs.** A band beyond an edge line (`Band`) whose colors change along it is a kerb (`isKerb`): its material alone
 *   over the whole of it, one Strip beneath the runs.
 */
export function finalLap2Surface(options: {
  readonly rows: readonly (readonly number[])[];
  readonly ids: Uint32Array;
  readonly edges: readonly number[];
  readonly lines: readonly [EdgeLine, EdgeLine];
  readonly centre: number;
  readonly metres: number;
  readonly line: number;
  readonly station: (u: number) => number;
  readonly length: number;
}): SurfaceStrip[] {
  const { rows, ids, edges, lines, centre, metres, line, station, length } = options;
  const steps = LAP_UNITS / STEP_UNITS;
  const split = Math.floor(centre);
  const edge = (s: number) => edges[((s % steps) + steps) % steps]!;
  const level = (s: number) => edge(s) === edge(s - 1) || edge(s) === edge(s + 1);
  // Each unit's row for its part left of P: its own, or where the width changes the nearest level step's.
  const blocks = LAP_UNITS / BLOCK_UNITS;
  const source = (u: number) => {
    const s = Math.floor(u / STEP_UNITS);
    if (level(s)) return u;
    for (let k = 1; k < blocks; k++)
      for (const v of [u - k * BLOCK_UNITS, u + k * BLOCK_UNITS])
        if (level(Math.floor((((v % LAP_UNITS) + LAP_UNITS) % LAP_UNITS) / STEP_UNITS)))
          return ((v % LAP_UNITS) + LAP_UNITS) % LAP_UNITS;
    throw romDiffers('A road picture has no level step');
  };
  // The lap's ground and surface: the colors most of its units draw at the picture's first column and at P.
  const mostly = (column: number) => {
    const units = new Map<number, number>();
    for (const id of ids) units.set(rows[id]![column]!, (units.get(rows[id]![column]!) ?? 0) + 1);
    return [...units].reduce((most, one) => (one[1] > most[1] ? one : most))[0];
  };
  const [ground, surface] = [mostly(0), mostly(split)];
  // The edge lines' outer columns, the left's from its middle's.
  const [leftLine, rightLine] = lines;
  const [leftReach, rightEnd] = [leftLine.column - leftLine.from, rightLine.from + rightLine.colors.length];
  const pieces = (left: number, right: number) => {
    const runs: Run[] = [];
    const add = (u: number, from: number, to: number, side: Run['side']) => {
      const colors = rows[ids[u]!]!;
      const line = edge(Math.floor(u / STEP_UNITS));
      const shift = side === 'left' ? line : 0;
      for (let x = from; x < to;) {
        let end = x + 1;
        while (end < to && colors[end] === colors[x]) end++;
        // The picture's first column stays where it is drawn, the edge line moving or not.
        const outer = x === 0;
        const color = colors[x]!;
        const beyond = (end <= line - leftReach || x >= rightEnd) && color !== ground && !sameColor(color, surface);
        const run = { side, from: x - shift, to: end - shift, color, outer, beyond };
        runs.push({ ...run, key: `${side} ${outer ? 'outer' : run.from} ${run.to} ${run.color}` });
        x = end;
      }
    };
    add(left, 0, split, 'left');
    add(right, split, rows[ids[right]!]!.length, 'right');
    return runs;
  };
  // Each unit's runs, one list for each pair of rows.
  const read = new Map<string, readonly Run[]>();
  const runsAt = (u: number) => {
    const left = source(u);
    const key = `${ids[left]} ${edge(Math.floor(left / STEP_UNITS))} ${ids[u]}`;
    let runs = read.get(key);
    if (!runs) read.set(key, (runs = pieces(left, u)));
    return runs;
  };
  /** The lap's units from `start` round to it whose runs are not the unit's before, each with its runs. */
  function* changedRuns(start: number) {
    let last: readonly Run[] | null = null;
    for (let k = 0; k < LAP_UNITS; k++) {
      const u = (start + k) % LAP_UNITS,
        runs = runsAt(u);
      if (runs !== last) yield [u, runs] as const;
      last = runs;
    }
  }
  // Each run as long as it lasts, cut at the line.
  const lasting: { run: Run; from: number; to: number }[] = [];
  const open = new Map<string, { run: Run; from: number }>();
  const close = (key: string, u: number) => {
    const { run, from } = open.get(key)!;
    open.delete(key);
    if (from < line && u > line) lasting.push({ run, from, to: line }, { run, from: line, to: u });
    else lasting.push({ run, from, to: u });
  };
  for (const [u, runs] of changedRuns(0)) {
    const keys = new Set(runs.map((r) => r.key));
    for (const key of [...open.keys()]) if (!keys.has(key)) close(key, u);
    for (const run of runs) if (!open.has(run.key)) open.set(run.key, { run, from: u });
  }
  for (const key of [...open.keys()]) close(key, LAP_UNITS);
  // Where a unit lies on the lap (the table's end its start), a run's end at the line the lap's end.
  const at = (u: number, end: boolean) => (end && u === line ? length : station(u % LAP_UNITS));
  const unit = length / LAP_UNITS;
  const lateral = (side: Run['side'], column: number) =>
    side === 'left' ? laneLateral('a', 'left', column * metres) : micrometre((column - centre) * metres);
  const part = (run: Run, from: number, to: number): SurfacePart => ({
    from,
    to,
    left: run.outer ? micrometre(-centre * metres) : lateral(run.side, run.from),
    right: lateral(run.side, run.to),
    color: run.color,
  });
  // The bands in turn from the line, each a kerb where it is striped.
  const kerbs: SurfaceStrip[] = [];
  const bands = new Map<string, Band>();
  const endBand = (key: string, u: number) => {
    const { side, from, to, start, striped } = bands.get(key)!;
    bands.delete(key);
    if (!striped) return;
    const [left, right] = [lateral(side, from), lateral(side, to)];
    kerbs.push({
      parts: [{ from: at(start, false), to: at(u, true), left, right, color: null, material: 'KERB' }],
      every: 0,
      count: 1,
    });
  };
  for (const [u, row] of changedRuns(line)) {
    const now = bandsOf(row);
    for (const key of [...bands.keys()]) if (!now.has(key)) endBand(key, u);
    for (const [key, runs] of now) {
      const band = bands.get(key);
      if (band) {
        band.striped ||= changes(band.runs, runs);
        band.runs = runs;
      } else
        bands.set(key, {
          side: runs[0]!.side,
          from: runs[0]!.from,
          to: runs.at(-1)!.to,
          start: u,
          runs,
          striped: false,
        });
    }
  }
  for (const key of [...bands.keys()]) endBand(key, line);
  // The runs of one key and length in turn: those recurring at one spacing a repeat, the others each alone.
  const groups = new Map<string, { run: Run; from: number; to: number }[]>();
  for (const l of lasting) {
    const key = `${l.run.key} ${l.to - l.from}`;
    const group = groups.get(key);
    if (group) group.push(l);
    else groups.set(key, [l]);
  }
  const alone: { side: Run['side']; strip: SurfaceStrip }[] = [];
  const repeats = new Map<string, { side: Run['side']; every: number; count: number; part: SurfacePart }[]>();
  const single = (run: Run, from: number, to: number) => {
    if (to - from > 1e-6) alone.push({ side: run.side, strip: { parts: [part(run, from, to)], every: 0, count: 1 } });
  };
  /**
   * A run recurring `count` times `spacing` units apart from unit `u`, `size` units each, over the stretch from its first
   * time's curve table position to its last's end: its times at their phase counted from the line in the lap's mean
   * units, its length and spacing kept (Places and patterns), the stretch's ends cut; a time within half a unit of the
   * stretch's end is counted, not cut.
   */
  const recurring = (run: Run, u: number, spacing: number, count: number, size: number) => {
    const [a, b] = [at(u, false), at(u + (count - 1) * spacing + size, true)];
    const [every, span] = [micrometre(spacing * unit), size * unit];
    const phase = ((((u - line) % spacing) + spacing) % spacing) * unit;
    // Within half a unit, the picture's least step, a time is where its unit is.
    const near = unit / 2 / every;
    const first = phase + Math.ceil((a - phase) / every - near) * every;
    const times = Math.max(0, Math.floor((b - first - span) / every + near) + 1);
    single(run, a, Math.min(b, first - every + span));
    if (times >= 2) {
      const key = `${run.side} ${every} ${times}`;
      const entry = { side: run.side, every, count: times, part: part(run, first, first + span) };
      const same = repeats.get(key);
      if (same) same.push(entry);
      else repeats.set(key, [entry]);
    } else if (times === 1) single(run, first, first + span);
    const after = first + times * every;
    single(run, Math.max(a, after), Math.min(b, after + span));
  };
  for (const group of groups.values()) {
    group.sort((a, b) => a.from - b.from);
    for (let i = 0; i < group.length;) {
      const spacing = i + 1 < group.length ? group[i + 1]!.from - group[i]!.from : 0;
      let j = i;
      // One recurring: its times at one spacing, on one side of the line.
      while (
        j + 1 < group.length &&
        group[j + 1]!.from - group[j]!.from === spacing &&
        group[j + 1]!.from < line === group[i]!.from < line
      )
        j++;
      const { run, from, to } = group[i]!;
      if (j - i + 1 >= REPEATED) {
        recurring(run, from, spacing, j - i + 1, to - from);
        i = j + 1;
      } else {
        single(run, at(from, false), at(to, true));
        i += 1;
      }
    }
  }
  // Repeats of one spacing and count whose first times begin within one spacing of each other: one pattern.
  const patterns: { side: Run['side']; strip: SurfaceStrip }[] = [];
  for (const same of repeats.values()) {
    same.sort((a, b) => a.part.from - b.part.from);
    for (let i = 0; i < same.length;) {
      let j = i;
      while (j + 1 < same.length && same[j + 1]!.part.from - same[i]!.part.from < same[i]!.every) j++;
      const { side, every, count } = same[i]!;
      patterns.push({ side, strip: { parts: same.slice(i, j + 1).map((e) => e.part), every, count } });
      i = j + 1;
    }
  }
  // Left of P first, so that the right part lies over where they meet.
  const colors = [...patterns, ...alone].sort((a, b) => (a.side === b.side ? 0 : a.side === 'left' ? -1 : 1));
  return [...kerbs, ...colors.map((e) => e.strip)];
}
