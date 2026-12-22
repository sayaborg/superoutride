import { PNG } from 'pngjs';
import { compileTilePicture } from '../../src/image/tile-picture.js';
import { SKY_TILE_ROWS } from '../../src/course/compiler/course-appearance.js';
import { openContent, type ContentChange } from '../node/node-content-store.js';
import { reportError } from '../node/authoring-io.js';
import { requireInput } from '../authoring/authoring-error.js';
import { drawTilePictures } from '../graphics/screen-pictures.js';

/**
 * The skies command: draw every course sky that has a source, `content/sky-sources/<name>.png` with its entry in that
 * directory's recipes (the screen picture recipe format), and write it as the course image `content/images/<name>.json`,
 * a tile picture `SKY_TILE_ROWS` tiles high and opaque. Skies without a source are left as they are.
 */
const USAGE = 'Usage: npm run skies';

try {
  requireInput(process.argv.length === 2, '/arguments', USAGE);
  using content = await openContent('npm run skies', 'author');
  const { store } = content;
  const skies: ContentChange[] = [];
  // No sources, no recipes: nothing to draw.
  const sources = (await store.list('sky-sources')).includes('recipes.json')
    ? await drawTilePictures(store, PNG, 'sky-sources')
    : new Map();
  for (const [name, document] of sources) {
    const picture = compileTilePicture(document);
    requireInput(
      picture.rows === SKY_TILE_ROWS && picture.opaque,
      `/sky-sources/${name}`,
      `A sky is an opaque tile picture ${SKY_TILE_ROWS} tiles high`,
    );
    // Course images are saved as their exact compact bytes.
    skies.push({ path: `images/${name}.json`, bytes: new TextEncoder().encode(JSON.stringify(document)) });
  }
  await content.apply(skies);
  console.log(JSON.stringify({ ok: true, skies: skies.map(({ path }) => `content/${path}`) }));
} catch (error) {
  reportError(error);
}
