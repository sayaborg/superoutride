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
// A teaser of a series without a document: its title track, title, description and picture, its ID's unless given.
const teaser = (id, music, image = id) => ({
  id,
  music,
  title: id.toUpperCase(),
  description: `${id} described`,
  image,
});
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
  // SELECT SERIES shows every listed series, in the list's order.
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
    value.series.map((entry) => entry.id ?? entry),
  );
});

test('a listed series shows its document or its teaser, and the series admit only what is whole', () => {
  const selection = admitted(document(['club', teaser('tribute', 'placeholder-two', 'tribute-world')]), {
    all: [series('club'), series('lab', true)],
    pictures: new Map([['tribute-world', picture()]]),
  });
  assert.deepEqual(
    selection.seriesRow(false).map((s) => [s.id, s.series?.id ?? null, s.titleTrack.id, s.name, s.description]),
    [
      ['club', 'club', 'placeholder-one', 'CLUB', 'club described'],
      ['tribute', null, 'placeholder-two', 'TRIBUTE', 'tribute described'],
    ],
  );
  // A series without a world of its own shows without a picture, silent.
  const free = admitted(document(['club', 'free']), {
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

  // Each failure names what fails.
  const refused = (entries, path, message, options) =>
    assert.deepEqual(admitted(document(entries), options), { path, message });
  refused([], '/series', 'Series club is not listed');
  refused([teaser('club', 'placeholder-one')], '/series/0', 'Series club has a document: list its ID');
  refused(['club', 'new'], '/series/1', 'Series new has no document');
  refused(['club', 'club'], '/series/1', 'Series club is listed twice');
  refused(['club', teaser('new', 'none')], '/series/1/music', 'Unknown track none');
  refused(['club', teaser('new', 'placeholder-one', 'none')], '/series/1/image', 'Unknown screen picture none');
  for (const key of ['music', 'title', 'description', 'image'])
    assert.equal(
      admitted(document(['club', { ...teaser('new', 'placeholder-one'), [key]: null }])).path,
      `/series/1/${key}`,
    );
  refused(
    ['club', teaser('new', 'placeholder-one')],
    '/series/1/image',
    'A series image is an opaque screen picture of 40×30 tiles',
    { pictures: new Map([['new', picture(36, 14)]]) },
  );
  refused(['club', 'lab'], '/series/1', 'DEV series lab is not listed', { all: [series('club'), series('lab', true)] });
});
