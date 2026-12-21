import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { compileFrontEndSelection, FRONT_END_SELECTION_FORMAT } from '../../src/content/front-end-selection.js';

const DOCUMENT = 'content/front-end/selection.json';
const track = (id) => Object.freeze({ id });
const music = [track('placeholder-one'), track('placeholder-two')];
const picture = (columns = 40, rows = 30, opaque = true) => Object.freeze({ columns, rows, opaque });
// A series document; `world` false for one without a world of its own (FREE PLAY), which has no image or track.
const series = (id, dev = false, world = true) =>
  Object.freeze({
    id,
    dev,
    title: id.toUpperCase(),
    description: `${id} described`,
    image: world ? picture() : null,
    music: { title: world ? music[0] : null },
    classes: [],
  });
// A listed series' entry: one with a document names nothing, one without names its title track, title, description
// and picture, its ID's unless given (null for none yet).
const listed = (id, music = null, image = id) =>
  music === null
    ? { id, music, title: null, description: null, image: null }
    : { id, music, title: id.toUpperCase(), description: `${id} described`, image };
const catalog = (...all) => Object.freeze({ series: all, seriesClass: () => null });
const document = (seriesEntries) => ({ ...FRONT_END_SELECTION_FORMAT, series: seriesEntries });
// The selection admitted as the build admits it: the selection, or the one diagnostic's path and message.
const admitted = (
  value,
  { all = [series('club')], pictures = new Map([['club', picture()]]), tracks = music } = {},
) => {
  const result = compileFrontEndSelection(
    { id: 'selection', path: DOCUMENT, value },
    catalog(...all),
    pictures,
    tracks,
  );
  return result.ok ? result.value : { path: result.diagnostics[0].path, message: result.diagnostics[0].message };
};

test('the authored selection lists the series', async () => {
  const value = JSON.parse(await readFile(new URL(`../../${DOCUMENT}`, import.meta.url), 'utf8'));
  // Every listed series has its screen picture, or no world of its own, so SELECT SERIES shows them all, in the list's
  // order; one with a document takes its track from it, and one without names a delivered track.
  const authored = async (directory) =>
    (await readdir(new URL(`../../content/${directory}/`, import.meta.url)))
      .filter((name) => name.endsWith('.json'))
      .map((name) => name.slice(0, -'.json'.length));
  const seriesDocument = async (name) =>
    JSON.parse(await readFile(new URL(`../../content/series/${name}.json`, import.meta.url), 'utf8'));
  const selection = admitted(value, {
    all: await Promise.all(
      (await authored('series')).map(async (name) => {
        const { dev, image } = await seriesDocument(name);
        return series(name.slice(0, -'.series'.length), dev, image !== null);
      }),
    ),
    pictures: new Map((await authored('screen-pictures')).map((id) => [id, picture()])),
    tracks: (await authored('music')).map(track),
  });
  assert.deepEqual(
    selection.seriesRow(false).map((s) => s.id),
    value.series.map((entry) => entry.id),
  );
  assert.equal(selection.unpictured, 0);
});

test('a listed series shows the picture its definition names, and the series admit only what is whole', () => {
  // A series without a document names its title track and picture, or none yet, when it is passed over and counted; one
  // with a document shows its document's picture, whatever the pictures of its ID.
  const selection = admitted(
    document([
      listed('club'),
      listed('tribute', 'placeholder-two', 'tribute-world'),
      listed('later', 'placeholder-one', null),
    ]),
    {
      all: [series('club'), series('lab', true)],
      pictures: new Map([['tribute-world', picture()]]),
    },
  );
  assert.deepEqual(
    selection.seriesRow(false).map((s) => [s.id, s.series?.id ?? null, s.titleTrack.id, s.name, s.description]),
    [
      ['club', 'club', 'placeholder-one', 'CLUB', 'club described'],
      ['tribute', null, 'placeholder-two', 'TRIBUTE', 'tribute described'],
    ],
  );
  // A series without a world of its own shows without a picture, silent.
  const free = admitted(document([listed('club'), listed('free')]), {
    all: [series('club'), series('free', false, false)],
  });
  assert.deepEqual(
    free.seriesRow(false).map((s) => [s.id, s.picture === null, s.titleTrack?.id ?? null]),
    [
      ['club', false, 'placeholder-one'],
      ['free', true, null],
    ],
  );
  // DEV series follow the list with dev=1, each with its document's image.
  assert.deepEqual(
    selection.seriesRow(true).map((s) => s.id),
    ['club', 'tribute', 'lab'],
  );
  assert.equal(selection.unpictured, 1);

  // Each failure names what fails.
  assert.deepEqual(admitted(document([])), { path: '/series', message: 'Series club is not listed' });
  assert.deepEqual(admitted(document([listed('club', 'placeholder-one')])), {
    path: '/series/0/music',
    message: 'Series club takes its title track, title and description from its document',
  });
  assert.deepEqual(admitted(document([listed('club'), listed('new')])), {
    path: '/series/1/music',
    message: 'Series new has no document yet and names its title track, title and description',
  });
  assert.deepEqual(admitted(document([listed('club'), listed('new', 'none')])), {
    path: '/series/1/music',
    message: 'Unknown track none',
  });
  assert.deepEqual(admitted(document([listed('club'), { ...listed('new', 'placeholder-one'), title: null }])), {
    path: '/series/1/title',
    message: 'Series new has no document yet and names its title track, title and description',
  });
  assert.deepEqual(
    admitted(document([listed('club'), listed('new', 'placeholder-one')]), {
      pictures: new Map([['new', picture(36, 14)]]),
    }),
    { path: '/series/1/image', message: 'A series image is an opaque screen picture of 40×30 tiles' },
  );
  assert.deepEqual(admitted(document([listed('club'), listed('new', 'placeholder-one', 'none')])), {
    path: '/series/1/image',
    message: 'Unknown screen picture none',
  });
  assert.deepEqual(admitted(document([{ ...listed('club'), image: 'club' }])), {
    path: '/series/0/image',
    message: 'Series club takes its picture from its document',
  });
  assert.deepEqual(
    admitted(document([listed('club'), listed('lab')]), {
      all: [series('club'), series('lab', true)],
    }),
    { path: '/series/1/id', message: 'DEV series lab is not listed' },
  );
});
