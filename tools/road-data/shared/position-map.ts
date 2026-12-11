/**
 * A course laid on its model's plane ([Original road data](../../../docs/original-road-data.md#a-course-laid-on-its-models-plane)):
 * K's position map (`course-sources/maps/<id>.json`), admitted once against its model and its original's corners, and
 * the one function that takes an original position to the model's station, which the course's objects, checkpoints,
 * colours and heights all go through.
 */
import { readFileSync } from 'node:fs';
import { requireInput } from '../../authoring/authoring-error.js';
import type { CourseModel } from './course-models.js';

/** What the map is admitted against from its original: its lap, positions, and its corners' runs, in its order. */
export interface MapOriginal {
  readonly lap: number;
  /** Each corner's first position and the position its run ends at (past the lap's end where it runs over it). */
  readonly corners: readonly (readonly [number, number])[];
}

/** An original position, anywhere on its lap, taken to the model's station, metres from its start line. */
export type PositionMap = (position: number) => number;

const MAPS = '/tools/road-data/shared/course-sources/maps';
const CORNER = /^C([1-9][0-9]*)$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isIndex = (value: unknown, count: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < count;

/**
 * The map `document` (from `at`) admitted: made for `model`, its segments as many as the model's (a revised model's map
 * is approved again), its line an original position within the lap at the model's start line, each anchor one of the
 * original's corners against a range of the model's segments, every corner anchored or named as having no counterpart
 * once, the anchors in order round both laps. Between anchors, and from the last round to the line, it is linear.
 */
export function admitPositionMap(
  document: unknown,
  at: string,
  model: CourseModel,
  original: MapOriginal,
): PositionMap {
  const { lap, corners } = original;
  requireInput(
    isRecord(document) &&
      document.schema_version === 1 &&
      document.model === model.id &&
      isRecord(document.line) &&
      Array.isArray(document.anchors) &&
      Array.isArray(document.unmatched_corners),
    at,
    `A position map (schema 1) of the model ${model.id}`,
  );
  requireInput(
    document.model_segment_count === model.segments.length,
    `${at}/model_segment_count`,
    `The map names ${String(document.model_segment_count)} segments and the model ${model.id} has ${model.segments.length}: K approves the map again`,
  );
  const line = document.line.original_position;
  requireInput(
    isIndex(line, lap) && document.line.model_m === 0,
    `${at}/line`,
    "The line, within the lap, at the model's start line",
  );
  const named = new Map<number, string>();
  const name = (value: unknown, where: string) => {
    const corner = typeof value === 'string' ? CORNER.exec(value) : null;
    const n = corner ? Number(corner[1]) : 0;
    requireInput(n >= 1 && n <= corners.length, where, `A corner of the original's C1 to C${corners.length}`);
    requireInput(!named.has(n), where, `Corner C${n} is named once`);
    named.set(n, where);
    return n;
  };
  document.unmatched_corners.forEach((c, k) => name(c, `${at}/unmatched_corners/${k}`));
  const from = (p: number) => (((p - line) % lap) + lap) % lap;
  const positions = [0];
  const stations = [0];
  let [lastCorner, lastSegment] = [0, -1];
  document.anchors.forEach((anchor: unknown, k) => {
    const where = `${at}/anchors/${k}`;
    requireInput(isRecord(anchor), where, 'An anchor');
    const n = name(anchor.original_corner, `${where}/original_corner`);
    const range = anchor.model_segments;
    requireInput(
      Array.isArray(range) &&
        range.length === 2 &&
        isIndex(range[0], model.segments.length) &&
        isIndex(range[1], model.segments.length) &&
        range[0] <= range[1],
      `${where}/model_segments`,
      "A range of the model's segments",
    );
    const [first, last] = range as [number, number];
    requireInput(n > lastCorner && first > lastSegment, where, 'The anchors in order round both laps');
    const [start, end] = corners[n - 1]!;
    positions.push(from((start + end) / 2));
    stations.push((model.segments[first]!.start + model.segments[last]!.end) / 2);
    [lastCorner, lastSegment] = [n, last];
  });
  requireInput(named.size === corners.length, at, 'Every corner of the original is anchored or has no counterpart');
  positions.push(lap);
  stations.push(model.length);
  for (let k = 1; k < positions.length; k++)
    requireInput(
      positions[k]! > positions[k - 1]! && stations[k]! > stations[k - 1]!,
      `${at}/anchors/${k - 1}`,
      "The anchors' positions and stations run on round the lap",
    );
  return (position: number) => {
    const p = from(position);
    let k = 1;
    while (positions[k]! <= p) k++;
    const share = (p - positions[k - 1]!) / (positions[k]! - positions[k - 1]!);
    return stations[k - 1]! + share * (stations[k]! - stations[k - 1]!);
  };
}

/** The position map `id` from K's course sources, admitted against its model and its original. */
export function positionMap(id: string, model: CourseModel, original: MapOriginal): PositionMap {
  const document: unknown = JSON.parse(
    readFileSync(new URL(`./course-sources/maps/${id}.json`, import.meta.url), 'utf8'),
  );
  return admitPositionMap(document, `${MAPS}/${id}.json`, model, original);
}
