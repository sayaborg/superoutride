import { PNG } from 'pngjs';
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { rgb555ToRgba, unpackRgba } from '../../src/image/rgb555.js';
import { openContent } from '../node/node-content-store.js';
import { reportError } from '../node/authoring-io.js';
import { requireInput } from '../authoring/authoring-error.js';
import {
  generateShapeSpriteSet,
  generateVehicleSpriteSet,
  readVehicleParts,
} from '../graphics/vehicle-picture-sources.js';
import { VEHICLE_SHAPE_RECIPE_FORMAT } from '../graphics/vehicle-shape-recipe.js';
import { readIfPresent } from '../authoring/content-store.js';
import { vehiclePath } from '../authoring/vehicle-folders.js';
import { generateModelSpriteSet } from '../graphics/vehicle-model-sources.js';
import { VEHICLE_MODEL_RECIPE_FORMAT, type ModelSource } from '../graphics/vehicle-model-recipe.js';

/**
 * The pictures command: generate a vehicle's sprite set from its recipe (`content/vehicles/<ID>/pictures.json`) and
 * write it as `content/sprites/<set>.json`, the set its listing names. A four-view recipe's views lie beside it; a shape recipe needs nothing
 * more; a model recipe's model is kept off main, at the commit and path its recipe names, which the command fetches
 * from `origin`, or is given by `--model`; a model whose SHA-256 is not the recipe's is refused. What
 * it writes is as generated; a saved set may be a finished one, so the command replaces a saved set only when told to.
 * It also writes a check sheet of every full-size picture over its shadow, `dist/pictures/<set>.png`, which nothing
 * reads.
 */
const USAGE = 'Usage: npm run pictures -- <vehicle ID> [replace] [--model <file.glb>]';

/** The model kept where its recipe says: its commit fetched from `origin` (once), its file read there. */
async function keptModel({ commit, path }: ModelSource) {
  const git = (...args: string[]) =>
    promisify(execFile)('git', args, { encoding: 'buffer', maxBuffer: 1 << 30 }).then(({ stdout }) => stdout);
  await git('cat-file', '-e', `${commit}^{commit}`).catch(() =>
    git('fetch', '--quiet', '--depth', '1', 'origin', commit),
  );
  return new Uint8Array(await git('show', `${commit}:${path}`));
}

const [vehicle, ...rest] = process.argv.slice(2);
try {
  const at = rest.indexOf('--model');
  const modelFile = at < 0 ? null : rest[at + 1];
  const args = at < 0 ? rest : rest.filter((_, i) => i !== at && i !== at + 1);
  requireInput(
    vehicle && modelFile !== undefined && (!args.length || (args.length === 1 && args[0] === 'replace')),
    '/arguments',
    USAGE,
  );
  using content = await openContent('npm run pictures', 'author');
  const { store } = content;
  const recipePath = vehiclePath(vehicle!, 'pictures.json'),
    recipeBytes = await readIfPresent(store, recipePath);
  requireInput(recipeBytes, '/arguments', `${vehicle} has no recipe of its own: content/${recipePath}`);
  const { set } = await readVehicleParts(store, vehicle!);
  requireInput(
    args.length || !(await store.list('sprites')).includes(`${set}.json`),
    '/arguments',
    `content/sprites/${set}.json is saved and may be a finished set: add "replace" to write the generated set over it`,
  );
  const recipe = JSON.parse(new TextDecoder().decode(recipeBytes)) as { format?: unknown };
  const fromModel = recipe.format === VEHICLE_MODEL_RECIPE_FORMAT;
  requireInput(fromModel || modelFile === null, '/arguments', `${set} is not made from a model: no --model`);
  const progress = (done: number, of: number) => process.stderr.write(`\r${set}: ${done}/${of} directions`);
  const { document, path, bytes } = fromModel
    ? await generateModelSpriteSet(
        store,
        vehicle,
        recipe,
        modelFile === null ? keptModel : async () => new Uint8Array(await readFile(modelFile!)),
        PNG,
        progress,
      )
    : recipe.format === VEHICLE_SHAPE_RECIPE_FORMAT
      ? await generateShapeSpriteSet(store, vehicle, recipe, progress)
      : await generateVehicleSpriteSet(store, vehicle, recipe, PNG, progress);
  process.stderr.write('\n');
  await content.apply([{ path, bytes }]);

  // The check sheet: eight directions a row, each cell holding the largest full-size picture and its shadow.
  const palette = [0, ...Object.values(document.palettes)[0]!, document.brakeLamp.off].map((color) =>
    unpackRgba(rgb555ToRgba(color)),
  );
  const first = document.pictures.map((picture) => picture.sizes[0]!);
  const extent = (of: (frame: { width: number; height: number; anchorX: number; anchorY: number }) => number) =>
    Math.ceil(Math.max(...first.flatMap((size) => [of(size), of(size.shadow)]))) + 1;
  const left = extent((frame) => frame.anchorX),
    right = extent((frame) => frame.width - frame.anchorX),
    up = extent((frame) => frame.anchorY),
    down = extent((frame) => frame.height - frame.anchorY);
  const cellWidth = left + right,
    cellHeight = up + down,
    columns = 8,
    rows = Math.ceil(first.length / columns);
  const sheet = new PNG({ width: columns * cellWidth, height: rows * cellHeight });
  for (let i = 0; i < sheet.data.length; i += 4) sheet.data.set([96, 96, 100, 255], i);
  first.forEach((size, index) => {
    const originX = (index % columns) * cellWidth + left,
      originY = Math.floor(index / columns) * cellHeight + up;
    const put = (frame: typeof size.shadow, paint: (digit: number, at: number) => void) => {
      const x0 = originX - Math.round(frame.anchorX + 0.5),
        y0 = originY - Math.round(frame.anchorY + 0.5);
      frame.rows.forEach((row, y) =>
        Array.from(row, (digit, x) => {
          const value = parseInt(digit, 16);
          if (value) paint(value, ((y0 + y) * sheet.width + x0 + x) * 4);
        }),
      );
    };
    put(size.shadow, (_, at) => sheet.data.set([48, 48, 50, 255], at));
    put(size, (slot, at) => sheet.data.set([palette[slot]!.r, palette[slot]!.g, palette[slot]!.b, 255], at));
  });
  const sheetFile = new URL(`../../dist/pictures/${set}.png`, import.meta.url);
  await mkdir(new URL('./', sheetFile), { recursive: true });
  await writeFile(sheetFile, PNG.sync.write(sheet));
  console.log(
    JSON.stringify({ ok: true, set: `content/${path}`, bytes: bytes.length, sheet: `dist/pictures/${set}.png` }),
  );
} catch (error) {
  // A source's or the PNG decoder's refusal is the caller's input error.
  reportError(
    error instanceof RangeError
      ? { diagnostics: [{ kind: 'tool', code: 'invalid_input', path: '/arguments', message: error.message }] }
      : error,
  );
}
