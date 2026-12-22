import { fetchContentBytes, loadContentManifest } from '../../src/content/content-delivery.js';
import { loadCourseIndex } from '../../src/content/course-index.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const [site, sha] = process.argv.slice(2);
if (!site || !sha || !/^[0-9a-f]{40}$/.test(sha))
  throw new Error('Usage: verify-published-site.ts <Pages URL> <commit>');
const root = new URL(site.endsWith('/') ? site : `${site}/`);
assert.ok(['http:', 'https:'].includes(root.protocol), 'Expected an HTTP site');
/** How long, in real time, the game has to start in headless Chrome. */
const STARTUP_MILLISECONDS = 60000;
/** How long all the files an attempt reads of the site have to arrive. */
const READING_MILLISECONDS = 30000;

/**
 * Open `page` in headless Chrome and return the course performance HUD's text once a rendered frame fills it, polled
 * over the DevTools protocol (on Chrome's pipe) in real time, or null if none has after `STARTUP_MILLISECONDS`. Real
 * time, not a virtual-time budget: Chrome advances virtual time to the next timer whenever the page waits on real I/O,
 * so a budget's reach would depend on the machine. The deadline ends every wait: a call Chrome does not answer, and
 * Chrome's exit, which is forced once the deadline has passed. Every process of Chrome has ended when this returns.
 */
async function startedStatus(page: URL, userDataDirectory: string): Promise<string | null> {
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
    const expression = `document.querySelector('output[aria-label="Course performance"]')?.textContent ?? ''`;
    while (!expired) {
      const { result } = await send<{ result: { value: string } }>(
        'Runtime.evaluate',
        { expression, returnByValue: true },
        sessionId,
      );
      if (result.value.trim()) return result.value.trim();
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

let failure: unknown;
for (let attempt = 1; attempt <= 10; attempt++) {
  let userDataDirectory: string | undefined;
  try {
    // The attempt's one deadline ends whatever it still reads, so nothing of it runs on into the next.
    const signal = AbortSignal.timeout(READING_MILLISECONDS);
    const read = (url: URL) => fetchContentBytes(url, { cache: 'no-store', signal });
    // Each page at the root opens this build and no other.
    for (const page of ['index.html', 'course-viewer.html']) {
      const text = new TextDecoder().decode(await read(new URL(`${page}?verify=${sha}`, root)));
      assert.ok(text.includes(`'./build/${sha}/`), `${page} does not open this build yet`);
      assert.ok(!text.includes('./dist/'), `${page} opens dist`);
    }
    const content = await loadContentManifest(new URL(`build/${sha}/delivery/`, root), read);
    const courses = await loadCourseIndex(content);
    userDataDirectory = await mkdtemp(path.join(tmpdir(), 'superoutride-startup-'));
    // A URL that names a course starts its run directly; the first indexed course is the default. DEV adds the
    // performance HUD, which only rendered frames fill.
    const page = new URL(root);
    page.searchParams.set('course', courses[0]!.id);
    page.searchParams.set('dev', '1');
    page.searchParams.set('verify', sha);
    // The performance HUD is filled by rendered frames of the shared scene, not static HTML.
    const status = await startedStatus(page, userDataDirectory);
    assert.ok(status, 'Published game did not reach its first rendered run frame');
    console.log(
      JSON.stringify({
        publishedCommit: sha,
        started: true,
        status,
      }),
    );
    failure = null;
    break;
  } catch (error) {
    failure = error;
    console.error(`Published startup attempt ${attempt}: ${error instanceof Error ? error.message : String(error)}`);
    if (attempt < 10) await new Promise((resolve) => setTimeout(resolve, 5000));
  } finally {
    if (userDataDirectory) await rm(userDataDirectory, { recursive: true, force: true });
  }
}
if (failure) throw failure;
