import { PNG } from 'pngjs';
import { rgbaToRgb555, unpackRgba } from '../../src/image/rgb555.js';
import { compileSkyPicture, SKY_HEIGHT } from '../../src/image/sky-picture.js';
import { openContent, type ContentChange } from '../node/node-content-store.js';
import { reportError } from '../node/authoring-io.js';
import { requireInput } from '../authoring/authoring-error.js';
import { decodeSpritePng } from '../graphics/sprite-png.js';
import { CLEAR, drawSkyPicture, type PlanePixels } from '../graphics/sky-planes.js';

/**
 * The skies command: draw every course sky from its two planes' sources, `content/sky-sources/<name>-back.png` and
 * `<name>-front.png`, each at its own size, the front clear where its source is, and write it as the course image
 * `content/images/<name>.json`.
 */
const USAGE = 'Usage: npm run skies';
const SOURCES = 'sky-sources/',
  BACK = '-back.png';

try {
  requireInput(process.argv.length === 2, '/arguments', USAGE);
  using content = await openContent('npm run skies', 'author');
  const { store } = content;
  const plane = async (path: string): Promise<PlanePixels> => {
    const { width, height, pixels } = await decodeSpritePng(await store.read(path), PNG);
    requireInput(height === SKY_HEIGHT, `/${path}`, `A sky's plane is ${SKY_HEIGHT} lines high`);
    return { width, pixels: Array.from(pixels, (pixel) => (unpackRgba(pixel).a ? rgbaToRgb555(pixel) : CLEAR)) };
  };
  const names = (await store.list('sky-sources'))
    .filter((file) => file.endsWith(BACK))
    .map((file) => file.slice(0, -BACK.length));
  const changes: ContentChange[] = [],
    skies: { image: string; recolored: number }[] = [];
  for (const name of names) {
    const { document, changed } = drawSkyPicture(name, {
      back: await plane(`${SOURCES}${name}${BACK}`),
      front: await plane(`${SOURCES}${name}-front.png`),
    });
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
