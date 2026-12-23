import { setTimeout } from 'node:timers/promises';

/**
 * What `promise` gives, or a failure naming `what` once `seconds` have passed without it. The time only ends a wait for
 * what never comes: it says nothing of how fast it should.
 */
export async function within(promise, what, seconds = 30) {
  const deadline = new AbortController();
  const late = setTimeout(seconds * 1000, null, { signal: deadline.signal }).then(() => {
    throw new Error(`${what}: not within ${seconds} seconds`);
  });
  try {
    return await Promise.race([promise, late]);
  } finally {
    deadline.abort();
  }
}

/** Every promise answered by promises alone, with no timer, file or process between, has been answered. */
export const settled = () => new Promise(setImmediate);
