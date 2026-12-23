/** Stand-ins for the Web Audio nodes the voices use, on a clock the test moves (`clock.now`, in seconds). */

/** An AudioParam whose value follows the set, target and linear events scheduled on it. */
export function param(clock, initial = 0) {
  const events = [{ kind: 'set', at: 0, value: initial }];
  const add = (event) => void events.push(event);
  return {
    get value() {
      let value = initial;
      events.forEach((event, i) => {
        if (event.kind !== 'linear' && event.at > clock.now) return;
        const until = Math.min(clock.now, events[i + 1]?.at ?? Infinity);
        if (event.kind === 'set') value = event.value;
        else if (event.kind === 'target')
          value = event.value + (value - event.value) * Math.exp(-(until - event.at) / event.tau);
        else {
          const from = events[i - 1].at;
          value += (event.value - value) * Math.min(1, (clock.now - from) / (event.at - from));
        }
      });
      return value;
    },
    set value(value) {
      add({ kind: 'set', at: clock.now, value });
    },
    setValueAtTime: (value, at) => add({ kind: 'set', at, value }),
    setTargetAtTime: (value, at, tau) => add({ kind: 'target', at, value, tau }),
    linearRampToValueAtTime: (value, at) => add({ kind: 'linear', at, value }),
    cancelScheduledValues: (at) => {
      for (let i = events.length - 1; i > 0; i--) if (events[i].at >= at) events.splice(i, 1);
    },
  };
}

/**
 * An audio context on `clock`, and every worklet node made on it, with the messages posted to it. Its gains read as they
 * are at the clock's time; everything else only connects.
 */
export function audioContext(t, clock) {
  const worklets = [];
  const node = (fields = {}) => ({ connect: (next) => next, disconnect() {}, ...fields });
  globalThis.AudioWorkletNode = class {
    constructor(_context, name) {
      this.name = name;
      worklets.push(this);
    }
    posted = [];
    #parameters = new Map();
    parameters = {
      get: (name) => {
        if (!this.#parameters.has(name)) this.#parameters.set(name, param(clock));
        return this.#parameters.get(name);
      },
    };
    port = { postMessage: (message) => this.posted.push(message), close() {} };
    connect(next) {
      return (this.output = next);
    }
    disconnect() {}
  };
  t.after(() => delete globalThis.AudioWorkletNode);
  const context = {
    get currentTime() {
      return clock.now;
    },
    destination: node(),
    audioWorklet: { addModule: async () => {} },
    createGain: () => node({ gain: param(clock) }),
    createStereoPanner: () => node({ pan: param(clock) }),
    createDynamicsCompressor: () =>
      node(Object.fromEntries(['threshold', 'knee', 'ratio', 'attack', 'release'].map((name) => [name, param(clock)]))),
  };
  return { context, worklets };
}
