/**
 * WEC LE MANS 24's research commands ([Development](../../../docs/development.md#research-tools)): each prints one
 * JSON result, or its diagnostics and exits 1.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';
import { rgb555ToRgba, unpackRgba } from '../../../src/image/rgb555.js';
import { command, readSource, zipOptions, type RoadDataCommands } from '../../road-data/road-data-commands.js';
import { numberOption } from '../../node/authoring-io.js';
import { ADDRESS_PENS, drawnPen } from '../../road-data/konami/gx602-sprites.js';
import {
  assembleWecLeMans24Main,
  assembleWecLeMans24Sprites,
  WEC_LE_MANS_24_ROMS,
} from '../../road-data/wec-le-mans-24/wec-le-mans-24-rom.js';
import {
  COLOUR_CODES,
  colours,
  picture,
  PICTURES,
  sizePens,
  TIMES,
} from '../../road-data/wec-le-mans-24/wec-le-mans-24-sprites.js';

/** Where the pictures are drawn: research output, outside Git. */
const DRAWN = 'reference-media/wec-le-mans-24/research';

/** A picture's largest size drawn as a PNG, its pens in colour code `code`'s colours at `time`, the rest clear. */
async function draw(file: string, pens: Uint8Array, width: number, height: number, rgb: readonly number[]) {
  const png = new PNG({ width, height });
  pens.forEach((pen, at) => {
    if (!drawnPen(pen)) return;
    const { r, g, b, a } = unpackRgba(rgb555ToRgba(rgb[pen - 1]!));
    png.data.set([r, g, b, a], 4 * at);
  });
  await writeFile(file, PNG.sync.write(png));
}

export const WEC_LE_MANS_24_COMMANDS: RoadDataCommands = Object.freeze({
  'wec-le-mans-24-pictures': command(
    { ...zipOptions(WEC_LE_MANS_24_ROMS), '--colour': 'value', '--time': 'value', '--draw': 'flag' },
    async function* (options) {
      const { set } = await readSource(WEC_LE_MANS_24_ROMS, options);
      const main = assembleWecLeMans24Main(set);
      const pens = assembleWecLeMans24Sprites(set);
      const code = numberOption(options, '--colour', { whole: true, min: 0, max: COLOUR_CODES - 1 }, 0);
      const time = numberOption(options, '--time', { whole: true, min: 0, max: TIMES - 1 }, 0);
      const rgb = colours(main, code, time);
      if (options.has('--draw')) await mkdir(DRAWN, { recursive: true });
      const outside: string[] = [];
      for (let n = 0; n < PICTURES; n++) {
        const { sizes } = picture(main, n);
        sizes.forEach((size, k) => {
          if ((size.address + (size.width * size.height) / ADDRESS_PENS) * ADDRESS_PENS > pens.length)
            outside.push(`0x${n.toString(16)}:${k}`);
        });
        const [first] = sizes;
        if (options.has('--draw') && first!.width && first!.height)
          await draw(
            path.join(DRAWN, `picture-${n.toString(16).padStart(3, '0')}.png`),
            sizePens(pens, first!),
            first!.width,
            first!.height,
            rgb,
          );
      }
      yield {
        ok: outside.length === 0,
        pictures: PICTURES,
        outside,
        colour: code,
        time,
        drawn: options.has('--draw') ? DRAWN : null,
      };
    },
  ),
});
