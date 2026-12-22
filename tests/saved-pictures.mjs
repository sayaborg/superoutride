import { mkdir, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { rgb555ToRgba, unpackRgba } from '../src/image/rgb555.js';

/**
 * Save a drawn RGB555 frame for inspection by eye as `.test-assets/<directory>/<name>.png`, each pixel `scale` across.
 * A test writes nothing into `dist/`, which is what the site serves.
 */
export async function saveTestPicture(directory, name, { width, height, pixels }, scale = 1) {
  const png = new PNG({ width: width * scale, height: height * scale });
  for (let y = 0; y < png.height; y++)
    for (let x = 0; x < png.width; x++) {
      const { r, g, b } = unpackRgba(rgb555ToRgba(pixels[Math.floor(y / scale) * width + Math.floor(x / scale)]));
      png.data.set([r, g, b, 255], (y * png.width + x) * 4);
    }
  const place = new URL(`../.test-assets/${directory}/`, import.meta.url);
  await mkdir(place, { recursive: true });
  await writeFile(new URL(`${name}.png`, place), PNG.sync.write(png));
}
