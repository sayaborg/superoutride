import { parentPort, workerData } from 'node:worker_threads';
import { compileRunInputs } from '../authoring/compile-content.js';
import { runMeasureJob, type MeasureJob, type MeasureResult } from '../authoring/measure.js';
import { createNodeContentStore } from '../node/node-content-store.js';
import { requireCompiled } from '../node/authoring-io.js';

/**
 * The measurement tool's worker: one job on what a run of its own courses reads, compiled through the authoring core, so
 * that a measurement holds only what it measures.
 */
const job = workerData as MeasureJob;
const content = requireCompiled(await compileRunInputs(createNodeContentStore(), job.courses));
parentPort!.postMessage(runMeasureJob(content, job) satisfies MeasureResult);
