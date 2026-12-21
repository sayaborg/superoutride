import {
  COURSE_UNDERLAYS_DIRECTORY,
  COURSE_UNDERLAYS_FORMAT,
  planToUnderlay,
  readCourseUnderlays,
  scaleUnderlay,
  type CourseUnderlays,
  type UnderlayAlignment,
} from '../authoring/course-underlays.js';
import { readIfPresent, type ContentStore } from '../authoring/content-store.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { contentDigest } from '../../src/core/content-digest.js';
import type { PlanDrag } from './course-plan-view.js';
import { make } from '../browser-shared/dom.js';
import { confirmField, finiteNumber } from '../browser-shared/pending-edit.js';

type Placement = Omit<UnderlayAlignment, 'image' | 'sha256'>;

/** What the underlay controls read and do. */
export interface UnderlayHost {
  store(): ContentStore;
  /** The revision of `path` the page holds now. */
  revision(path: string): number;
  course(): string | null;
  section(): string | null;
  /** The plan point at the centre of the view, where a new underlay starts. */
  centre(): { x: number; z: number };
  show(underlay: { image: CanvasImageSource; alignment: Placement; opacity: number } | null): void;
  /** Replace the course's underlay document, as read at `readAt`: one step; settles with the revision written, or null. */
  save(path: string, value: CourseUnderlays, readAt: number, label: string): Promise<number | null>;
}

/**
 * An image under a Section's plan, to trace a course from: a PNG or JPEG opened in the browser, never saved. It is
 * scaled from two points on it and the distance between them, moved by dragging or by number, turned by number and
 * shown at a chosen opacity. "Save alignment" saves the numbers (the image's file name and SHA-256, scale, position
 * and rotation, by Section) as production-only data, one step; opening the same image again lays it where it was
 * saved, and a different image is named as such.
 */
export function createUnderlayControls(host: UnderlayHost) {
  const panel = make('details', '', { class: 'course-underlay' });
  const file = make('input', '', { type: 'file', accept: 'image/png,image/jpeg' });
  const opacity = make('input', '', { type: 'range', min: '0', max: '1', step: '0.05', value: '0.5' });
  const fields = {
    scale: make('input', '', { type: 'number', step: 'any', min: '0' }),
    x: make('input', '', { type: 'number', step: 'any' }),
    z: make('input', '', { type: 'number', step: 'any' }),
    rotation: make('input', '', { type: 'number', step: 'any' }),
  };
  const move = make('input', '', { type: 'checkbox' });
  const twoPoints = make('button', 'Scale from two points', { type: 'button' });
  const distance = make('input', '', { type: 'number', step: 'any', min: '0', value: '10' });
  const save = make('button', 'Save alignment', { type: 'button' });
  const status = make('p', '', { class: 'hint', role: 'status' });
  const field = (text: string, control: HTMLElement) => {
    const label = make('label', `${text} `);
    label.append(control);
    return label;
  };
  panel.append(
    make('summary', 'Underlay'),
    field('Image', file),
    field('Opacity', opacity),
    make('br'),
    field('Scale (m/px)', fields.scale),
    field('x', fields.x),
    field('z', fields.z),
    field('Rotation (°)', fields.rotation),
    field('Move by dragging', move),
    make('br'),
    twoPoints,
    field('distance (m)', distance),
    ' ',
    save,
    status,
  );

  type Laid = { bitmap: ImageBitmap; name: string; sha256: string };
  let image: Laid | null = null;
  let placement: Placement | null = null;
  // The saved underlays the placement was laid from, which a save edits: the course's document as read then, at its
  // revision; null when it could not be read.
  let from: { course: string; value: CourseUnderlays | null; revision: number } | null = null;
  let picking: { u: number; v: number }[] | null = null;
  const pathOf = (course: string) => `${COURSE_UNDERLAYS_DIRECTORY}/${course}.json`;
  /**
   * The course's saved underlays (null when it has none) and the revision they were read at. A document there that
   * cannot be read, or does not admit, rejects: nothing is laid or saved as if it were absent.
   */
  const saved = async (course: string) => {
    const path = pathOf(course);
    // The revision and the bytes of one moment.
    const revision = host.revision(path);
    const bytes = await readIfPresent(host.store(), path);
    return {
      value: bytes && requireLoaded(readCourseUnderlays(JSON.parse(new TextDecoder().decode(bytes)), path)),
      revision,
    };
  };
  const failure = (error: unknown) => (error instanceof Error ? error.message : String(error));
  const show = () => {
    for (const [key, input] of Object.entries(fields))
      input.value = placement ? String(Number(placement[key as keyof Placement].toFixed(6))) : '';
    host.show(
      image && placement ? { image: image.bitmap, alignment: placement, opacity: Number(opacity.value) } : null,
    );
  };
  /**
   * Lay an image for the open Section: where it was saved, else at the view's centre at 1 m per pixel. Each request is
   * numbered when it is made, before anything is read: only the latest one lays, its image and placement together, and
   * an earlier one's image is let go. The numbers stay as adjusted until the image, the course or the Section changes.
   */
  let placed = '',
    placing = 0;
  const lay = async (next: Promise<Laid | null> | null) => {
    const course = host.course(),
      section = host.section();
    placed = `${course} ${section}`;
    const request = ++placing;
    const latest = () => request === placing;
    let chosen: Laid | null;
    try {
      chosen = next ? await next : image;
    } catch (error) {
      if (latest()) status.textContent = `The image could not be opened (${failure(error)}).`;
      return;
    }
    // An image chosen by a request that is no longer the latest is let go.
    const drop = () => {
      if (chosen && chosen !== image) chosen.bitmap.close();
    };
    if (!latest()) return drop();
    if (!chosen) return;
    const read = course === null ? null : await saved(course).catch((error: unknown) => failure(error));
    if (!latest()) return drop();
    if (chosen !== image) image?.bitmap.close();
    image = chosen;
    from =
      course === null || typeof read === 'string'
        ? null
        : { course, value: read?.value ?? null, revision: read!.revision };
    const entry = typeof read === 'string' ? undefined : read?.value?.sections[section ?? ''];
    if (typeof read === 'string') {
      const { x, z } = host.centre();
      placement = { scale: 1, x, z, rotation: 0 };
      status.textContent = `The saved alignments could not be read (${read}); laid at the view's centre.`;
    } else if (entry) {
      placement = { scale: entry.scale, x: entry.x, z: entry.z, rotation: entry.rotation };
      status.textContent =
        entry.sha256 === image.sha256
          ? `Laid where it was saved (${entry.image}).`
          : `This image differs from the one saved for this Section (${entry.image}, SHA-256 ${entry.sha256.slice(0, 12)}…); laid with its numbers.`;
    } else {
      const { x, z } = host.centre();
      placement = { scale: 1, x, z, rotation: 0 };
      status.textContent = 'No saved alignment for this Section.';
    }
    show();
  };
  /** Lay the open image again when the course or the Section changed (`again`: whatever changed). */
  const place = async (again = false) => {
    if (!again && `${host.course()} ${host.section()}` === placed) return;
    await lay(null);
  };

  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    void lay(
      chosen.arrayBuffer().then(async (buffer) => {
        const bytes = new Uint8Array(buffer);
        return {
          bitmap: await createImageBitmap(new Blob([bytes])),
          name: chosen.name,
          sha256: await contentDigest(bytes),
        };
      }),
    );
  });
  opacity.addEventListener('input', show);
  for (const [key, input] of Object.entries(fields))
    confirmField(input, finiteNumber, (value) => {
      if (!placement || (key === 'scale' && !(value > 0))) return show();
      placement = { ...placement, [key]: value };
      show();
    });
  twoPoints.addEventListener('click', () => {
    if (!placement) return;
    picking = [];
    status.textContent = 'Click the first point on the image, then the second.';
  });
  // A save belongs to the course, Section, image and numbers shown when it was asked for, whatever is chosen meanwhile,
  // and edits the saved underlays as they were read when the image was laid: a write of them since refuses it.
  save.addEventListener('click', async () => {
    const section = host.section(),
      laid = image,
      numbers = placement,
      read = from;
    if (!laid || !numbers || !section) return;
    if (!read || read.course !== host.course()) {
      status.textContent = 'Not saved: the saved alignments could not be read when the image was laid.';
      return;
    }
    const sections = {
      ...(read.value?.sections ?? {}),
      [section]: {
        image: laid.name,
        sha256: laid.sha256,
        scale: numbers.scale,
        x: numbers.x,
        z: numbers.z,
        rotation: numbers.rotation,
      },
    };
    const value = { ...COURSE_UNDERLAYS_FORMAT, sections };
    const written = await host.save(
      pathOf(read.course),
      value,
      read.revision,
      `Save underlay alignment of ${read.course} ${section}`,
    );
    // What this save wrote is what the next one edits.
    if (written !== null && from === read) from = { ...read, value, revision: written };
    status.textContent = written === null ? 'Not saved: nothing was written.' : `Saved for ${section}.`;
  });

  /** A press on the plan the underlay takes: a point for the scale, or a drag that moves the image. */
  const grab = (at: { x: number; z: number }): PlanDrag | null => {
    if (!placement) return null;
    if (picking) {
      picking.push(planToUnderlay(placement, at.x, at.z));
      if (picking.length === 2) {
        try {
          placement = scaleUnderlay(placement, picking[0]!, picking[1]!, finiteNumber(distance.value) ?? 0);
          status.textContent = `Scale ${placement.scale.toFixed(6)} m per pixel.`;
        } catch (error) {
          status.textContent = error instanceof Error ? error.message : String(error);
        }
        picking = null;
        show();
      } else status.textContent = 'Now the second point.';
      return { move() {}, end() {} };
    }
    if (!move.checked) return null;
    const start = placement;
    return {
      move(p) {
        placement = { ...start, x: start.x + p.x - at.x, z: start.z + p.z - at.z };
        show();
      },
      // A drag cancelled (Escape or a lost pointer) puts the underlay back where it was.
      end(commit) {
        if (commit) return;
        placement = start;
        show();
      },
    };
  };
  return { element: panel, grab, place };
}
