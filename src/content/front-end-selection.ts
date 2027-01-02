import {
  admit,
  AdmissionError,
  readDocument,
  readArray,
  readRecord,
  readString,
  requireAdmission,
  type AdmissionResult,
} from '../core/admission.js';
import { COURSE_DOCUMENT_LIMITS, COURSE_TEXT_LIMITS } from '../course/course-limits.js';
import type { MusicTrack } from '../audio/music-document.js';
import type { TilePicture } from '../image/tile-picture.js';
import type { ContentDelivery } from './content-delivery.js';
import { requireLoaded } from './content-load-error.js';
import { courseTextString } from './course-texts.js';
import { admitSingleDocument, type DocumentSource } from './document-catalog.js';
import type { MusicCatalog } from './recording-catalog.js';
import { seriesImage, type ScreenPictureCatalog } from './screen-picture-catalog.js';
import { originLine, readOriginal, type CompiledSeries, type Original, type SeriesCatalog } from './series-catalog.js';

/** The single front end selection document's identifier: its file name and manifest ID. */
export const FRONT_END_SELECTION_ID = 'selection';
/** The directory under `content/` that holds it. */
export const FRONT_END_DIRECTORY = 'front-end';
const FRONT_END_SELECTION_FORMAT = Object.freeze({
  format: 'superoutride.front-end-selection',
  version: 6,
} as const);

/** What a series without a document yet shows of it: its title track, title, description and picture. */
export interface SeriesTeaser {
  readonly id: string;
  readonly music: string;
  readonly title: string;
  readonly description: string;
  readonly original: Original;
  readonly image: string;
}

/** The saved document: SELECT SERIES' series in its order, each by the ID of its document or, before it has one, a teaser. */
export interface FrontEndSelectionDocument {
  readonly series: readonly (string | SeriesTeaser)[];
}

/** A series SELECT SERIES shows: its picture, its document (null for a teaser), title track, name and origin. */
export interface SelectableSeries {
  readonly id: string;
  /**
   * The screen picture its document or teaser names: 40×30 tiles and opaque; null for a series without a world of its own, whose card shows the main world (FREE PLAY).
   */
  readonly picture: TilePicture | null;
  readonly series: CompiledSeries | null;
  /** Its title track; null for a silent series. */
  readonly titleTrack: MusicTrack | null;
  readonly name: string;
  /** Where its courses come from (`originLine`). */
  readonly origin: string;
}

/** The admitted selection. */
export interface FrontEndSelection {
  /** SELECT SERIES' series in the document's order, then with `dev` the DEV series in theirs. */
  seriesRow(dev: boolean): readonly SelectableSeries[];
}

const id = { maxLength: COURSE_DOCUMENT_LIMITS.idCodeUnits };
const readTeaserOriginal = (value: unknown, at: string): Original => {
  const original = readOriginal(value, at);
  if (original === null) throw new AdmissionError('invalid_value', at, 'A series without a document is of an original');
  return original;
};
const readTeaser = (entry: Readonly<Record<string, unknown>>, at: string): SeriesTeaser =>
  Object.freeze({
    id: readString(entry.id, `${at}/id`, id),
    music: readString(entry.music, `${at}/music`, id),
    title: courseTextString(entry.title, `${at}/title`, COURSE_TEXT_LIMITS.nameCodeUnits),
    description: courseTextString(entry.description, `${at}/description`, COURSE_TEXT_LIMITS.descriptionCodeUnits),
    original: readTeaserOriginal(entry.original, `${at}/original`),
    image: readString(entry.image, `${at}/image`, id),
  });

/** Admit the `superoutride.front-end-selection` document: series IDs, each once, and teasers whole. */
export function readFrontEndSelection(value: unknown, document = ''): AdmissionResult<FrontEndSelectionDocument> {
  return admit(document, () => {
    const data = readDocument(
      value,
      ['format', 'version', 'series'],
      FRONT_END_SELECTION_FORMAT.format,
      FRONT_END_SELECTION_FORMAT.version,
    );
    const seen = new Set<string>();
    const series = readArray(data.series, '/series', (item, at) => {
      const entry =
        typeof item === 'string'
          ? readString(item, at, id)
          : readTeaser(readRecord(item, at, ['id', 'music', 'title', 'description', 'original', 'image']), at);
      const named = typeof entry === 'string' ? entry : entry.id;
      requireAdmission(!seen.has(named), 'duplicate_id', at, `Series ${named} is listed twice`);
      seen.add(named);
      return entry;
    });
    return Object.freeze({ series: Object.freeze(series) });
  });
}

/**
 * Admit the selection against the content: an ID names a series with a document, not a DEV one, and every such series
 * is listed; a teaser is of a series without one, on a delivered track, with a 40×30-tile opaque screen picture.
 */
function compileFrontEndSelection(
  source: DocumentSource,
  series: SeriesCatalog,
  pictures: ScreenPictureCatalog,
  music: MusicCatalog,
): AdmissionResult<FrontEndSelection> {
  const read = readFrontEndSelection(source.value, source.path);
  if (!read.ok) return read;
  const document = read.value;
  return admit(source.path, () => {
    const documented = (compiled: CompiledSeries): SelectableSeries =>
      Object.freeze({
        id: compiled.id,
        picture: compiled.image,
        series: compiled,
        titleTrack: compiled.music.title,
        name: compiled.title,
        origin: originLine(compiled),
      });
    const listed = document.series.map((entry, i): SelectableSeries => {
      const at = `/series/${i}`;
      const named = typeof entry === 'string' ? entry : entry.id;
      const compiled = series.series.find((s) => s.id === named);
      if (typeof entry === 'string') {
        requireAdmission(compiled !== undefined, 'unresolved_reference', at, `Series ${named} has no document`);
        requireAdmission(!compiled.dev, 'invalid_value', at, `DEV series ${named} is not listed`);
        return documented(compiled);
      }
      requireAdmission(compiled === undefined, 'invalid_value', at, `Series ${named} has a document: list its ID`);
      const titleTrack = music.find((track) => track.id === entry.music);
      requireAdmission(titleTrack !== undefined, 'unresolved_reference', `${at}/music`, `Unknown track ${entry.music}`);
      return Object.freeze({
        id: entry.id,
        picture: seriesImage(entry.image, pictures, `${at}/image`),
        series: null,
        titleTrack,
        name: entry.title,
        origin: originLine({ original: entry.original, courses: null }),
      });
    });
    for (const compiled of series.series)
      requireAdmission(
        compiled.dev || listed.some((shown) => shown.series === compiled),
        'unresolved_reference',
        '/series',
        `Series ${compiled.id} is not listed`,
      );
    const shown = Object.freeze(listed),
      // With `dev`, the DEV series follow, in document order.
      withDev = Object.freeze([...listed, ...series.series.filter((s) => s.dev).map(documented)]);
    return Object.freeze({ seriesRow: (dev: boolean) => (dev ? withDev : shown) });
  });
}

/** The single document among `sources`, admitted against the content as the build admits it. */
export function compileFrontEndSelectionSources(
  sources: readonly DocumentSource[],
  series: SeriesCatalog,
  pictures: ScreenPictureCatalog,
  music: MusicCatalog,
): AdmissionResult<FrontEndSelection> {
  const single = admitSingleDocument(sources, FRONT_END_SELECTION_ID, 'front end selection document');
  if (!single.ok) return single;
  return compileFrontEndSelection(single.value, series, pictures, music);
}

/** Transport verifies the saved bytes before admission; each composition loads the selection once. */
export async function loadFrontEndSelection(
  content: ContentDelivery,
  series: SeriesCatalog,
  pictures: ScreenPictureCatalog,
  music: MusicCatalog,
): Promise<FrontEndSelection> {
  const sources = await content.documents('front-end');
  return requireLoaded(compileFrontEndSelectionSources(sources, series, pictures, music));
}
