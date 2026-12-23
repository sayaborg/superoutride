/**
 * The shadows an original painted at its pictures' feet, taken where the pictures are raised ([Shadows at the
 * feet](../../../docs/original-road-data.md#shadows-at-the-feet), K, 2026-12-12): one rule over every standing
 * picture, K's table able to keep one or to take one the rule leaves.
 */
import { reflectedOf, reflectionName } from '../../graphics/sprite-mirror.js';
import type { CourseDocument } from '../../../src/course/course-document.js';
import type { CourseImageDocument } from '../../../src/image/sprite.js';
import { formatSavedJson } from '../../../src/content/saved-json.js';
import type { OriginalOutputs } from './conversion.js';
import { spriteTable, tableKey } from './sprite-rules.js';

/** The brightest a picture's darkest color may be and still be a shadow's, by `brightness`. */
const SHADOW_BRIGHTNESS = 40;

/** A color's brightness: twice its red, five times its green and its blue, each of its 5 bits. */
export const brightness = (color: number) => 2 * ((color >> 10) & 31) + 5 * ((color >> 5) & 31) + (color & 31);

/** A picture as the rule reads it: its row-major indices `width` wide, 0 transparent, and its colors by index. */
export interface FootPicture {
  readonly width: number;
  readonly height: number;
  readonly indices: readonly number[];
  readonly colors: readonly number[];
}

/**
 * What the rule finds in a picture: no shadow at its feet (`none`), one it leaves as the picture's body shows its color
 * beside it (`kept`), or one it takes (`taken`); `pixels`, the shadow's (row-major indices), `found` where kept.
 */
export type FootShadow =
  { readonly kind: 'none' } | { readonly kind: 'kept' | 'taken'; readonly pixels: ReadonlySet<number> };

const NONE: FootShadow = Object.freeze({ kind: 'none' });

/** Each pixel's 8 neighbours within a picture `width` by `height`. */
function* around(at: number, width: number, height: number) {
  const [x, y] = [at % width, Math.floor(at / width)];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++)
      if ((dx || dy) && x + dx >= 0 && x + dx < width && y + dy >= 0 && y + dy < height)
        yield (y + dy) * width + x + dx;
}

/** The pixels of `of` connected to `from` through `of` by their 8 neighbours, `from` among them. */
function connected(from: Iterable<number>, of: (at: number) => boolean, width: number, height: number) {
  const found = new Set(from);
  const queue = [...found];
  while (queue.length)
    for (const next of around(queue.pop()!, width, height))
      if (!found.has(next) && of(next)) {
        found.add(next);
        queue.push(next);
      }
  return found;
}

/** The least and the greatest of `values`, however many. */
const least = (values: Iterable<number>) => {
  let found = Infinity;
  for (const v of values) if (v < found) found = v;
  return found;
};
const greatest = (values: Iterable<number>) => -least([...values].map((v) => -v));

/** The middle of `values`, the mean of the two middle ones where they are even. */
const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
};

/**
 * A blob of seeds cut where it climbs a trunk or a pillar (the rule's step 5): from its widest row (the lowest of
 * them) up to the first row narrower than half of it; a part above that row taller than its widest row is a pillar,
 * and the blob loses the first row from its bottom up no wider than 1.5 pillar widths (its part's upper half's
 * rows' median) and every row above it.
 */
function cutAtPillar(blob: ReadonlySet<number>, width: number): Set<number> {
  const rows = new Map<number, number>();
  for (const at of blob) rows.set(Math.floor(at / width), (rows.get(Math.floor(at / width)) ?? 0) + 1);
  const ys = [...rows.keys()].sort((a, b) => a - b);
  const widest = greatest(rows.values());
  const widestRow = ys.filter((y) => rows.get(y) === widest).at(-1)!;
  let narrow: number | undefined;
  for (let y = widestRow; y >= ys[0]!; y--)
    if ((rows.get(y) ?? 0) < widest / 2) {
      narrow = y;
      break;
    }
  if (narrow === undefined) return new Set(blob);
  const part = ys.filter((y) => y <= narrow!);
  if (part.length <= greatest([0, ...part.map((y) => rows.get(y)!)])) return new Set(blob);
  const pillar = median(part.slice(0, Math.max(1, part.length >> 1)).map((y) => rows.get(y)!));
  const from = [...ys].reverse().find((y) => rows.get(y)! <= 1.5 * pillar)!;
  return new Set([...blob].filter((at) => Math.floor(at / width) > from));
}

/**
 * The shadow painted at a picture's feet (the rule's steps 1 to 8): of its darkest color (by `brightness`, no brighter
 * than `SHADOW_BRIGHTNESS`, and the only color that dark), the pixels under which down their columns lie only that
 * color or none, in blobs by their 8 neighbours; each blob reaching within 2 rows of the picture's lowest colored row,
 * cut at a pillar (`cutAtPillar`), at least 1.3 times as many columns as the body's in the 3 rows above it (where they
 * hold any), at most half as many rows as columns and at most a quarter of the picture's colored height. Those blobs
 * and the pixels of that color connected to them, from their top row down, are its shadow; it is kept where a pixel of
 * that color touches it still, the body showing that color too. `take` takes such a one all the same.
 */
export function footShadow(picture: FootPicture, take = false): FootShadow {
  const { width, height, indices, colors } = picture;
  const used = new Set(indices.filter((v) => v).map((v) => colors[v]!));
  if (!used.size) return NONE;
  const darkest = least([...used].map(brightness));
  const dark = [...used].filter((c) => brightness(c) === darkest);
  if (darkest > SHADOW_BRIGHTNESS || dark.length > 1) return NONE;
  const isShadow = (at: number) => indices[at] !== 0 && colors[indices[at]!] === dark[0];
  const coloredRows = Array.from({ length: height }, (_, y) => y).filter((y) =>
    indices.slice(y * width, (y + 1) * width).some((v) => v),
  );
  const [top, lowest] = [coloredRows[0]!, coloredRows.at(-1)!];
  const seeds = new Set<number>();
  for (let x = 0; x < width; x++)
    for (let y = height - 1; y >= 0; y--) {
      const at = y * width + x;
      if (indices[at] && !isShadow(at)) break;
      if (isShadow(at)) seeds.add(at);
    }
  const kept: Set<number>[] = [];
  const seen = new Set<number>();
  for (const seed of seeds) {
    if (seen.has(seed)) continue;
    const blob = connected([seed], (at) => seeds.has(at), width, height);
    for (const at of blob) seen.add(at);
    if (greatest([...blob].map((at) => Math.floor(at / width))) < lowest - 2) continue;
    const shadow = cutAtPillar(blob, width);
    if (!shadow.size) continue;
    const ys = [...shadow].map((at) => Math.floor(at / width));
    const shadowTop = least(ys);
    const columns = new Set([...shadow].map((at) => at % width)).size;
    const above = new Set<number>();
    for (let y = Math.max(0, shadowTop - 3); y < shadowTop; y++)
      for (let x = 0; x < width; x++) if (indices[y * width + x] && !shadow.has(y * width + x)) above.add(x);
    const rows = greatest(ys) - shadowTop + 1;
    if (above.size && columns < 1.3 * above.size) continue;
    if (rows > columns / 2 || rows > (lowest - top + 1) / 4) continue;
    kept.push(shadow);
  }
  if (!kept.length) return NONE;
  const union = kept.flatMap((blob) => [...blob]);
  const unionTop = least(union.map((at) => Math.floor(at / width)));
  const pixels = connected(union, (at) => isShadow(at) && Math.floor(at / width) >= unionTop, width, height);
  const touched = [...pixels].some((at) => [...around(at, width, height)].some((n) => !pixels.has(n) && isShadow(n)));
  return { kind: touched && !take ? 'kept' : 'taken', pixels };
}

/**
 * A picture with its shadow `pixels` taken (the rule's step 9): those pixels clear, and the rows below its body's
 * lowest left, its base point that row's bottom edge; null where no body is left.
 */
export function withoutShadow(image: CourseImageDocument, pixels: ReadonlySet<number>): CourseImageDocument | null {
  const indices = image.indices.map((v, at) => (pixels.has(at) ? 0 : v));
  let lowest = -1;
  for (let at = 0; at < indices.length; at++) if (indices[at]) lowest = Math.floor(at / image.width);
  if (lowest < 0) return null;
  const { anchorY: _, ...rest } = image;
  return { ...rest, height: lowest + 1, indices: indices.slice(0, (lowest + 1) * image.width) };
}

/** The other name of a picture and its mirror image, before what else its name ends in. */
function mirrorOf(name: string) {
  const [ending] = name.match(/(-flipped)?(-unshaded)?$/)!;
  const picture = name.slice(0, name.length - ending.length);
  return `${reflectedOf(picture) ?? reflectionName(picture)}${ending}`;
}

/** Each sprite a course places, with its group's elements' own. */
function* placed(document: CourseDocument) {
  type Leaf = { image?: string; palette?: string | null; groundOffset?: number; elements?: Leaf[] };
  const leaves = function* (sprite: Leaf): Generator<Leaf> {
    if (sprite.elements) for (const element of sprite.elements) yield* leaves(element);
    else yield sprite;
  };
  for (const section of document.sections)
    for (const sprite of section.sprites as unknown as Leaf[]) for (const leaf of leaves(sprite)) yield leaf;
}

/** What the rule did with one picture, for its conversion's report. */
export interface FootShadowReport {
  readonly name: string;
  /** Taken, kept by the rule, kept by K's table, or not taken where the rule is unsure. */
  readonly outcome: 'taken' | 'kept' | 'kept by K' | 'unsure';
  readonly why?: string;
  readonly pixels: number;
  /** How many rows its base point rose. */
  readonly rows?: number;
}

/**
 * Take the shadows painted at the feet of a conversion's standing pictures (`footShadow`): each picture its courses
 * place standing (a sprite on the ground or sunk into it, at least once) that neither lies nor extends; a mirror image
 * as its picture is found, mirrored; decided in its default palette, and not taken where another palette its
 * placements use shows the shadow's color brighter than a shadow's, or where its base point is not its bottom edge.
 * K's table keeps one (`keepsShadow`) or takes one the rule keeps (`takesShadow`). Each picture found, in name order.
 */
export function takeFootShadows(outputs: OriginalOutputs): FootShadowReport[] {
  const palettes = new Map<string, Set<string | null>>();
  const standing = new Set<string>();
  for (const { document } of outputs.courses)
    for (const sprite of placed(document)) {
      if (!sprite.image) continue;
      palettes.set(sprite.image, (palettes.get(sprite.image) ?? new Set()).add(sprite.palette ?? null));
      if ((sprite.groundOffset ?? 0) <= 0) standing.add(sprite.image);
    }
  const images = new Map<string, CourseImageDocument>();
  const written = new Set(outputs.paths);
  for (const name of standing)
    if (written.has(`images/${name}.json`))
      images.set(name, JSON.parse(new TextDecoder().decode(outputs.bytes(`images/${name}.json`))));
  const table = spriteTable();
  const reports: FootShadowReport[] = [];
  const decided = new Map<string, FootShadow>();
  const decide = (name: string, image: CourseImageDocument): FootShadow => {
    const entry = table.get(tableKey(name));
    const colors = image.palettes[image.defaultPalette]!.colors;
    return footShadow({ ...image, colors }, entry?.takesShadow === true);
  };
  for (const name of [...images.keys()].sort()) {
    const image = images.get(name)!;
    if (image.lies || image.extend) continue;
    const other = mirrorOf(name);
    const mirrored = name !== other && name.length > other.length && images.has(other);
    // A mirror image is found as its picture is, its columns reversed.
    const shadow = mirrored
      ? flip(decided.get(other) ?? decide(other, images.get(other)!), image.width)
      : (decided.get(name) ?? decide(name, image));
    decided.set(name, shadow);
    if (shadow.kind === 'none') continue;
    const count = shadow.pixels.size;
    const report = (outcome: FootShadowReport['outcome'], why?: string) =>
      reports.push({ name, outcome, ...(why ? { why } : {}), pixels: count });
    if (shadow.kind === 'kept') {
      report('kept');
      continue;
    }
    if (table.get(tableKey(name))?.keepsShadow) {
      report('kept by K');
      continue;
    }
    if (image.anchorY !== undefined && image.anchorY !== image.height - 0.5) {
      report('unsure', 'its base point is not its bottom edge');
      continue;
    }
    const dark = new Set([...shadow.pixels].map((at) => image.indices[at]!));
    const brighter = [...(palettes.get(name) ?? [])].some(
      (p) =>
        p !== null &&
        p !== image.defaultPalette &&
        [...dark].some((v) => brightness(image.palettes[p]!.colors[v]!) > SHADOW_BRIGHTNESS),
    );
    if (brighter) {
      report('unsure', "another palette shows the shadow's color brighter than a shadow's");
      continue;
    }
    const taken = withoutShadow(image, shadow.pixels);
    if (!taken) {
      report('unsure', 'no body is left');
      continue;
    }
    outputs.revise(`images/${name}.json`, formatSavedJson(taken));
    reports.push({ name, outcome: 'taken', pixels: count, rows: image.height - taken.height });
  }
  return reports;
}

/** A shadow found in a picture, for its mirror image `width` wide. */
function flip(shadow: FootShadow, width: number): FootShadow {
  if (shadow.kind === 'none') return shadow;
  const pixels = new Set([...shadow.pixels].map((at) => at - (at % width) + width - 1 - (at % width)));
  return { kind: shadow.kind, pixels };
}
