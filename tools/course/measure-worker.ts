import { parentPort, workerData } from 'node:worker_threads';
import { compileRunInputs } from '../authoring/compile-content.js';
import { storeAsRecorded, type StoreRecord } from '../authoring/recorded-store.js';
import { runMeasureJob, type MeasureJob, type MeasureResult } from '../authoring/measure.js';
import { CONTENT_ROOT, directoryStore } from '../node/node-content-store.js';
import { requireCompiled } from '../node/authoring-io.js';

/** A worker's job, and the record of what the content it was planned from read. */
export interface MeasureWork {
  readonly job: MeasureJob;
  readonly read: StoreRecord;
}

/**
 * The measurement tool's worker, reading the content the tool has open: one job on what a run of its own courses reads, compiled through the authoring core, so
 * that a measurement holds only what it measures. A file that is not what the plan read is refused, so the job and the
 * plan measure one content.
 */
const { job, read } = workerData as MeasureWork;
const content = requireCompiled(
  await compileRunInputs(storeAsRecorded(directoryStore(CONTENT_ROOT), read), job.courses),
);
parentPort!.postMessage(runMeasureJob(content, job) satisfies MeasureResult);
