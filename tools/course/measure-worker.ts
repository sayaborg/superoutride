import { parentPort, workerData } from 'node:worker_threads';
import { compileContent } from '../authoring/compile-content.js';
import { runMeasureJob, type MeasureJob, type MeasureResult } from '../authoring/measure.js';
import { createNodeContentStore } from '../node/node-content-store.js';
import { requireCompiled } from '../node/authoring-io.js';

/**
 * The measurement tool's worker: one job on the content compiled through the authoring core, its own courses alone, so
 * that a measurement holds only what it measures.
 */
const job = workerData as MeasureJob;
const content = requireCompiled(
  await compileContent(createNodeContentStore(), { measured: false, courses: job.courses }),
);
parentPort!.postMessage(runMeasureJob(content, job) satisfies MeasureResult);
