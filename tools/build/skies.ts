import { PNG } from 'pngjs';
import { readDictionary, readDocument, readRecord } from '../../src/core/admission.js';
import { rgbaToRgb555 } from '../../src/image/rgb555.js';
import { compileSkyPicture, readSkyBack, SKY_HEIGHT } from '../../src/image/sky-picture.js';
import { openContent, type ContentChange } from '../node/node-content-store.js';
import { reportError } from '../node/authoring-io.js';
import { requireInput } from '../authoring/authoring-error.js';
import { decodeSpritePng } from '../graphics/sprite-png.js';
import { drawSkyPicture } from '../graphics/sky-planes.js';

/**
 * The skies command: draw every course sky the recipes name (`content/sky-sources/recipes.json`: each its back plane's
 * colors) from its source beside them, `<name>.png`, the whole sky at its own size, and write it as the course image
 * `content/images/<name>.json`. Skies without a source are left as they are.
 */
const USAGE = 'Usage: npm run skies';
const RECIPES = 'sky-sources/recipes.json';

try {
  requireInput(process.argv.length === 2, '/arguments', USAGE);
  using content = await openContent('npm run skies', 'author');
  const { store } = content;
  const recipes = readDocument(
    JSON.parse(new TextDecoder().decode(await store.read(RECIPES))) as unknown,
    ['format', 'version', 'skies'],
    'superoutride.sky-recipes',
    1,
  );
  const backs = readDictionary(recipes.skies, '/skies', (value, path) =>
    readSkyBack(readRecord(value, path, ['back']).back, `${path}/back`),
  );
  const changes: ContentChange[] = [],
    skies: { image: string; recolored: number }[] = [];
  for (const [name, back] of Object.entries(backs)) {
    const source = await decodeSpritePng(await store.read(`sky-sources/${name}.png`), PNG);
    requireInput(source.height === SKY_HEIGHT, `/sky-sources/${name}`, `A sky's source is ${SKY_HEIGHT} lines high`);
    const { document, changed } = drawSkyPicture(name, Array.from(source.pixels, rgbaToRgb555), source.width, back);
    compileSkyPicture(document);
    // Course images are saved as their exact compact bytes.
    const path = `images/${name}.json`;
    changes.push({ path, bytes: new TextEncoder().encode(JSON.stringify(document)) });
    skies.push({ image: `content/${path}`, recolored: changed });
  }
  await content.apply(changes);
  console.log(JSON.stringify({ ok: true, skies }));
} catch (error) {
  reportError(error);
}
