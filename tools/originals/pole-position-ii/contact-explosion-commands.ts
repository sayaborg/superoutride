/**
 * The contact explosion every vehicle plays ([Authored contact
 * response](../../../docs/specifications/driving-and-contact.md#authored-contact-response)), made alone: its script
 * and pictures, POLE POSITION II's, from its ROMs.
 */
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../../src/image/sprite.js';
import { CONTACT_EXPLOSION_SCRIPT } from '../../../src/content/contact-explosion-pictures.js';
import { explosionPath, imagePath, readContentPlaces } from '../../authoring/content-places.js';
import { openContent, openContentToRead } from '../../node/node-content-store.js';
import { round3 } from '../shared/conversion.js';
import { command, readSource, zipOptions, type RoadDataCommands } from '../road-data-commands.js';
import { polePositionIIExplosion } from './pole-position-ii-explosion.js';
import { assemblePolePositionII, POLE_POSITION_II_ROMS } from './pole-position-ii-rom.js';

const NAME = 'npm run contact-explosion';

/**
 * The explosion as the report gives it: the player's car's depth, road line and size, a screen pixel there, the
 * debris' units and picture's pixel, metres, and its pictures' sizes, metres; its frames' count to the car's return and
 * the frame command 6 sets $81FE.
 */
function explosionReport(explosion: ReturnType<typeof polePositionIIExplosion>) {
  const { car, scales } = explosion;
  const four = (v: number) => Number(v.toPrecision(4));
  return {
    car: { depth: car.depth, line: car.line, size: car.size },
    screenPixel: four(scales.screenPixel),
    debris: { across: four(scales.debris.across), up: four(scales.debris.up), along: four(scales.debris.along) },
    debrisPixel: four(scales.debrisPixel),
    pictures: explosion.pictures.map((p) => ({
      name: p.name,
      width: round3(p.width),
      height: round3(p.grid.height / SPRITE_SOURCE_TEXELS_PER_METER),
    })),
    debrisPictures: explosion.debrisPictures.map((p) => ({ name: p.name, width: round3(p.width) })),
    recovers: explosion.document.recovers,
    signal: explosion.signal,
  };
}

export const CONTACT_EXPLOSION_COMMANDS: RoadDataCommands = Object.freeze({
  // With `--check`, its script and pictures compared with the saved ones.
  'contact-explosion': command(
    { ...zipOptions(POLE_POSITION_II_ROMS), '--check': 'flag' },
    async function* (options) {
      const check = options.has('--check');
      const { zips, set } = await readSource(POLE_POSITION_II_ROMS, options);
      const explosion = polePositionIIExplosion(assemblePolePositionII(set));
      using content = check ? { ...openContentToRead(NAME), apply: null } : await openContent(NAME, 'author');
      const places = await readContentPlaces(content.store);
      const drawn = [
        { path: explosionPath(CONTACT_EXPLOSION_SCRIPT), bytes: new TextEncoder().encode(explosion.script) },
        ...[...explosion.pictures, ...explosion.debrisPictures].map(({ name, image }) => ({
          path: imagePath(places, name),
          bytes: image.bytes,
        })),
      ];
      const saved = new Set(await content.store.paths(''));
      const changed: typeof drawn = [];
      for (const file of drawn)
        if (!saved.has(file.path) || !Buffer.from(file.bytes).equals(await content.store.read(file.path)))
          changed.push(file);
      const told = { zips, ...explosionReport(explosion), checked: check, changed: changed.map(({ path }) => path) };
      if (!content.apply) {
        yield { ok: !changed.length, ...told };
        return;
      }
      if (changed.length) await content.apply(changed);
      yield { ok: true, ...told };
    },
    [POLE_POSITION_II_ROMS],
  ),
});
