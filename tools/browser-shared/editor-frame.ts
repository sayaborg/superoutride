import { formatSavedJson } from '../../src/content/saved-json.js';
import { contentDigest } from '../../src/core/content-digest.js';
import { AUTHORED_DIRECTORY, CONTENT_PATH, type AuthoredIndex } from '../authoring/authored-index.js';
import { readIfPresent, type ContentStore } from '../authoring/content-store.js';
import { createLayeredStore } from '../authoring/layered-store.js';
import { openPublishedStore } from '../authoring/published-store.js';
import type { DeliveredFile } from '../authoring/compile-content.js';
import type {
  CompileRequest,
  CompileResponse,
  CourseQuery,
  DeliveryRequest,
  DeliveryResponse,
  QueryRequest,
  QueryResponse,
  EditorDiagnostic,
} from './compile-protocol.js';
import type { CompileState, EditorContext, EditorModule, FileWrites } from './editor-context.js';
import type { Changes } from './editor-context.js';
import { createHistory, editedBytes, type EditedBytes, type EditedFile } from './history.js';
import { siteRoot } from './game-run.js';
import {
  BrokenWorkingState,
  openWorkingState,
  unsaved,
  type WorkingFile,
  type WorkingState,
  type WriteResult,
} from './working-state.js';
import { readChangeArchive, writeChangeArchiveInTasks, type ArchivedChange } from '../authoring/change-archive.js';
import { element, labelled } from './dom.js';
import { imagePathIn, inOriginalsPlace } from '../authoring/content-places.js';

/**
 * The editing pages' frame: the build's published authored files under its working state, compiled by the
 * authoring core in a worker, with a page's modules that read the store and the compile and edit by replacing
 * documents. The frame draws the shared screens itself: the header (the build, the changes, the compile, undo and
 * redo, saving and opening archives), the conflict prompt, the modules' tabs (none for one module) and the diagnostics
 * and products. Each page is `tools/<page>/<page>.html` inside a build, whose root is two directories up; workers are
 * found from that root, since this frame may lie in a shared chunk elsewhere.
 */
export async function startEditorPage(title: string, pageModules: readonly EditorModule[]): Promise<void> {
  document.title = `${title} — SUPER OUTRIDE`;
  document.body.innerHTML = FRAME_HTML;
  element('page-title').textContent = `SUPER OUTRIDE ${title.toLowerCase()}`;
  const buildRoot = new URL('../../', location.href);
  const authoredRoot = new URL(`${AUTHORED_DIRECTORY}/`, buildRoot);
  const status = element('status');

  // A request the network failed (an internal compile failure, or the build not opening) can be tried again in place.
  const again = element<HTMLButtonElement>('again');
  const openBuild = async () => {
    again.hidden = true;
    status.textContent = 'Opening the build…';
    status.dataset.state = 'running';
    try {
      const { index, store: published } = await openPublishedStore(authoredRoot);
      await start(index, published, { buildRoot, authoredRoot, status, again, pageModules });
    } catch (error) {
      status.textContent = `The ${title.toLowerCase()} could not open this build: ${error instanceof Error ? error.message : error}`;
      status.dataset.state = 'failed';
      again.onclick = () => void openBuild();
      again.hidden = false;
    }
  };
  await openBuild();
}

/** The frame's shared screens; a page's modules fill `#module`. */
const FRAME_HTML = `
<header>
  <h1 id="page-title"></h1>
  <p id="status" role="status" data-state="running">Opening the build…</p>
  <div class="actions">
    <button id="undo" type="button" disabled>Undo</button>
    <button id="redo" type="button" disabled>Redo</button>
    <button id="again" type="button" hidden>Try again</button>
    <button id="save" type="button">Save changes</button>
    <button id="discard" type="button" disabled>Discard</button>
    <label class="file-button">Open archive<input id="open-archive" type="file" accept=".zip,application/zip" /></label>
    <button id="remove-broken" type="button" hidden>Remove the broken working state</button>
  </div>
  <p id="working-note" role="status" hidden></p>
  <p id="reveal-note" role="status" hidden></p>
</header>
<dialog id="conflicts">
  <form method="dialog">
    <p id="conflict-build"></p>
    <ul id="conflict-list"></ul>
    <button value="cancel">Cancel</button>
    <button value="apply">Open with these versions</button>
  </form>
</dialog>
<dialog id="other-build">
  <form method="dialog">
    <p id="other-build-text"></p>
    <button value="bring">Bring them here</button>
    <button value="save">Save as archive</button>
    <button value="discard">Discard</button>
  </form>
</dialog>
<nav id="modules" aria-label="Modules"></nav>
<details id="compile-panel">
  <summary id="compile-summary">Diagnostics</summary>
  <div class="compile-lists">
    <section aria-label="Diagnostics">
      <h2>Diagnostics</h2>
      <ul id="diagnostics"></ul>
    </section>
    <details>
      <summary id="products-summary">Products</summary>
      <table>
        <thead><tr><th>Kind</th><th>ID</th><th>Bytes</th><th>SHA-256</th></tr></thead>
        <tbody id="products"></tbody>
      </table>
    </details>
  </div>
</details>
<main id="module"></main>`;

async function start(
  index: AuthoredIndex,
  published: ContentStore,
  page: {
    readonly buildRoot: URL;
    readonly authoredRoot: URL;
    readonly status: HTMLElement;
    readonly again: HTMLButtonElement;
    readonly pageModules: readonly EditorModule[];
  },
) {
  const { authoredRoot, status, again } = page;
  const { commit } = index;
  const baseOf = (path: string) => index.files.find((file) => file.path === path)?.sha256 ?? null;
  // The working state every page open on this build shares, kept in the browser; this page's own history of its edits.
  // An older page holding the database's version keeps this one waiting, and says so; a newer page raising it closes
  // this one's connection, and this page then edits nothing.
  let closed = false;
  const working = await openWorkingState(commit, {
    blocked: () =>
      (status.textContent =
        'An open page of an older version holds the working state: close it, and this page goes on.'),
    closed: () => {
      closed = true;
      notify();
      alert('A newer page of this build changed how the working state is kept: reload this page to edit again.');
    },
  });
  const empty: WorkingState = Object.freeze({ commit, files: new Map(), revision: 0, saved: {} });
  const note = element('working-note'),
    removeBroken = element<HTMLButtonElement>('remove-broken');
  // A stored state this page cannot read is kept as it is until K removes it; meanwhile the page edits nothing. `broken`
  // holds the records the page found unreadable.
  let broken: BrokenWorkingState['records'] | null = null,
    current = empty;
  const unreadable = ({ state, paths }: BrokenWorkingState['records']) =>
    [...(state ? ["the build's record"] : []), ...paths].join(', ');
  try {
    current = await working.read();
  } catch (error) {
    if (!(error instanceof BrokenWorkingState)) throw error;
    broken = error.records;
  }
  const history = createHistory();
  const revision = (path: string) => current.files.get(path)?.revision ?? 0;
  const changes = (): Changes => new Map([...current.files].map(([path, file]) => [path, file.bytes] as const));
  // Each working state compiles once, numbered by its generation.
  let generation = 0;
  // A hidden page draws nothing and asks nothing (findings, previews) until it is shown.
  let pendingNotify = false;
  const listeners = new Set<() => void>();
  const notify = () => {
    if (document.hidden) {
      pendingNotify = true;
      return;
    }
    pendingNotify = false;
    listeners.forEach((listener) => listener());
  };
  const view = () => createLayeredStore(published, new Map(changes()));
  const store: ContentStore = Object.freeze({
    read: (path: string) => view().read(path),
    list: (directory: string) => view().list(directory),
    write: () => Promise.reject(new Error('Edit through the page')),
  });

  // Compiles run one at a time off the page's thread; an older result never replaces a newer one. Only a visible page
  // compiles: a page hidden meanwhile compiles when it is shown, whenever its last result is not of the current state.
  // The worker starts with the first request. Every request ends: answered, or, when the worker fails (it cannot load,
  // it stops, a message cannot be read), ended with the failure, the worker let go and the compile failed internally;
  // the next request (Try again, a query) starts a new worker, which compiles the latest state.
  let worker: Worker | null = null;
  let state: CompileState = { status: 'running', last: null };
  // Preview measurements live beside the compile, never in the changes: no step, no archive, no change list.
  let preview = new Map<string, Uint8Array<ArrayBuffer> | null>();
  let running = false,
    compiled = -1;
  // Queries about the compiled courses, answered in the order asked.
  const queries = new Map<number, (answer: QueryResponse) => void>();
  let queryId = 0;
  // Deliveries asked for by runs, answered by id.
  const deliveries = new Map<number, (files: readonly DeliveredFile[] | null) => void>();
  const ask = (request: CompileRequest | QueryRequest | DeliveryRequest) =>
    (worker ?? startWorker()).postMessage(request);
  const startWorker = () => {
    const started = new Worker(new URL('tools/browser-shared/compile-worker.js', page.buildRoot), { type: 'module' });
    worker = started;
    started.addEventListener('message', ({ data }: MessageEvent<CompileResponse | QueryResponse | DeliveryResponse>) =>
      answered(data),
    );
    const fail = (message: string) => {
      if (worker !== started) return;
      started.terminate();
      worker = null;
      const failure = `The compile worker failed: ${message}`;
      for (const [id, answer] of queries)
        answer({ type: 'answer', id, generation: null, milliseconds: 0, kind: 'failed', message: failure });
      queries.clear();
      for (const answer of deliveries.values()) answer(null);
      deliveries.clear();
      running = false;
      compiled = -1;
      state = {
        status: 'failed',
        diagnostics: [{ kind: 'internal', code: 'internal_error', document: '', path: '', message: failure }],
        last: state.last,
        unmeasured: null,
      };
      notify();
    };
    started.addEventListener('error', (event) => fail(event.message || 'it could not run'));
    started.addEventListener('messageerror', () => fail('a message could not be read'));
    return started;
  };
  const compile = () => {
    if (document.hidden || running || compiled === generation) return;
    running = true;
    state = { status: 'running', last: state.last };
    notify();
    ask({
      type: 'compile',
      generation,
      root: authoredRoot.href,
      changes: [...changes()],
      preview: [...preview].map(([path, bytes]) => [path, bytes && bytes.slice()] as const),
    });
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    compile();
    if (pendingNotify) notify();
  });
  const answered = (data: CompileResponse | QueryResponse | DeliveryResponse) => {
    if (data.type === 'answer') {
      queries.get(data.id)?.(data);
      queries.delete(data.id);
      return;
    }
    if (data.type === 'delivery') {
      deliveries.get(data.id)?.(data.files);
      deliveries.delete(data.id);
      return;
    }
    running = false;
    if (data.generation !== generation) return compile();
    compiled = data.generation;
    // Preview measurements no longer current are discarded.
    preview = new Map([...preview].filter(([path]) => data.preview.includes(path)));
    state = data.ok
      ? {
          status: 'ok',
          last: { step: data.generation, seconds: data.seconds, series: data.series, products: data.products },
          measurements: data.measurements,
        }
      : {
          status: 'failed',
          diagnostics: data.diagnostics,
          last: state.last,
          unmeasured: data.unmeasured
            ? { step: data.generation, seconds: data.seconds, series: data.unmeasured, products: [] }
            : null,
        };
    notify();
  };
  const moved = () => {
    generation++;
    compile();
    notify();
  };

  // The one order of this page's steps: every edit, undo, redo, revert, archive opening and save runs after the ones
  // asked for before it, so a save holds every edit committed before it was asked for.
  let queue = Promise.resolve();
  const inOrder = (work: () => void | Promise<void>) => {
    // A failed step is reported and the steps after it still run.
    queue = queue.then(work).catch((error: unknown) => console.error('Editing step failed', error));
  };
  // The page's copy of the state with `files` written at `revision`.
  const apply = (files: readonly EditedFile[], at: number) => {
    const next = new Map(current.files);
    for (const file of files)
      if (file.after === 'build') next.delete(file.path);
      else next.set(file.path, { bytes: file.after, base: file.base, revision: at, content: file.afterContent });
    current = Object.freeze({ ...current, files: next, revision: at });
  };
  const readAll = async () => {
    current = await working.read();
  };
  // Another page wrote files (only those are read again) or replaced the state (its history and this page's are void).
  working.subscribe((message) =>
    inOrder(async () => {
      // A page that found the state broken reads it again: another page may have removed what was broken. A record
      // another page's write leaves unreadable makes this page's state broken, said in the header as on opening.
      try {
        if (broken) {
          await readAll();
          broken = null;
          history.clear();
        } else if (message.type === 'reset') {
          history.clear();
          await readAll();
        } else {
          const found = await working.readPaths(message.paths);
          const files = new Map(current.files);
          for (const [path, file] of found.files)
            if (file) files.set(path, file);
            else files.delete(path);
          current = Object.freeze({ ...current, files, revision: found.revision, saved: found.saved });
        }
      } catch (error) {
        if (!(error instanceof BrokenWorkingState)) throw error;
        // The whole state read once more names every record that does not read.
        broken = await readAll().then(
          () => null,
          (whole: unknown) => {
            if (!(whole instanceof BrokenWorkingState)) throw whole;
            return whole.records;
          },
        );
      }
      moved();
    }),
  );
  const refusedWhileBroken = () => {
    if (closed) alert('A newer page of this build changed how the working state is kept: reload this page to edit.');
    else if (broken) alert('The working state stored for this build cannot be read: remove it first (in the header).');
    return closed || broken !== null;
  };
  // Write files to the working state as one write made from the state this page holds (its revision): refused when
  // another page wrote anything since, as said by `refused`. Refused, or failing in the browser (no space left, say),
  // nothing is written, K is told and the page shows the state as it is; the page goes on. The caller records the step,
  // then `moved`.
  const write = async (files: readonly EditedFile[], refused: (paths: string) => string): Promise<number | null> => {
    let result: WriteResult;
    try {
      result = await working.write(
        files.map((file) => ({ path: file.path, bytes: file.after, content: file.afterContent, base: file.base })),
        current.revision,
      );
    } catch (error) {
      alert(
        `The browser could not keep this change, so nothing was written: ${error instanceof Error ? error.message : error}`,
      );
      return null;
    }
    if (!result.ok) {
      alert(refused(result.paths.join(', ') || 'The working state'));
      await readAll();
      moved();
      return null;
    }
    apply(files, result.revision);
    return result.revision;
  };
  // A path that is not under content/ (CONTENT_PATH) or lies in the originals' place is refused before anything is
  // written, and said.
  const unwritable = (paths: readonly string[]) => {
    const outside = paths.find((path) => !CONTENT_PATH.pattern.test(path));
    if (outside) {
      alert(`Not a path under content/: ${outside}`);
      return true;
    }
    const original = paths.find(inOriginalsPlace);
    if (original) {
      alert(`content/${original} is an original, which no page writes.`);
      return true;
    }
    return false;
  };
  // Write one edit of files, each with the revision its edit was made from (`readAt`), and record it as one step: refused
  // when a file has been written since, by this page (a screen not yet drawn again) or another. A file equal to the
  // build's own is no change. Its turn in the page's order is the caller's.
  const writeEdit = async (files: readonly (readonly [string, EditedBytes, number])[], label: string) => {
    const since = files.find(([path, , at]) => revision(path) !== at);
    if (since) {
      const [path] = since;
      alert(
        history.mine(path) === revision(path)
          ? `${path} changed in this page since this screen read it; edit again`
          : `${path} changed in another page; edit again`,
      );
      moved();
      return null;
    }
    const edited: EditedFile[] = [];
    for (const [path, bytes] of files) {
      const base = baseOf(path);
      const content = bytes === 'build' ? null : bytes ? await contentDigest(bytes) : DELETED;
      const same = content === null || (bytes ? content === base : !base);
      const before = current.files.get(path);
      edited.push({
        path,
        base,
        before: editedBytes(before),
        beforeContent: before?.content ?? BUILD,
        after: same ? 'build' : bytes,
        afterContent: same ? BUILD : content,
      });
    }
    const found = new Map(files.map(([path, , at]) => [path, at]));
    const at = await write(edited, (paths) => `${paths} changed in another page; edit again`);
    if (at === null) return null;
    history.push(label, edited, (path) => found.get(path)!, at);
    moved();
    return at;
  };
  // One edit of one or more files, each with the revision its edit was made from (`readAt`), in its turn: it settles
  // with the revision written, or null when nothing was, and rejects when writing fails.
  const edit = (files: readonly (readonly [string, EditedBytes, number])[], label: string) =>
    new Promise<number | null>((resolve, reject) => {
      if (unwritable(files.map(([path]) => path))) return resolve(null);
      inOrder(async () => {
        try {
          resolve(refusedWhileBroken() ? null : await writeEdit(files, label));
        } catch (error) {
          reject(error);
          throw error;
        }
      });
    });
  // One edit made, in its turn, from the files of `from` as this page holds them then: refused when another page has
  // written one since the revision it was read at; built on this page's own writes otherwise, unless `exact` (the edit
  // carries a result worked out from that reading), when any write since refuses it.
  const change = (
    from: readonly (readonly [string, number])[],
    make: (files: ReadonlyMap<string, Uint8Array<ArrayBuffer> | null>) => Promise<FileWrites>,
    label: string | (() => string),
    exact = false,
  ) =>
    new Promise<number | null>((resolve, reject) =>
      inOrder(async () => {
        if (refusedWhileBroken()) return resolve(null);
        const stale = from.find(([path, at]) =>
          exact ? revision(path) !== at : !history.follows(path, at, revision(path)),
        );
        if (stale) {
          alert(`${stale[0]} changed ${exact ? 'since it was read' : 'in another page'}; edit again`);
          moved();
          return resolve(null);
        }
        // Whether a file is there is the store's listing (the build's index under the changes): an absent or deleted
        // one is null, and one listed that fails to read rejects the edit, `make` never called.
        let writes: FileWrites;
        try {
          const files = new Map<string, Uint8Array<ArrayBuffer> | null>();
          for (const [path] of from) files.set(path, await readIfPresent(view(), path));
          writes = await make(files);
        } catch (error) {
          return reject(error);
        }
        if (!writes.length || unwritable(writes.map(([path]) => path))) return resolve(null);
        // Each file at the revision it stands at now: the one `make` was given, or for another, the one found.
        resolve(
          await writeEdit(
            writes.map(([path, bytes]) => [path, bytes, revision(path)] as const),
            typeof label === 'string' ? label : label(),
          ),
        );
      }),
    );
  const modules: EditorModule[] = [];
  let selection: { readonly document: string; readonly pointer: string } | null = null;
  // Every path the store holds, for the changed files it was listed from.
  let listed: { readonly files: unknown; readonly paths: readonly string[] } | null = null;
  const context: EditorContext = Object.freeze({
    store,
    published,
    commit,
    compile: () => state,
    changes,
    paths() {
      // Made once for each state of the changed files, so readers keep one list (and its places, `content-places`).
      if (listed?.files !== current.files) {
        const paths = new Set(index.files.map((file) => file.path));
        for (const [path, file] of current.files)
          if (file.bytes) paths.add(path);
          else paths.delete(path);
        listed = { files: current.files, paths: Object.freeze([...paths].sort()) };
      }
      return listed.paths;
    },
    root: authoredRoot.href,
    revision,
    follows: (path: string, from: number, to: number) => history.follows(path, from, to),
    async readFile(path: string) {
      // The revision and the bytes of one moment: the view is taken as the revision is.
      const at = revision(path);
      return { bytes: await view().read(path), revision: at };
    },
    change,
    replace: (path: string, value: unknown, readAt: number, label = `Edit ${path}`) =>
      edit([[path, new TextEncoder().encode(formatSavedJson(value)), readAt]], label).catch(() => null),
    setFile: (
      path: string,
      bytes: Uint8Array<ArrayBuffer> | null,
      readAt: number,
      label = `${bytes ? 'Set' : 'Delete'} ${path}`,
    ) => void edit([[path, bytes, readAt]], label).catch(() => {}),
    setFiles: (files: readonly (readonly [string, EditedBytes, number])[], label: string) => edit(files, label),
    preview: () => preview,
    query: (query: CourseQuery) =>
      new Promise<QueryResponse>((resolve) => {
        const id = ++queryId;
        queries.set(id, resolve);
        ask({ type: 'query', id, query });
      }),
    delivery: (step: number) =>
      new Promise<readonly DeliveredFile[] | null>((resolve) => {
        const id = ++queryId;
        deliveries.set(id, resolve);
        ask({ type: 'delivery', id, generation: step });
      }),
    addPreview(files: readonly (readonly [string, Uint8Array<ArrayBuffer> | null])[]) {
      preview = new Map([...preview, ...files]);
      compiled = -1;
      moved();
    },
    revert: (path: string, readAt: number) => void edit([[path, 'build', readAt]], `Revert ${path}`).catch(() => {}),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    selection: () => selection,
    select(document: string, pointer: string) {
      if (selection?.document === document && selection.pointer === pointer) return;
      selection = { document, pointer };
      notify();
    },
    reveal(documentPath: string, pointer: string) {
      const target = modules.find((module) => module.reveal);
      if (target) {
        select(target);
        target.reveal!(documentPath, pointer);
        return;
      }
      // A page without the Documents module asks an open workbench of this build, else opens one at that place; either
      // way it says where the document opened.
      const id = crypto.randomUUID();
      editors.postMessage({ type: 'reveal', id, document: documentPath, pointer } satisfies EditorMessage);
      const where = `content/${documentPath}${pointer ? ` at ${pointer}` : ''}`;
      setTimeout(() => {
        revealNote.hidden = false;
        if (revealed.delete(id)) {
          revealNote.textContent = `Opened ${where} in the open workbench tab.`;
          return;
        }
        const workbench = new URL('tools/workbench/workbench.html', page.buildRoot);
        workbench.search = new URLSearchParams({ document: documentPath, pointer }).toString();
        if (open(workbench)) revealNote.textContent = `Opened ${where} in a new workbench tab.`;
        else {
          revealNote.hidden = true;
          alert('The browser blocked the workbench tab: allow pop-ups for this page.');
        }
      }, REVEAL_ANSWER_MS);
    },
  });
  // The build's editing pages ask one another to show a document: a page with the Documents module shows it and says
  // so.
  const editors = new BroadcastChannel(`superoutride-editors:${commit}`);
  const revealed = new Set<string>();
  const revealNote = element('reveal-note');
  editors.addEventListener('message', ({ data }: MessageEvent<EditorMessage>) => {
    if (data.type === 'revealed') revealed.add(data.id);
    else if (data.type === 'reveal' && modules.some((module) => module.reveal)) {
      context.reveal(data.document, data.pointer);
      editors.postMessage({ type: 'revealed', id: data.id } satisfies EditorMessage);
    }
  });

  // Undo and redo move through this page's own edits: one whose file another page has written since (the file is not
  // where this page last left it, or its epoch moved on) is refused.
  const undoRefused = (path: string) => `${path} changed in another page since; this undo was not made`;
  const redoRefused = (path: string) => `${path} changed in another page since; this redo was not made`;
  const writtenSince = (step: NonNullable<typeof history.toUndo>) =>
    (history.closed(step) ?? step.files.find((file) => revision(file.path) !== history.mine(file.path)))?.path;
  const undo = () =>
    inOrder(async () => {
      const step = history.toUndo;
      if (!step || refusedWhileBroken()) return;
      const since = writtenSince(step);
      if (since) return alert(undoRefused(since));
      const back = step.files.map((file) => ({
        ...file,
        before: file.after,
        beforeContent: file.afterContent,
        after: file.before,
        afterContent: file.beforeContent,
      }));
      const at = await write(back, undoRefused);
      if (at === null) return;
      history.undone(at);
      moved();
    });
  const redo = () =>
    inOrder(async () => {
      const step = history.toRedo;
      if (!step || refusedWhileBroken()) return;
      const since = writtenSince(step);
      if (since) return alert(redoRefused(since));
      const at = await write(step.files, redoRefused);
      if (at === null) return;
      history.redone(at);
      moved();
    });
  element('undo').addEventListener('click', undo);
  element('redo').addEventListener('click', redo);
  document.addEventListener('keydown', (event) => {
    const typing = (event.target as HTMLElement).closest('input, textarea, select, [contenteditable]');
    if (typing || !(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) undo();
    else if ((key === 'z' && event.shiftKey) || key === 'y') redo();
    else return;
    event.preventDefault();
  });

  // Saving writes one archive of the whole working state, whichever page saves it.
  const guarded = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      alert(`The browser could not keep the working state: ${error instanceof Error ? error.message : error}`);
    }
  };
  element('save').addEventListener('click', () =>
    inOrder(() =>
      guarded(async () => {
        // The saved mark is the archive's content: what is written after it was made stays unsaved, and an archive
        // not written (the save cancelled) marks nothing.
        const files = current.files;
        const archived = contentOf(files);
        if (!(await saveArchive(commit, files))) return;
        await working.markSaved(archived);
        current = Object.freeze({ ...current, saved: archived });
        notify();
      }),
    ),
  );
  element<HTMLInputElement>('open-archive').addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) inOrder(() => openArchive(file));
  });
  async function openArchive(file: File) {
    if (refusedWhileBroken()) return;
    const result = readChangeArchive(new Uint8Array(await file.arrayBuffer()));
    if (!result.ok) {
      alert(`The archive cannot be opened: ${result.diagnostics[0]!.message}`);
      return;
    }
    await bring(result.value.commit, result.value.changes, 'Replace the unsaved changes with the archive?', true);
  }
  // Changes made on another build, from an archive or another build's working state, replace this one's: a file
  // already equal to this build's is dropped first, then a file this build changed too is the author's choice. Only an
  // archive's changes are saved; changes brought from a working state are in no archive yet.
  async function bring(from: string, brought: readonly ArchivedChange[], question: string, saved: boolean) {
    // The state K is asked about is the one replaced: a page's write meanwhile refuses the replacement.
    const seen = current;
    if (seen.files.size && unsaved(seen) && !confirm(question)) return false;
    const pending: (ArchivedChange & { readonly content: string })[] = [];
    for (const change of brought) {
      const base = baseOf(change.path);
      const content = change.bytes ? await contentDigest(change.bytes) : DELETED;
      if (change.bytes ? content !== base : base !== null) pending.push({ ...change, content });
    }
    // No page writes the originals' place, whatever brings the change.
    const original = pending.find((change) => inOriginalsPlace(change.path));
    if (original) {
      alert(`These changes change content/${original.path}, an original, which no page writes; they are not brought.`);
      return false;
    }
    const chosen = await resolveConflicts(index, from, pending);
    if (!chosen) return false;
    return replaceState(
      seen,
      chosen.map((change) => ({ path: change.path, bytes: change.bytes, content: change.content })),
      saved,
    );
  }
  // Replace the whole state, as this page held it when K chose (`seen`), with `files`: one write, refused when any page
  // wrote since; every page's history is then void. `saved` marks the new content saved.
  async function replaceState(
    seen: WorkingState,
    files: readonly {
      readonly path: string;
      readonly bytes: Uint8Array<ArrayBuffer> | null;
      readonly content: string;
    }[],
    saved: boolean,
  ) {
    let result: WriteResult;
    try {
      result = await working.replace(
        files.map((file) => ({ ...file, base: baseOf(file.path) })),
        seen.revision,
        saved,
      );
    } catch (error) {
      alert(
        `The browser could not keep this change, so nothing was written: ${error instanceof Error ? error.message : error}`,
      );
      return false;
    }
    if (!result.ok)
      alert(`${result.paths.join(', ') || 'The working state'} changed since you chose; nothing was replaced`);
    else history.clear();
    await readAll();
    moved();
    return result.ok;
  }
  element('discard').addEventListener('click', () =>
    inOrder(async () => {
      const seen = current;
      if (refusedWhileBroken() || !seen.files.size) return;
      if (!confirm('Discard every change of this build, in every page?')) return;
      await replaceState(seen, [], true);
    }),
  );
  removeBroken.addEventListener('click', () =>
    inOrder(() =>
      guarded(async () => {
        if (!broken || !confirm('Remove the working state stored for this build, which cannot be read?')) return;
        await working.removeBroken(broken);
        history.clear();
        // Only what this page saw is removed: what it finds unreadable now (written meanwhile) stays broken and is said.
        try {
          await readAll();
          broken = null;
        } catch (error) {
          if (!(error instanceof BrokenWorkingState)) throw error;
          broken = error.records;
          alert(
            `More of the stored working state cannot be read (${unreadable(broken)}); it is kept until you remove it too.`,
          );
        }
        moved();
      }),
    ),
  );

  // Another build's working state is never dropped silently: it is brought here, saved as an archive or discarded.
  // Only the build the site publishes now does this, so a tab of an older build never takes a newer build's state.
  if (await isPublishedBuild(commit))
    for (const listed of await working.others()) {
      const name = `build ${listed.commit.slice(0, 7)}`;
      if (listed.broken) {
        if (confirm(`This browser holds a working state of ${name} that cannot be read. Remove it?`)) {
          let removed = false;
          await guarded(async () => void (removed = await working.removeOther(listed.commit, listed.mark)));
          if (!removed)
            alert(`The working state of ${name} changed while you chose; it is kept and offered again next time.`);
        }
        continue;
      }
      const answer = await askOtherBuild(listed.commit, listed.count);
      if (answer === 'keep') continue;
      // What K answered about is read again: a change since the question leaves the state for the next opening.
      const { state: other, mark } = await working.readOther(listed.commit);
      if (mark !== listed.mark) {
        alert(`The changes of ${name} changed while you chose; they are kept and offered again next time.`);
        continue;
      }
      if (answer === 'save') {
        await saveArchive(other.commit, other.files);
        continue;
      }
      if (answer === 'bring') {
        const there = [...other.files].map(([path, file]) => ({ path, base: file.base, bytes: file.bytes }));
        if (!(await bring(other.commit, there, 'Replace this build’s unsaved changes?', false))) continue;
      }
      let removed = false;
      await guarded(async () => void (removed = await working.removeOther(other.commit, mark)));
      if (!removed) alert(`The changes of ${name} changed meanwhile and were kept.`);
    }

  // The header: the build, the changes, the compile, this page's history and where the state is kept.
  note.hidden = !working.inPage && !broken;
  const header = () => {
    const count = current.files.size;
    const compileText =
      state.status === 'running'
        ? 'compiling…'
        : state.status === 'ok'
          ? `compiled in ${state.last.seconds.toFixed(1)} s · ${state.measurements === 'saved' ? 'saved measurements' : 'preview measurements (not saved)'}`
          : state.unmeasured
            ? 'measurements are stale (Measure to preview)'
            : `failed (${state.diagnostics.length})${state.last ? ' · products are stale' : ''}`;
    const marked = count && unsaved(current) ? ' (unsaved)' : '';
    status.textContent = `build ${commit.slice(0, 7)} · ${count} change${count === 1 ? '' : 's'}${marked} · ${compileText}`;
    status.dataset.state =
      state.status === 'failed' && state.unmeasured
        ? 'stale'
        : state.status === 'ok' && state.measurements === 'preview'
          ? 'preview'
          : state.status;
    note.textContent = closed
      ? 'A newer page of this build changed how the working state is kept: reload this page to edit again.'
      : broken
        ? `The working state stored for this build cannot be read: ${unreadable(broken)}.`
        : working.inPage === 'newer'
          ? 'A page of a newer build changed how this browser keeps working states, so this older page cannot keep its changes: they live in this page alone, so save them before closing it, or open the current build.'
          : working.inPage
            ? 'This browser cannot keep the changes (no IndexedDB): they live in this page alone, so save them before closing it.'
            : '';
    note.hidden = !note.textContent;
    removeBroken.hidden = !broken;
    // A compile that failed internally (a read of the build, for one) compiles again on request.
    again.hidden = !(
      state.status === 'failed' && state.diagnostics.some((diagnostic) => diagnostic.kind === 'internal')
    );
    again.onclick = () => {
      compiled = -1;
      compile();
    };
    const { undo: undoLabel, redo: redoLabel } = history.labels;
    labelled(element<HTMLButtonElement>('undo'), !history.canUndo, undoLabel ? `Undo: ${undoLabel}` : 'Undo');
    labelled(element<HTMLButtonElement>('redo'), !history.canRedo, redoLabel ? `Redo: ${redoLabel}` : 'Redo');
    labelled(element<HTMLButtonElement>('discard'), !count, 'Discard every change of this build');
  };
  listeners.add(header);
  listeners.add(() => showDiagnostics(context));
  listeners.add(() => showProducts(context));

  // Modules: one tab each, and no tabs for a page of one module.
  const tabs = element('modules'),
    screen = element('module');
  tabs.hidden = page.pageModules.length < 2;
  const screens = new Map<EditorModule, HTMLElement>();
  const select = (module: EditorModule) => {
    for (const [other, section] of screens) section.hidden = other !== module;
    for (const button of tabs.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(button.dataset.module === module.id));
  };
  for (const module of page.pageModules) {
    modules.push(module);
    const section = document.createElement('section');
    section.className = 'module';
    section.hidden = true;
    screen.append(section);
    screens.set(module, section);
    module.mount(section, context);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = module.title;
    button.dataset.module = module.id;
    button.addEventListener('click', () => select(module));
    tabs.append(button);
  }
  if (modules[0]) select(modules[0]);
  // A page opened to show a document (`?document=<path>&pointer=<pointer>`) shows it.
  const asked = new URLSearchParams(location.search);
  const shown = asked.get('document');
  if (shown !== null && modules.some((module) => module.reveal)) context.reveal(shown, asked.get('pointer') ?? '');
  moved();
}

/** Milliseconds an editing page waits for an open workbench to show a document before it opens one. */
const REVEAL_ANSWER_MS = 400;

/** What the build's editing pages say to one another: show a document at a pointer, and that it was shown. */
type EditorMessage =
  | { readonly type: 'reveal'; readonly id: string; readonly document: string; readonly pointer: string }
  | { readonly type: 'revealed'; readonly id: string };

/** What a deleted file holds, and what a file returned to the build's own holds, in an edit. */
const DELETED = 'deleted',
  BUILD = 'build';

/** Each file's content, as a saved mark records it. */
const contentOf = (files: ReadonlyMap<string, WorkingFile>) =>
  Object.freeze(Object.fromEntries([...files].map(([path, file]) => [path, file.content])));

/**
 * Whether `commit` is the build the site publishes now (its `version.txt`). A local build, with none, is; a published
 * page whose `version.txt` cannot be read is not.
 */
async function isPublishedBuild(commit: string): Promise<boolean> {
  const local = siteRoot().href === new URL('../../../', location.href).href;
  try {
    const response = await fetch(new URL(`version.txt?t=${Date.now()}`, siteRoot()), { cache: 'no-store' });
    if (!response.ok) return local && response.status === 404;
    const version = (await response.text()).trim();
    return /^[0-9a-f]{40}$/.test(version) ? version === commit : local;
  } catch {
    return false;
  }
}

/** The browser's file picker for saving, where it has one. */
type SavePicker = (options: {
  suggestedName: string;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<{ createWritable(): Promise<{ write(data: BufferSource): Promise<void>; close(): Promise<void> }> }>;

/**
 * Save the archive of a working state's files, made on the build `commit`, a part in each task. It settles true only
 * once the archive is written: through the browser's file picker where it has one (cancelling it writes nothing), else
 * as a download that K confirms was kept.
 */
async function saveArchive(commit: string, files: ReadonlyMap<string, WorkingFile>): Promise<boolean> {
  const name = `superoutride-changes-${commit.slice(0, 7)}.zip`;
  const picker = (window as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  // The picker is asked first, while the press that asked to save still allows it; one that cannot open downloads.
  let target: Awaited<ReturnType<SavePicker>> | null = null;
  if (picker)
    try {
      target = await picker({
        suggestedName: name,
        types: [{ description: 'Change archive', accept: { 'application/zip': ['.zip'] } }],
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return false;
    }
  const archive = await writeChangeArchiveInTasks({
    commit,
    changes: [...files].map(([path, file]) => ({ path, base: file.base, bytes: file.bytes })),
  });
  if (target) {
    const writable = await target.createWritable();
    await writable.write(archive);
    await writable.close();
    return true;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([archive], { type: 'application/zip' }));
  link.download = name;
  link.click();
  // The download reads the address after this task; it is let go once that has long begun.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return confirm(`Was ${name} saved? Only a saved archive marks the changes saved.`);
}

/** What to do with the changes another build left in this browser; `keep` leaves them (the prompt was dismissed). */
async function askOtherBuild(other: string, count: number): Promise<'bring' | 'save' | 'discard' | 'keep'> {
  const dialog = element<HTMLDialogElement>('other-build');
  element('other-build-text').textContent =
    `This browser holds ${count} change${count === 1 ? '' : 's'} made on build ${other.slice(0, 7)}.`;
  dialog.returnValue = '';
  dialog.showModal();
  const answer = await new Promise<string>((resolve) =>
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true }),
  );
  return answer === 'bring' || answer === 'save' || answer === 'discard' ? answer : 'keep';
}

/**
 * The changes of an archive made on another build: a file changed in both the archive and this build (its digest here
 * is not the one the archive started from) is the author's choice, never merged. Null when the author cancels.
 */
async function resolveConflicts<Change extends ArchivedChange>(
  index: AuthoredIndex,
  archiveCommit: string,
  changes: readonly Change[],
): Promise<Change[] | null> {
  const here = (path: string) => index.files.find((file) => file.path === path)?.sha256 ?? null;
  const conflicts = changes.filter((change) => here(change.path) !== change.base);
  if (!conflicts.length) return [...changes];
  const dialog = element<HTMLDialogElement>('conflicts');
  const list = element('conflict-list');
  element('conflict-build').textContent =
    `The archive was made on build ${archiveCommit.slice(0, 7)}, and this build (${index.commit.slice(0, 7)}) ` +
    'changed these files too. Choose each file’s version:';
  list.replaceChildren(
    ...conflicts.map((change, i) => {
      const row = document.createElement('li');
      const path = document.createElement('code');
      path.textContent = change.path;
      row.append(path);
      for (const [value, text] of [
        ['archive', 'the archive’s'],
        ['build', 'this build’s'],
      ] as const) {
        const label = document.createElement('label');
        const radio = document.createElement('input');
        Object.assign(radio, { type: 'radio', name: `c${i}`, value, checked: value === 'archive' });
        label.append(' ', radio, ` ${text}`);
        row.append(label);
      }
      return row;
    }),
  );
  dialog.returnValue = '';
  dialog.showModal();
  const answer = await new Promise<string>((resolve) =>
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true }),
  );
  if (answer !== 'apply') return null;
  const keepBuild = new Set(
    conflicts
      .filter((_, i) => (list.querySelector(`input[name=c${i}]:checked`) as HTMLInputElement).value === 'build')
      .map((change) => change.path),
  );
  return changes.filter((change) => !keepBuild.has(change.path));
}

/** The diagnostics of a failed compile; each opens its document at its pointer. */
function showDiagnostics(context: EditorContext) {
  const list = element('diagnostics');
  const state = context.compile();
  if (state.status === 'running') return;
  list.replaceChildren();
  // The one place diagnostics show for every module: its summary counts them, and a newly failed compile opens it.
  const panel = element<HTMLDetailsElement>('compile-panel');
  const count = state.status === 'failed' ? state.diagnostics.length : 0;
  element('compile-summary').textContent = `Diagnostics: ${count}`;
  if (count && !panel.hasAttribute('data-failed')) panel.open = true;
  panel.toggleAttribute('data-failed', count > 0);
  if (state.status !== 'failed') return;
  for (const diagnostic of state.diagnostics as readonly EditorDiagnostic[]) {
    // A course image diagnostic names the image's file by its name.
    const documentPath =
      'document' in diagnostic ? diagnostic.document : `content/${imagePathIn(context.paths(), diagnostic.image)}`;
    const where = ('path' in diagnostic ? diagnostic.path : '') ?? '';
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${documentPath || '(no document)'} ${where || '/'} · ${diagnostic.code}: ${diagnostic.message}`;
    button.addEventListener('click', () => context.reveal(documentPath.replace(/^content\//, ''), where));
    item.append(button);
    list.append(item);
  }
}

/** The products of the last successful compile with their digests (the compile worker's rows). */
let shownProducts: unknown = null;
function showProducts(context: EditorContext) {
  const last = context.compile().last;
  if (last === shownProducts) return;
  shownProducts = last;
  const table = element('products');
  const rows = (last?.products ?? []).map((product) => {
    const row = document.createElement('tr');
    for (const text of [product.kind, product.id, String(product.bytes), product.sha256]) {
      const cell = document.createElement('td');
      cell.textContent = text;
      row.append(cell);
    }
    return row;
  });
  table.replaceChildren(...rows);
  element('products-summary').textContent = `Products (${rows.length})`;
}
