import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_AUDIO_SETTINGS } from '../../src/audio/audio-settings.js';
import { createRecordingPlayback } from '../../src/audio/recording-playback.js';

/** A playback of a looped recording on a context that keeps its sources, their stops and what reaches the output. */
function playing() {
  const sources = [],
    output = new Set();
  const node = (fields) => {
    const made = {
      connect: (next) => {
        made.next = next;
        if (next === output) output.add(made);
        return next;
      },
      disconnect: () => output.delete(made),
      ...fields,
    };
    return made;
  };
  const param = () => ({
    value: 0,
    setValueAtTime() {},
    setTargetAtTime() {},
    linearRampToValueAtTime() {},
    cancelScheduledValues() {},
  });
  const context = {
    currentTime: 0,
    createGain: () => node({ gain: param() }),
    createBufferSource: () => {
      const source = node({ start() {}, stop: (at) => (source.stopsAt = at) });
      sources.push(source);
      return source;
    },
  };
  const control = () => DEFAULT_AUDIO_SETTINGS.control;
  const playback = createRecordingPlayback(context, output, { duration: 10 }, control, { loop: { start: 0, end: 10 } });
  return { context, playback, sources, heard: (source) => output.has(source.next) };
}

test('each source reaches the output until it ends itself, in whatever order their ends are told', () => {
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    const { context, playback, sources, heard } = playing();
    playback.play();
    context.currentTime = 1;
    playback.pause();
    playback.play();
    playback.fadeOut(2);
    assert.deepEqual(
      sources.map(({ stopsAt }) => stopsAt),
      [1 + DEFAULT_AUDIO_SETTINGS.control.fadeSeconds, 3],
    );
    const left = new Set(sources);
    for (const index of order) {
      sources[index].onended();
      left.delete(sources[index]);
      for (const source of sources) assert.equal(heard(source), left.has(source));
    }
    playback.play();
    assert.equal(sources.length, 2);
  }
});

test('a fading playback stopped goes silent at once, and one paused and then stopped keeps nothing connected', () => {
  const { context, playback, sources } = playing();
  playback.play();
  playback.fadeOut(2);
  context.currentTime = 0.5;
  playback.stop();
  assert.equal(sources[0].stopsAt, 0.5 + DEFAULT_AUDIO_SETTINGS.control.fadeSeconds);
  const other = playing();
  other.playback.play();
  other.playback.pause();
  other.sources[0].onended();
  other.playback.stop();
  assert.equal(other.heard(other.sources[0]), false);
});
