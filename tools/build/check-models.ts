import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { admit } from '../../src/core/admission.js';
import { requireInput } from '../authoring/authoring-error.js';
import { readVehicleDocuments } from '../authoring/vehicle-folders.js';
import {
  VEHICLE_MODEL_RECIPE_FORMAT,
  readVehicleModelRecipe,
  type ModelSource,
} from '../graphics/vehicle-model-recipe.js';
import { reportError } from '../node/authoring-io.js';
import { openContentToRead } from '../node/node-content-store.js';

/**
 * The models check: every model a vehicle's recipe names can still be had. Its branch is at `origin` and holds the
 * recipe's commit, so that a new clone gets it, and the file there is the recipe's by its SHA-256. The recipes are the
 * one list of the models; this reads them all. It prints a line of JSON a vehicle and fails when one's model is lost.
 */
const USAGE = 'Usage: npm run check:models';
const git = (...args: string[]) => promisify(execFile)('git', args).then(({ stdout }) => stdout);
const held = (...args: string[]) =>
  git(...args).then(
    () => true,
    () => false,
  );

/** The SHA-256 of a file at a commit, read as a stream: a model is tens of megabytes. */
async function keptDigest({ commit, path }: ModelSource) {
  const digest = createHash('sha256'),
    show = spawn('git', ['show', `${commit}:${path}`], { stdio: ['ignore', 'pipe', 'ignore'] });
  const ended = new Promise<number | null>((resolve, reject) => show.on('close', resolve).on('error', reject));
  for await (const chunk of show.stdout) digest.update(chunk as Uint8Array);
  return (await ended) === 0 ? digest.digest('hex') : null;
}

/** Why a model cannot be had from `origin`, or null: `tips` is each of its branches' newest commit. */
async function lost(source: ModelSource, sha256: string, tips: ReadonlyMap<string, string>) {
  const tip = tips.get(source.branch);
  if (!tip) return 'its branch is not at origin';
  if (!(await held('merge-base', '--is-ancestor', source.commit, tip))) return 'its branch does not hold its commit';
  const digest = await keptDigest(source);
  if (digest === null) return 'its commit does not hold its file';
  return digest === sha256 ? null : `its file is another: SHA-256 ${digest}`;
}

try {
  requireInput(process.argv.length === 2, '/arguments', USAGE);
  using content = openContentToRead(USAGE.slice('Usage: '.length));
  const models = (await readVehicleDocuments(content.store, 'pictures'))
    .filter(({ value }) => (value as { format?: unknown } | null)?.format === VEHICLE_MODEL_RECIPE_FORMAT)
    .map(({ id, path, value }) => ({ id, ...requireLoaded(admit(path, () => readVehicleModelRecipe(value))).model }));
  const tips = new Map(
    (await git('ls-remote', '--heads', 'origin'))
      .trim()
      .split('\n')
      .map((line) => line.split('\trefs/heads/'))
      .map(([commit, branch]) => [branch!, commit!]),
  );
  const branches = [...new Set(models.map(({ source }) => source.branch))].filter((branch) => tips.has(branch));
  if (branches.length) await git('fetch', '--quiet', 'origin', ...branches.map((branch) => `refs/heads/${branch}`));
  for (const { id, source, sha256 } of models) {
    const reason = await lost(source, sha256, tips);
    console.log(JSON.stringify({ ok: reason === null, vehicle: id, ...source, ...(reason && { reason }) }));
    if (reason) process.exitCode = 1;
  }
} catch (error) {
  reportError(error);
}
