import assert from 'node:assert/strict';
import test from 'node:test';
import { createRecordingPlayer } from '../../src/shell/recording-player.js';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A scene whose decodes wait until `finish(id, ok)` and whose playbacks log what they are told. */
function scene(name, log) {
  const waiting = new Map();
  return {
    decodeRecording(bytes) {
      const id = new TextDecoder().decode(bytes);
      return new Promise((resolve, reject) =>
        waiting.set(id, (ok) => (ok ? resolve({ id, name }) : reject(new Error(`${id} on ${name}`)))),
      );
    },
    createPlayback(buffer) {
      const playback = (what) => () => log.push(`${what} ${buffer.id} on ${buffer.name}`);
      return { play: playback('play'), pause: playback('pause'), stop: playback('stop'), fadeOut: playback('fade') };
    },
    async finish(id, ok) {
      await settle();
      waiting.get(id)(ok);
      await settle();
    },
  };
}

function player() {
  const reads = [],
    failures = [],
    log = [];
  const recordings = createRecordingPlayer(
    async (id) => {
      reads.push(id);
      return new TextEncoder().encode(id);
    },
    (id) => failures.push(id),
  );
  recordings.begin();
  return { recordings, reads, failures, log };
}

test("a decode failing on a scene already replaced leaves the new scene's recording, playing, paused and resumed", async () => {
  const { recordings, reads, failures, log } = player();
  const old = scene('old', log),
    current = scene('new', log);
  recordings.setScene(old);
  const music = recordings.play('music/a', 'music', { loop: { start: 0, end: 1 } });
  recordings.setScene(current);
  await current.finish('music/a', true);
  // The old scene's context closes and its decode fails: not the recording's failure, nothing of the new scene's.
  await old.finish('music/a', false);
  music.pause();
  music.resume();
  recordings.prepare('music/a');
  await settle();
  assert.deepEqual(failures, []);
  assert.deepEqual(reads, ['music/a', 'music/a']);
  assert.deepEqual(log, ['play music/a on new', 'pause music/a on new', 'play music/a on new']);
  music.stop();
  assert.equal(log.at(-1), 'stop music/a on new');
});

test('a recording that cannot be decoded reports once and is not read again, whatever is asked between', async () => {
  const { recordings, reads, failures, log } = player();
  const only = scene('one', log);
  recordings.setScene(only);
  recordings.play('music/a', 'music').stop();
  await only.finish('music/a', false);
  recordings.play('music/b', 'music');
  await only.finish('music/b', true);
  recordings.play('music/a', 'music');
  recordings.setScene(scene('two', log));
  recordings.play('music/a', 'music', { loop: { start: 0, end: 1 } });
  await settle();
  assert.deepEqual(failures, ['music/a']);
  assert.deepEqual(reads, ['music/a', 'music/b']);
  assert.deepEqual(log, ['play music/b on one']);
});

test('a scene that goes takes what it decoded with it: nothing of it is heard on the next', async () => {
  const { recordings, failures, log } = player();
  const old = scene('old', log);
  recordings.setScene(old);
  recordings.prepare('effects/a');
  await old.finish('effects/a', true);
  // One is still decoding as the scene fails.
  recordings.play('effects/b', 'effects');
  await settle();
  recordings.setScene(null);
  await old.finish('effects/b', true);
  assert.deepEqual([failures, log], [[], []]);
  const next = scene('new', log);
  recordings.setScene(next);
  recordings.play('effects/a', 'effects');
  await next.finish('effects/a', true);
  assert.deepEqual(log, ['play effects/a on new']);
});
