import { deliverContent, type CompileOptions } from '../authoring/compile-content.js';
import { MEASUREMENT_STALE } from '../authoring/measured-products.js';
import { workerStore } from './worker-store.js';
import { courseReport, courseSection, createCourseFrameRenderer } from '../authoring/course-views.js';
import type { CompiledContent } from '../authoring/compile-content.js';
import { contentDigest } from '../../src/core/content-digest.js';
import type { DeliveredFile } from '../authoring/compile-content.js';
import { createDeliveryHolds } from './delivery-holds.js';
import type {
  CompileRequest,
  CompileResponse,
  CourseQuery,
  DeliveryRequest,
  OfferedRun,
  ProductRow,
  QueryRequest,
  QueryResponse,
} from './compile-protocol.js';

/**
 * The workbench's compiler, off the page's thread: one authoring-core compile per request. While only the measured
 * products are stale, the content compiled short of them is what editing, frames and a trial use. Each compile reuses the stages of the one before whose reads are unchanged. Queries about
 * a compiled course are answered from the latest content that compiled, with or without measured products.
 */
const scope = globalThis as unknown as {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<CompileRequest | QueryRequest | DeliveryRequest>) => void,
  ): void;
  postMessage(message: CompileResponse | QueryResponse): void;
};

// The delivery of the compile last answered, which a game holds when it opens.
let delivered: { readonly generation: number; readonly files: readonly DeliveredFile[] } | null = null;
const offeredRuns = ({ seriesClasses }: CompiledContent): OfferedRun[] =>
  seriesClasses.flatMap(({ course, settings: { series, classId, sessions, vehicles } }) =>
    sessions.map((session) => ({ seriesId: series.id, classId, courseId: course.id, session, vehicles })),
  );
// Each delivered file's digest, kept with its bytes: a reused stage's files are not hashed again.
const digests = new WeakMap<Uint8Array, Promise<string>>();
const digest = (bytes: Uint8Array<ArrayBuffer>) => {
  if (!digests.has(bytes)) digests.set(bytes, contentDigest(bytes));
  return digests.get(bytes)!;
};
/** A row for each delivered file, a course image shared by courses once. */
const productRows = async (files: readonly DeliveredFile[]): Promise<ProductRow[]> => {
  const unique = new Map(files.map((file) => [`${file.kind} ${file.id}`, file]));
  return Promise.all(
    [...unique.values()].map(async ({ kind, id, bytes }) => ({
      kind,
      id,
      bytes: bytes.byteLength,
      sha256: await digest(bytes),
    })),
  );
};

const deliver = createDeliveryHolds(digest);

// The latest compilation, whose unchanged stages the next compile reuses, and the latest content that compiled.
let previous: CompileOptions['previous'];
let latest: { readonly generation: number; readonly content: CompiledContent } | null = null;
let compiling = 0;
const compile = async (store: Parameters<typeof deliverContent>[0]) => {
  const delivery = await deliverContent(store, { previous });
  previous = delivery;
  if (delivery.content) latest = { generation: compiling, content: delivery.content };
  return delivery;
};

// The last frame renderer, kept while its compile, course, Section and vehicle are asked for again.
let renderer: { readonly key: string; readonly render: ReturnType<typeof createCourseFrameRenderer>['render'] } | null =
  null;
function answer(query: CourseQuery, compiled: NonNullable<typeof latest>) {
  const course = compiled.content.courses.find((candidate) => candidate.id === query.course);
  if (!course) throw new RangeError(`Unknown course ${query.course}`);
  const section = courseSection(course, query.section);
  if (query.kind === 'report') return { kind: 'report' as const, report: courseReport(course, section, query.step) };
  const key = JSON.stringify([compiled.generation, query.course, query.section, query.vehicle]);
  if (renderer?.key !== key)
    renderer = {
      key,
      render: createCourseFrameRenderer(
        compiled.content,
        course,
        section,
        query.vehicle ? { vehicle: query.vehicle } : {},
      ).render,
    };
  const { stats: _stats, ...frame } = renderer.render(query.s, query.l);
  return { kind: 'render' as const, frame };
}

function query({ id, query }: QueryRequest) {
  const started = performance.now();
  const base = { type: 'answer' as const, id, generation: latest?.generation ?? null };
  let response: QueryResponse;
  try {
    if (!latest) throw new RangeError('Nothing has compiled yet');
    response = { ...base, milliseconds: 0, ...answer(query, latest) };
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    response = {
      ...base,
      milliseconds: 0,
      kind: 'failed',
      message: error instanceof Error ? error.message : String(error),
    };
  }
  scope.postMessage({ ...response, milliseconds: performance.now() - started });
}

const onlyStale = (diagnostics: readonly { readonly code: string }[]) =>
  diagnostics.every((diagnostic) => diagnostic.code === MEASUREMENT_STALE);

scope.addEventListener('message', async ({ data }) => {
  if (data.type === 'query') return query(data);
  if (data.type !== 'compile') return deliver(data, delivered);
  compiling = data.generation;
  const started = performance.now();
  const seconds = () => (performance.now() - started) / 1000;
  const base = { type: 'compiled' as const, generation: data.generation, seconds: 0 };
  let response: CompileResponse;
  try {
    const store = await workerStore(data.root, data.changes);
    const saved = await compile(store);
    if (saved.ok) {
      delivered = { generation: data.generation, files: saved.value.files };
      response = {
        ...base,
        seconds: seconds(),
        ok: true,
        runs: offeredRuns(saved.value.content),
        products: await productRows(saved.value.files),
      };
    } else {
      // Only the measured products stale: the content without them is what a trial runs.
      const unmeasured = onlyStale(saved.diagnostics) ? saved.content : undefined;
      if (unmeasured) delivered = { generation: data.generation, files: unmeasured.files };
      response = {
        ...base,
        seconds: seconds(),
        ok: false,
        diagnostics: saved.diagnostics,
        unmeasured: unmeasured ? offeredRuns(unmeasured) : null,
      };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    response = {
      ...base,
      seconds: seconds(),
      ok: false,
      diagnostics: [{ kind: 'internal', code: 'internal_error', document: '', path: '', message }],
      unmeasured: null,
    };
  }
  scope.postMessage(response);
});
