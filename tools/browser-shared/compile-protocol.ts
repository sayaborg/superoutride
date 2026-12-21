import type { ContentLoadDiagnostic } from '../../src/content/content-load-error.js';
import type { Session } from '../../src/race/run-plan.js';
import type { CourseFrame, CourseReport } from '../authoring/course-views.js';

/** One compile of the published build's authored files under `changes`, numbered by its generation. */
export interface CompileRequest {
  readonly type: 'compile';
  readonly generation: number;
  /** The build's `authored/` directory. */
  readonly root: string;
  readonly changes: readonly (readonly [string, Uint8Array<ArrayBuffer> | null])[];
  /**
   * Preview measurements: saved-product files the workbench measured, or null for one it removes, used only while
   * current and never saved.
   */
  readonly preview: readonly (readonly [string, Uint8Array<ArrayBuffer> | null])[];
}

/** Which measured products a compile used: the saved ones, the preview's, or none because they are stale. */
export type MeasurementSource = 'saved' | 'preview' | 'stale';

/** An unexpected failure, shown with the admission diagnostics. */
export interface InternalDiagnostic {
  readonly kind: 'internal';
  readonly code: 'internal_error';
  readonly document: '';
  readonly path: '';
  readonly message: string;
}

export type EditorDiagnostic = ContentLoadDiagnostic | InternalDiagnostic;

/** A delivered file as the page lists it: its kind, id, size in bytes and SHA-256. */
export interface ProductRow {
  readonly kind: string;
  readonly id: string;
  readonly bytes: number;
  readonly sha256: string;
}

/** A run the selection offers, as the build planned it: a class on a course in a session, in any of `vehicles`. */
export interface OfferedRun {
  readonly seriesId: string;
  readonly classId: string;
  readonly courseId: string;
  readonly session: Session;
  readonly vehicles: readonly string[];
}

/**
 * A compile's outcome. It carries the runs its classes offer (`OfferedRun`) and a row for each delivered file; the
 * delivery itself stays in the worker, which serves a game the files it asks for (`DeliveryRequest`), so the whole
 * delivery never moves.
 */
export type CompileResponse = { readonly type: 'compiled' } & (
  | {
      readonly generation: number;
      readonly seconds: number;
      readonly ok: true;
      readonly runs: readonly OfferedRun[];
      readonly products: readonly ProductRow[];
      readonly measurements: Exclude<MeasurementSource, 'stale'>;
      /** The preview files still current; the others are discarded. */
      readonly preview: readonly string[];
    }
  | {
      readonly generation: number;
      readonly seconds: number;
      readonly ok: false;
      readonly diagnostics: readonly EditorDiagnostic[];
      /** When only measured products are stale: the runs of the content compiled without them. */
      readonly unmeasured: readonly OfferedRun[] | null;
      readonly preview: readonly string[];
    }
);

/**
 * A game's hold on a delivery. `hold` takes the delivery of the compile of `generation` for the game while it is still
 * the worker's latest (else the game holds nothing); the worker keeps it, laid out once for every game that holds it,
 * until `release`. `serve` answers the game's file requests on `port` (`WorkbenchFileRequest`) from what it holds.
 */
export type DeliveryRequest =
  | { readonly type: 'hold'; readonly game: number; readonly generation: number }
  | { readonly type: 'serve'; readonly game: number; readonly port: MessagePort }
  | { readonly type: 'release'; readonly game: number };

/**
 * A view of a compiled course: a Section's numeric report, or the game's frame at a position.
 */
export type CourseQuery =
  | { readonly kind: 'report'; readonly course: string; readonly section: string; readonly step: number }
  | {
      readonly kind: 'render';
      readonly course: string;
      readonly section: string;
      readonly s: number;
      readonly l: number;
      /** A catalog vehicle, or the first. */
      readonly vehicle: string | null;
    };

/** A query, answered from the latest compile that succeeded. */
export interface QueryRequest {
  readonly type: 'query';
  readonly id: number;
  readonly query: CourseQuery;
}

/**
 * A query's answer, with the generation of the compile it came from, so an older answer never replaces a newer one's,
 * and the milliseconds the worker took. A query before any compile succeeded, or outside its domain, has a message.
 */
export type QueryResponse = {
  readonly type: 'answer';
  readonly id: number;
  readonly generation: number | null;
  readonly milliseconds: number;
} & (
  | { readonly kind: 'report'; readonly report: CourseReport }
  | { readonly kind: 'render'; readonly frame: Omit<CourseFrame, 'stats'> }
  | { readonly kind: 'failed'; readonly message: string }
);
