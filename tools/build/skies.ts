import { PNG } from 'pngjs';
import { rgbaToRgb555, unpackRgba } from '../../src/image/rgb555.js';
import { compileSkyPicture, SKY_HEIGHT } from '../../src/image/sky-picture.js';
import { openContent, type ContentChange } from '../node/node-content-store.js';
import { reportError } from '../node/authoring-io.js';
import { requireInput } from '../authoring/authoring-error.js';
import { decodeSpritePng } from '../graphics/sprite-png.js';
import { CLEAR, drawSkyPicture, type PlanePixels, type SkyPixels } from '../graphics/sky-planes.js';

/**
 * The skies command: draw every course sky from its two planes' sources, `content/sky-sources/<name>-back.png` and
 * `<name>-front.png`, each at its own size, the front clear where its source is, and write it as the course image
 * `content/images/<name>.json`. A sky's other palettes are sources of the same picture in other colors,
 * `<name>.<palette>-back.png` and `<name>.<palette>-front.png`.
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
  const sky = async (name: string): Promise<SkyPixels> => ({
    back: await plane(`${SOURCES}${name}${BACK}`),
    front: await plane(`${SOURCES}${name}-front.png`),
  });
  /** Each sky's other palettes, by its name. */
  const names = new Map<string, string[]>();
  for (const file of await store.list('sky-sources')) {
    if (!file.endsWith(BACK)) continue;
    const [name, palette] = file.slice(0, -BACK.length).split('.') as [string, string?];
    names.set(name, [...(names.get(name) ?? []), ...(palette === undefined ? [] : [palette])]);
  }
  const changes: ContentChange[] = [],
    skies: { image: string; recolored: number }[] = [];
  for (const [name, palettes] of names) {
    const recolored = new Map<string, SkyPixels>();
    for (const palette of palettes) recolored.set(palette, await sky(`${name}.${palette}`));
    const { document, changed } = drawSkyPicture(name, await sky(name), recolored);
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
