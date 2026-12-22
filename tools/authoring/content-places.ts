import { admit, AdmissionError } from '../../src/core/admission.js';
import { ContentLoadError, requireLoaded } from '../../src/content/content-load-error.js';
import { COURSE_TEXTS_PATH } from '../../src/content/course-texts.js';
import { splitContentPath, type ContentStore } from './content-store.js';

/**
 * The originals' place under `content/`: the original courses and pictures, which the road data tool raises from the
 * ROMs alone ([Original road data](../../docs/original-road-data.md#raising-the-originals-again)) and no person edits.
 * Every other course and picture is made by hand and lies in `courses/` and `images/`.
 */
export const ORIGINALS_PLACE = 'originals';
/**
 * The measured products' place under `content/`: the racing lines, the reference times and the engine loudness, which
 * `npm run measure` alone writes.
 */
export const MEASURED_PLACE = 'measured';

/**
 * Who writes a file under `content/`: an author (by hand, or by a command that makes it from an author's sources), the
 * road data tool from the ROMs, or the measurement.
 */
export type ContentWriter = 'author' | 'road data' | 'measurement';

/** The one writer of `path` under `content/`, by its place: no command writes another's. */
export const contentWriter = (path: string): ContentWriter =>
  path.startsWith(`${ORIGINALS_PLACE}/`)
    ? 'road data'
    : path.startsWith(`${MEASURED_PLACE}/`)
      ? 'measurement'
      : 'author';
/** Whether `path` under `content/` lies in the originals' place: whether what it holds is an original. */
export const inOriginalsPlace = (path: string) => contentWriter(path) === 'road data';

/** The files at the root of `content/`, and the directories there: everything saved lies in one of them. */
const ROOT_FILES: readonly string[] = [COURSE_TEXTS_PATH];
const ROOT_DIRECTORIES: ReadonlySet<string> = new Set([
  // What an author writes: one kind of thing a directory.
  ...['audio', 'course-sounds', 'courses', 'driving', 'effects', 'front-end', 'hud-design-sources'],
  ...['hud-picture-sources', 'images', 'impacts', 'materials', 'music', 'puffs', 'screen-picture-sources'],
  ...['screen-pictures', 'series', 'sky-sources', 'sprite-sources', 'sprites', 'surface-sounds', 'text-tiles'],
  ...['vehicles', 'course-underlays'],
  // What a command writes: the raised originals, and what is measured.
  ...[ORIGINALS_PLACE, MEASURED_PLACE],
]);

/** Refuse, each by its path, every file no directory of `content/` is for: nothing would read it. */
export async function requireKnownPlaces(store: ContentStore) {
  const strays = (await store.paths('')).filter((path) => {
    const slash = path.indexOf('/');
    return slash < 0 ? !ROOT_FILES.includes(path) : !ROOT_DIRECTORIES.has(path.slice(0, slash));
  });
  if (strays.length)
    throw new ContentLoadError(
      strays.map((path) => ({
        kind: 'input' as const,
        code: 'invalid_value',
        document: `content/${path}`,
        path: '',
        message: 'Nothing reads this place under content/',
      })),
    );
}

const COURSE_DIRECTORIES = ['courses', `${ORIGINALS_PLACE}/courses`] as const;
const IMAGE_DIRECTORIES = ['images', `${ORIGINALS_PLACE}/images`] as const;
const COURSE_EXTENSION = '.course.json';
const IMAGE_EXTENSION = '.json';

/** Where each course and image lies under `content/`: one path an id or name, the hand-made place's first. */
export interface ContentPlaces {
  /** Each course document's path by its course id. */
  readonly courses: ReadonlyMap<string, string>;
  /** Each saved image's path by its name. */
  readonly images: ReadonlyMap<string, string>;
}

/**
 * The places of the store's courses and images. A course id or image name in both places is refused, so that a name
 * finds one file.
 */
export async function readContentPlaces(store: ContentStore): Promise<ContentPlaces> {
  const placed = async (directories: readonly string[], extension: string) => {
    const paths = new Map<string, string>();
    for (const directory of directories)
      for (const file of await store.list(directory)) {
        if (!file.endsWith(extension)) continue;
        const name = file.slice(0, -extension.length),
          path = `${directory}/${file}`,
          other = paths.get(name);
        if (other !== undefined)
          requireLoaded(
            admit(`content/${path}`, () => {
              throw new AdmissionError('duplicate_id', '', `${name} lies in both content/${other} and content/${path}`);
            }),
          );
        paths.set(name, path);
      }
    return paths;
  };
  return Object.freeze({
    courses: await placed(COURSE_DIRECTORIES, COURSE_EXTENSION),
    images: await placed(IMAGE_DIRECTORIES, IMAGE_EXTENSION),
  });
}

/** The name of the file at `path` under `content/` among `directories` with `extension`, else null. */
function nameOfPath(path: string, directories: readonly string[], extension: string): string | null {
  const { directory, name } = splitContentPath(path);
  return directories.includes(directory) && name.endsWith(extension) ? name.slice(0, -extension.length) : null;
}

/** The course id of a course document's path under `content/`, in either place, else null. */
export const courseIdOfPath = (path: string) => nameOfPath(path, COURSE_DIRECTORIES, COURSE_EXTENSION);

/** The image name of a saved image's path under `content/`, in either place, else null. */
export const imageNameOfPath = (path: string) => nameOfPath(path, IMAGE_DIRECTORIES, IMAGE_EXTENSION);

/** The path of the image `name` under `content/`: its place's, or the hand-made place's where it lies in neither. */
export const imagePath = (places: ContentPlaces, name: string) =>
  places.images.get(name) ?? `images/${name}${IMAGE_EXTENSION}`;

/**
 * The file the image `name` is, as a stage finds it: the original where there is one, else the hand-made place's. The
 * stage then depends on the images it names and no other; that no name lies in both is `readContentPlaces`'s to refuse.
 */
export async function findImage(from: ContentStore, name: string): Promise<string> {
  const original = `${ORIGINALS_PLACE}/images/${name}${IMAGE_EXTENSION}`;
  return (await from.holds(original)) ? original : `images/${name}${IMAGE_EXTENSION}`;
}

/** Where an original's explosion script lies under `content/` ([POLE POSITION II road data](../../docs/pole-position-ii-road-data.md#its-explosion)). */
export const explosionPath = (name: string) => `${ORIGINALS_PLACE}/explosions/${name}.json`;

/** The path of the course `id` under `content/`: its place's, or the hand-made place's where it lies in neither. */
export const coursePath = (places: ContentPlaces, id: string) =>
  places.courses.get(id) ?? `courses/${id}${COURSE_EXTENSION}`;

/**
 * The places among a store's sorted `paths` (so the hand-made place's path comes first where a name lies in both): a
 * table made once for each list, which readers holding one list share.
 */
const listedPlaces = new WeakMap<readonly string[], ContentPlaces>();
function placesIn(paths: readonly string[]): ContentPlaces {
  let places = listedPlaces.get(paths);
  if (!places) {
    const courses = new Map<string, string>(),
      images = new Map<string, string>();
    for (const path of paths) {
      const id = courseIdOfPath(path),
        name = imageNameOfPath(path);
      if (id !== null && !courses.has(id)) courses.set(id, path);
      if (name !== null && !images.has(name)) images.set(name, path);
    }
    places = { courses, images };
    listedPlaces.set(paths, places);
  }
  return places;
}

/** The path of the course `id` among the store's `paths`: its place's, or the hand-made place's where it lies in neither. */
export const coursePathIn = (paths: readonly string[], id: string) => coursePath(placesIn(paths), id);

/** The path of the image `name` among the store's `paths`: its place's, or the hand-made place's where it lies in neither. */
export const imagePathIn = (paths: readonly string[], name: string) => imagePath(placesIn(paths), name);
