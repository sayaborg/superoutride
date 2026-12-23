import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';

/** How long, in real time, the game has to start in headless Chrome. */
const STARTUP_MILLISECONDS = 60000;

/** What one opened page shows: the module it runs, and the performance HUD's text. */
interface StartedPage {
  readonly script: string;
  readonly status: string;
}

/**
 * Start the game the site at `root` serves, on `course`, and return its performance HUD's text. The page that drew the
 * frames is the one asked which build it runs and which course: another copy of it, cached elsewhere, tells nothing.
 */
export async function startedGame(root: URL, sha: string, course: string): Promise<string> {
  const page = new URL(root);
  // A URL that names a course starts its run directly. DEV adds the performance HUD, which only rendered frames fill.
  for (const [name, value] of Object.entries({ course, dev: '1', verify: sha })) page.searchParams.set(name, value);
  const userDataDirectory = await mkdtemp(path.join(tmpdir(), 'superoutride-startup-'));
  try {
    const started = await startedPage(page, userDataDirectory);
    assert.ok(started, 'Published game did not reach its first rendered run frame');
    assert.equal(
      started.script,
      new URL(`build/${sha}/shell/main-course.js`, root).href,
      'The page runs another build',
    );
    assert.ok(started.status.startsWith(`${course} · `), `Expected a run on ${course}: ${started.status}`);
    return started.status;
  } finally {
    await rm(userDataDirectory, { recursive: true, force: true });
  }
}

/**
 * Open `page` in headless Chrome and return what it shows once a rendered frame fills the course performance HUD, polled
 * over the DevTools protocol (on Chrome's pipe) in real time, or null if none has after `STARTUP_MILLISECONDS`. Real
 * time, not a virtual-time budget: Chrome advances virtual time to the next timer whenever the page waits on real I/O,
 * so a budget's reach would depend on the machine. The deadline ends every wait: a call Chrome does not answer, and
 * Chrome's exit, which is forced once the deadline has passed. Every process of Chrome has ended when this returns.
 */
async function startedPage(page: URL, userDataDirectory: string): Promise<StartedPage | null> {
  const chrome = spawn(
    process.env.CHROME_BIN ?? 'google-chrome',
    [
      '--headless',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      `--user-data-dir=${userDataDirectory}`,
      '--window-size=1280,800',
      '--remote-debugging-pipe',
    ],
    // Its own process group, which its helper processes join, and an error output they all hold: that closes only once
    // the last of them has ended.
    { detached: true, stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] },
  );
  const toChrome = chrome.stdio[3] as Writable,
    fromChrome = chrome.stdio[4] as Readable;
  chrome.stderr!.resume();
  // Calls awaiting their answers; all of them fail once Chrome cannot answer.
  const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  let lost: Error | null = null;
  const fail = (error: Error) => {
    lost ??= error;
    for (const call of pending.values()) call.reject(lost);
    pending.clear();
  };
  toChrome.on('error', fail);
  fromChrome.on('error', fail);
  let ended = false;
  const end = new Promise<void>((resolve) => {
    chrome.once('error', (error) => (fail(error), resolve()));
    chrome.once('close', () => (fail(new Error('Chrome exited')), resolve()));
  });
  end.then(() => (ended = true));
  // The one deadline: when it passes, every call still waiting fails and every wait below ends.
  let expired = false;
  let expire!: () => void;
  const deadline = new Promise<void>((resolve) => (expire = resolve));
  const timer = setTimeout(() => {
    expired = true;
    fail(new Error(`No rendered frame within ${STARTUP_MILLISECONDS} ms`));
    expire();
  }, STARTUP_MILLISECONDS);
  // Messages are JSON, each ended by a NUL byte.
  let buffered = '',
    next = 0;
  fromChrome.setEncoding('utf8');
  fromChrome.on('data', (chunk: string) => {
    const messages = (buffered + chunk).split('\0');
    buffered = messages.pop()!;
    for (const text of messages) {
      const message = JSON.parse(text) as { id?: number; result?: unknown; error?: { message: string } };
      const call = message.id === undefined ? undefined : pending.get(message.id);
      if (!call) continue;
      pending.delete(message.id!);
      if (message.error) call.reject(new Error(message.error.message));
      else call.resolve(message.result);
    }
  });
  const send = <T>(method: string, params: object = {}, sessionId?: string) =>
    new Promise<T>((resolve, reject) => {
      if (lost) return reject(lost);
      const id = ++next;
      pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      toChrome.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
    });
  try {
    const { targetId } = await send<{ targetId: string }>('Target.createTarget', { url: page.href });
    const { sessionId } = await send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true });
    const expression = `({
      script: document.querySelector('script[type="module"]')?.src ?? '',
      status: document.querySelector('output[aria-label="Course performance"]')?.textContent.trim() ?? '',
    })`;
    while (!expired) {
      const { result } = await send<{ result: { value: StartedPage } }>(
        'Runtime.evaluate',
        { expression, returnByValue: true },
        sessionId,
      );
      if (result.value.status) return result.value;
      // Read again after the HUD's reporting period, about half a second.
      await Promise.race([new Promise((resolve) => setTimeout(resolve, 500)), deadline]);
    }
    return null;
  } catch (error) {
    if (expired) return null;
    throw error;
  } finally {
    chrome.kill();
    await Promise.race([end, deadline]);
    if (!ended) killGroup(chrome.pid!);
    await end;
    clearTimeout(timer);
  }
}

/** End every process of the group `id`, if any still runs. */
function killGroup(id: number) {
  try {
    process.kill(-id, 'SIGKILL');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}
