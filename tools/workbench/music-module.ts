import { formatSavedJson } from '../../src/content/saved-json.js';
import { compileAudioDocument } from '../../src/audio/audio-document.js';
import { compileMusicDocument } from '../../src/audio/music-document.js';
import { readIfPresent } from '../authoring/content-store.js';
import { createRecordingPlayback, type RecordingPlayback } from '../../src/audio/recording-playback.js';
import { contentDigest } from '../../src/core/content-digest.js';
import type { EditorContext, EditorModule } from '../browser-shared/editor-context.js';
import { make } from '../browser-shared/dom.js';
import { confirmField, drawField, finiteNumber, pointerDrag } from '../browser-shared/pending-edit.js';

/** Seconds before `loop.end` that listening to the seam starts. */
const SEAM_LEAD_SECONDS = 3;
/** The recording groups, each an authored directory of `.m4a` files. */
const GROUPS = ['music', 'effects', 'impacts'] as const;

/** A loop point being dragged on the waveform, shown before it is saved. */
interface LoopDrag {
  readonly point: 'start' | 'end';
  readonly seconds: number;
  /** The document the drag began from. */
  readonly from: MusicReading;
}

/** A music document as the module read it: its path, value and the revision an edit made from it carries. */
interface MusicReading {
  readonly path: string;
  readonly value: MusicDocument;
  readonly revision: number;
}

interface MusicDocument {
  readonly format: string;
  readonly version: number;
  readonly title: string;
  readonly selectionOrder: number;
  readonly loop: { readonly start: number; readonly end: number };
}

/**
 * The music module: a track's recording played by the product's recording playback, its loop points set by number or
 * on the waveform and heard across the seam, its title and selection order, and recordings added or replaced. Every
 * change is a document replacement or a file's bytes: one edit. Decoding is the browser's (`decodeAudioData`).
 */
export const musicModule: EditorModule = {
  id: 'music',
  title: 'Music',
  mount(element: HTMLElement, context: EditorContext) {
    const track = make('select');
    const title = make('input', '', { size: '32' });
    const order = make('input', '', { type: 'number', step: '1' });
    const start = make('input', '', { type: 'number', step: 'any' });
    const end = make('input', '', { type: 'number', step: 'any' });
    const wave = make('canvas', '', { width: '1000', height: '120', class: 'waveform' });
    const fromStart = make('button', 'Play from the start', { type: 'button' });
    const seam = make('button', `Play the seam (from ${SEAM_LEAD_SECONDS} s before the end)`, { type: 'button' });
    const stop = make('button', 'Stop', { type: 'button' });
    const note = make('p', '', { role: 'status' });
    const group = make('select');
    for (const name of GROUPS) group.append(make('option', name, { value: name }));
    const name = make('input', '', { placeholder: 'name', list: 'recording-names' });
    const names = make('datalist', '', { id: 'recording-names' });
    const file = make('input', '', { type: 'file', accept: '.m4a,audio/mp4' });
    const field = (text: string, control: HTMLElement) => {
      const label = make('label', `${text} `);
      label.append(control);
      return label;
    };
    element.append(
      make('h2', 'Music'),
      field('Track', track),
      make('p'),
      field('Title', title),
      ' ',
      field('Selection order', order),
      make('p'),
      field('Loop start (s)', start),
      ' ',
      field('Loop end (s)', end),
      make('p', 'On the waveform, a click or drag moves the nearer loop point.', { class: 'hint' }),
      wave,
      make('p'),
      fromStart,
      ' ',
      seam,
      ' ',
      stop,
      note,
      make('h2', 'Add or replace a recording'),
      field('Group', group),
      ' ',
      field('Name', name),
      names,
      ' ',
      file,
    );

    let audio: AudioContext | null = null;
    let playback: RecordingPlayback | null = null;
    // The selected track's document as it stands, and its decoded recording.
    let path: string | null = null,
      value: MusicDocument | null = null,
      // The loop the document admits with, as the product reads it; null while it does not admit (being mended).
      admittedLoop: { readonly start: number; readonly end: number } | null = null,
      // The revision the document was read at.
      revision = 0,
      buffer: AudioBuffer | null = null,
      decoded: string | null = null;
    // A loop point being dragged, shown before it is saved.
    let dragging: LoopDrag | null = null;

    // Each play or halt is a new listening intent, numbered as compiles are by their generation: a play whose
    // preparation finishes under a later intent starts nothing.
    let intent = 0;
    const halt = () => {
      intent++;
      playback?.stop();
      playback = null;
    };
    // The loop shown and played: the admitted one, with a point being dragged where it is.
    const loop = () =>
      admittedLoop && {
        start: dragging?.point === 'start' ? dragging.seconds : admittedLoop.start,
        end: dragging?.point === 'end' ? dragging.seconds : admittedLoop.end,
      };
    const reading = (): MusicReading | null => (path && value ? { path, value, revision } : null);
    // Each field's shown value and the reading it was drawn from, which its edit is made from.
    const drawnFrom = new Map<HTMLElement, MusicReading | null>();
    const drawnFor = (input: HTMLElement) => () => drawnFrom.get(input) ?? null;
    const followsHere = (held: MusicReading, next: MusicReading) =>
      held.path === next.path && context.follows(next.path, held.revision, next.revision);
    /**
     * One edit of the document `from` was read as: `change` made to it as it stands when the edit's turn comes (built on
     * this page's own edits since), refused when another page has changed it.
     */
    const replace = (from: MusicReading, change: (document: MusicDocument) => MusicDocument, label: string) =>
      void context
        .change(
          [[from.path, from.revision]],
          async (files) => {
            const bytes = files.get(from.path);
            const document = bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as MusicDocument) : from.value;
            return [[from.path, new TextEncoder().encode(formatSavedJson(change(document)))]];
          },
          label,
        )
        .catch((error: Error) => alert(`${from.path}: ${error.message}`));

    const draw = () => {
      const graphics = wave.getContext('2d')!;
      graphics.fillStyle = '#0b0f14';
      graphics.fillRect(0, 0, wave.width, wave.height);
      if (!buffer || !value) return;
      const samples = buffer.getChannelData(0),
        middle = wave.height / 2;
      graphics.fillStyle = '#6cb6ff';
      const step = samples.length / wave.width;
      for (let x = 0; x < wave.width; x++) {
        let low = 0,
          high = 0;
        for (let i = Math.floor(x * step); i < Math.floor((x + 1) * step); i++) {
          low = Math.min(low, samples[i]!);
          high = Math.max(high, samples[i]!);
        }
        graphics.fillRect(x, middle - high * middle, 1, Math.max(1, (high - low) * middle));
      }
      const points = loop();
      if (!points) return;
      const { start: from, end: to } = points;
      const xOf = (seconds: number) => (seconds / buffer!.duration) * wave.width;
      graphics.fillStyle = 'rgba(126, 231, 135, 0.15)';
      graphics.fillRect(xOf(from), 0, xOf(to) - xOf(from), wave.height);
      graphics.fillStyle = '#7ee787';
      graphics.fillRect(xOf(from) - 1, 0, 2, wave.height);
      graphics.fillStyle = '#ff7b72';
      graphics.fillRect(xOf(to) - 1, 0, 2, wave.height);
    };

    // The selected track's document and recording, read again after every change of state.
    const show = async () => {
      const tracks = context
        .paths()
        .filter((p) => p.startsWith('music/') && p.endsWith('.json'))
        .map((p) => p.slice('music/'.length, -'.json'.length));
      if (tracks.join() !== [...track.options].map((option) => option.value).join()) {
        const chosen = track.value;
        track.replaceChildren(...tracks.map((id) => make('option', id, { value: id })));
        if (tracks.includes(chosen)) track.value = chosen;
      }
      names.replaceChildren(
        ...context
          .paths()
          .filter((p) => p.startsWith(`${group.value}/`) && p.endsWith('.m4a'))
          .map((p) => make('option', '', { value: p.slice(group.value.length + 1, -'.m4a'.length) })),
      );
      const id = track.value;
      if (!id) return;
      const documentPath = `music/${id}.json`;
      // The document is listed, so a failure to read or parse it is said; it is never taken for an absent one.
      let next: MusicDocument | null = null,
        nextRevision = context.revision(documentPath),
        problem = '';
      try {
        const read = await context.readFile(documentPath);
        nextRevision = read.revision;
        next = JSON.parse(new TextDecoder().decode(read.bytes)) as MusicDocument;
      } catch (error) {
        problem = `${documentPath} could not be read: ${error instanceof Error ? error.message : error}`;
      }
      const admitted = next && compileMusicDocument(next, id, documentPath, '');
      if (admitted && !admitted.ok)
        problem = admitted.diagnostics.map((d) => `${documentPath}${d.path}: ${d.message}`).join('; ');
      if (documentPath !== path) halt();
      path = documentPath;
      value = next;
      admittedLoop = admitted?.ok ? admitted.value.loop : null;
      revision = nextRevision;
      for (const [input, text] of [
        [title, next?.title],
        [order, next?.selectionOrder],
        [start, next?.loop?.start],
        [end, next?.loop?.end],
      ] as const)
        drawField(input, text === undefined ? '' : String(text), reading(), drawnFrom, followsHere);
      // The recording decodes again only when its path or bytes change.
      const recording = `music/${id}.m4a`;
      let bytes: Uint8Array<ArrayBuffer> | null = null,
        unread = '';
      try {
        bytes = await readIfPresent(context.store, recording);
      } catch (error) {
        unread = error instanceof Error ? error.message : String(error);
      }
      const key = bytes && `${id} ${await contentDigest(bytes)}`;
      if (!bytes) {
        buffer = decoded = null;
        note.textContent = unread ? `${recording} could not be read: ${unread}` : `${recording} is missing.`;
      } else if (key !== decoded) {
        decoded = key;
        buffer = null;
        note.textContent = 'Decoding…';
        try {
          audio ??= new AudioContext();
          buffer = await audio.decodeAudioData(bytes.slice().buffer);
          note.textContent = `${buffer.duration.toFixed(3)} s, ${buffer.numberOfChannels} channels.`;
        } catch (error) {
          note.textContent = `This browser cannot decode music/${id}.m4a: ${error instanceof Error ? error.message : error}`;
        }
      }
      // A document that does not admit is shown as it stands, to be mended; it is not played.
      if (problem) note.textContent = `${problem}; mend it to listen.`;
      fromStart.disabled = seam.disabled = !buffer || !admittedLoop;
      draw();
    };
    // One show at a time; one that fails is said and the next still runs.
    let showing = Promise.resolve();
    const refresh = () =>
      (showing = showing
        .then(show)
        .catch((error: unknown) => void (note.textContent = error instanceof Error ? error.message : String(error))));
    context.subscribe(() => void refresh());
    track.addEventListener('change', () => void refresh());
    group.addEventListener('change', () => void refresh());
    void refresh();

    // Fields are saved when confirmed: Enter or leaving the field.
    const numberField = (
      input: HTMLInputElement,
      label: string,
      apply: (document: MusicDocument, number: number) => MusicDocument,
    ) =>
      confirmField(
        input,
        finiteNumber,
        (number, from) => from && replace(from, (document) => apply(document, number), `Edit ${from.path} ${label}`),
        drawnFor(input),
        () => void refresh(),
      );
    confirmField(
      title,
      (text) => text,
      (text, from) => from && replace(from, (document) => ({ ...document, title: text }), `Edit ${from.path} title`),
      drawnFor(title),
      () => void refresh(),
    );
    numberField(order, 'selection order', (document, number) => ({ ...document, selectionOrder: number }));
    numberField(start, 'loop start', (document, number) => ({
      ...document,
      loop: { ...document.loop, start: number },
    }));
    numberField(end, 'loop end', (document, number) => ({ ...document, loop: { ...document.loop, end: number } }));

    // On the waveform, a press moves the nearer loop point, a drag follows it, and the release saves it.
    const secondsAt = (event: PointerEvent) => {
      const box = wave.getBoundingClientRect();
      const seconds = ((event.clientX - box.left) / box.width) * buffer!.duration;
      return Math.round(Math.min(buffer!.duration, Math.max(0, seconds)) * 1000) / 1000;
    };
    pointerDrag<LoopDrag>(wave, {
      start: (event) => {
        const from = reading();
        if (!buffer || !from || !admittedLoop) return null;
        const seconds = secondsAt(event);
        return {
          point: Math.abs(seconds - admittedLoop.start) <= Math.abs(seconds - admittedLoop.end) ? 'start' : 'end',
          seconds,
          from,
        };
      },
      move: (pending, event) => ({ ...pending, seconds: secondsAt(event) }),
      show: (pending) => {
        dragging = pending;
        draw();
      },
      commit: ({ point, seconds, from }) =>
        replace(
          from,
          (document) => ({ ...document, loop: { ...document.loop, [point]: seconds } }),
          `Move ${from.path} loop ${point}`,
        ),
    });

    // Listening uses the product's playback with the authored sound settings' timing.
    const play = async (from: number) => {
      halt();
      const ticket = intent;
      if (!buffer || !loop() || !audio) return;
      const bytes = await context.store.read('audio/default.json');
      const settings = compileAudioDocument(
        JSON.parse(new TextDecoder().decode(bytes)),
        'content/audio/default.json',
        await contentDigest(bytes),
      );
      if (ticket !== intent) return;
      if (!settings.ok) {
        note.textContent = 'The audio document does not admit; fix it to listen.';
        return;
      }
      await audio.resume();
      const points = loop();
      if (ticket !== intent || !buffer || !points) return;
      playback = createRecordingPlayback(audio, audio.destination, buffer, () => settings.value.control, {
        loop: points,
        from,
      });
      playback.play();
    };
    fromStart.addEventListener('click', () => void play(0));
    seam.addEventListener('click', () => void play(Math.max(0, (loop()?.end ?? 0) - SEAM_LEAD_SECONDS)));
    stop.addEventListener('click', halt);

    // A chosen file is the recording's new bytes at `<group>/<name>.m4a`: one edit. Admission checks its name and
    // format with the next compile.
    file.addEventListener('change', async () => {
      const chosen = file.files?.[0];
      file.value = '';
      if (!chosen || !name.value.trim()) {
        note.textContent = 'Name the recording before choosing its file.';
        return;
      }
      const target = `${group.value}/${name.value.trim()}.m4a`;
      // The recording's bytes are the chosen file's, not made from the file they replace.
      const found = context.revision(target);
      context.setFile(target, new Uint8Array(await chosen.arrayBuffer()), found, `Set ${target}`);
      note.textContent = `${target} set from ${chosen.name}.`;
    });
  },
};
