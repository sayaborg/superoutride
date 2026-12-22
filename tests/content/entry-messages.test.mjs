import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { TEXT_FIELDS } from '../../src/image/text-fields.js';
import { compileSeriesCatalog } from '../../src/content/series-catalog.js';
import { runMessages } from '../../src/race/run-plan.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

const content = await readDeliveredContent();
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const pictures = await loadScreenPictures(content);
const music = await loadMusic(content, TEXT_COLUMNS);
// A trial document: RENDEZVOUS's, whose course OUTRUN A has the TESTAROSSA on the grid (entry 0) and rivals
// appearing on the road, each with its stages (entry 1, the Turbo Esprit, in STAGE 1).
const series = JSON.parse(
  readFileSync(new URL('../../content/series/rendezvous.series.json', import.meta.url), 'utf8'),
);
const [outrun] = series.classes;
const courses = outrun.courses.map((road) => road.course);
/** The trial document with entry `index` of OUTRUN A given `messages`, `onward` null unless given. */
const compiled = (index, given) => {
  const messages = given && { onward: null, ...given };
  return compileSeriesCatalog(
    [
      {
        id: series.id,
        path: 'trial.series.json',
        value: {
          ...series,
          classes: [
            {
              ...outrun,
              courses: outrun.courses.map((road, i) =>
                i === 0
                  ? { ...road, entries: road.entries.map((e, j) => (j === index ? { ...e, messages } : e)) }
                  : road,
              ),
            },
          ],
        },
        sha256: '',
      },
    ],
    courses,
    vehicles,
    pictures,
    music,
  );
};
const refused = (index, messages, path) => {
  const result = compiled(index, messages);
  assert.equal(result.ok, false, JSON.stringify(messages));
  assert.match(result.diagnostics[0].path, new RegExp(`/classes/0/courses/0/entries/${index}/messages${path}$`));
};
const line = (n) => 'x'.repeat(n);

test("a message line holds the text layer's columns", () => {
  assert.equal(TEXT_FIELDS.message, TEXT_COLUMNS);
});

test('an entry appearing on the road may say a join and, with stages, fork messages ahead and behind; a speaker may be left out', () => {
  const message = { speaker: null, text: line(TEXT_FIELDS.message) };
  const messages = {
    join: { speaker: 'Tony', text: "Hi! I'm Tony. Catch me if you can." },
    fork: { ahead: message, behind: { speaker: 'Tony', text: 'You win.' } },
    onward: null,
  };
  const result = compiled(1, messages);
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  const entry = result.value.seriesClass('rendezvous', 'outrun').courses[0].entries[1];
  assert.deepEqual(entry.messages, messages);
  // Either alone, and either fork message alone.
  assert.ok(compiled(1, { join: null, fork: messages.fork }).ok);
  assert.ok(compiled(1, { join: messages.join, fork: null }).ok);
  assert.ok(compiled(1, { join: null, fork: { ahead: message, behind: null } }).ok);
  assert.ok(compiled(1, { join: null, fork: { ahead: null, behind: message } }).ok);
});

test('messages are refused where their event cannot come, empty, or longer than a line', () => {
  const message = { speaker: null, text: 'Hello.' };
  // The grid entry never joins, and with no stages reaches no fork.
  refused(0, { join: message, fork: null }, '/join');
  refused(0, { join: null, fork: { ahead: message, behind: null } }, '/fork');
  // Messages hold one at least, fork messages too: null holds none.
  refused(1, { join: null, fork: null }, '');
  // Onward messages at the forks it goes on at: only an entry with stages has them, and only one whose stages name a
  // fork to leave at says fork messages (the GTO, entry 4, drives on to the goal).
  assert.ok(compiled(4, { join: null, fork: null, onward: { ahead: message, behind: null } }).ok);
  refused(4, { join: null, fork: { ahead: message, behind: null } }, '/fork');
  refused(0, { join: null, fork: null, onward: { ahead: message, behind: null } }, '/onward');
  refused(1, { join: message, fork: { ahead: null, behind: null } }, '/fork');
  refused(
    1,
    { join: null, fork: { ahead: { speaker: null, text: line(TEXT_FIELDS.message + 1) }, behind: null } },
    '/fork/ahead/text',
  );
  // A line is at most the text layer's 40 columns; the speaker's with its colon after.
  refused(1, { join: { speaker: null, text: line(TEXT_FIELDS.message + 1) }, fork: null }, '/join/text');
  refused(1, { join: { speaker: line(TEXT_FIELDS.speaker + 1), text: 'Hello.' }, fork: null }, '/join/speaker');
  assert.ok(compiled(1, { join: { speaker: line(TEXT_FIELDS.speaker), text: 'Hello.' }, fork: null }).ok);
  // The text tiles' characters only.
  refused(1, { join: { speaker: null, text: 'Ciao — ciao' }, fork: null }, '/join/text');
  refused(1, { join: { speaker: 'X', text: 'Hello.', mood: 'happy' }, fork: null }, '/join/mood');
});

test("a speaker left out is its vehicle's manufacturer and model, which fits a line with its colon", () => {
  const vehicleOf = (id) => vehicles.find((v) => v.compiledVehicle.id === id);
  const named = runMessages(
    {
      join: { speaker: null, text: 'Hello.' },
      fork: { ahead: { speaker: 'Tony', text: 'Bye.' }, behind: null },
      onward: null,
    },
    vehicleOf('TURBO_ESPRIT_1984'),
  );
  assert.equal(named.join.speaker.toUpperCase(), 'LOTUS TURBO ESPRIT');
  assert.equal(named.fork.ahead.speaker, 'Tony');
  assert.equal(named.fork.behind, null);
  assert.equal(runMessages(null, vehicleOf('FERRARI_GTO_1984')), null);
  assert.equal(
    runMessages(
      { join: { speaker: null, text: '.' }, fork: null, onward: null },
      vehicleOf('FERRARI_GTO_1984'),
    ).join.speaker.toUpperCase(),
    'FERRARI GTO',
  );
  for (const vehicle of vehicles) {
    const { speaker } = runMessages({ join: { speaker: null, text: '.' }, fork: null, onward: null }, vehicle).join;
    assert.ok(speaker.length <= TEXT_FIELDS.speaker, speaker);
  }
});
