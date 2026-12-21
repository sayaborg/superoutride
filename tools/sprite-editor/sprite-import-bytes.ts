import { IndexedPattern } from '../../src/image/indexed-image.js';
import {
  readCourseImage,
  type CourseImage,
  type CourseImageDocument,
  type SpriteFrame,
  type SpriteLevel,
} from '../../src/image/sprite.js';

/** A frame's slots as bytes, one slot a byte in rows, with its extent and base point. */
export interface FrameBytes {
  readonly width: number;
  readonly height: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly indices: Uint8Array<ArrayBuffer>;
}

/**
 * A course image read once in a worker (`readCourseImage`), its frames' slots as bytes: what the worker hands the
 * page, which makes the image of it again without reading it again (`assetOfBytes`).
 */
export interface AssetBytes extends Omit<CourseImage, 'levels'> {
  readonly levels: readonly (Omit<SpriteLevel, 'pattern' | 'shadow'> &
    FrameBytes & { readonly shadow: FrameBytes | null })[];
}

/** An import's master, its slots as bytes. */
export type MasterBytes = Omit<CourseImageDocument, 'indices' | 'shadow'> & {
  readonly indices: Uint8Array<ArrayBuffer>;
};

/** A frame's slots as bytes. */
function frameBytes(frame: SpriteFrame): FrameBytes {
  const { width, height, anchorX, anchorY, pattern } = frame;
  const indices = new Uint8Array(width * height);
  for (let i = 0; i < indices.length; i++) indices[i] = pattern.indexAt(i);
  return { width, height, anchorX, anchorY, indices };
}

/** An image read in a worker as bytes, with the buffers to hand over. */
export function assetBytes(asset: CourseImage): { readonly asset: AssetBytes; readonly transfer: ArrayBuffer[] } {
  const transfer: ArrayBuffer[] = [];
  const kept = (frame: FrameBytes) => (transfer.push(frame.indices.buffer), frame);
  return {
    asset: {
      ...asset,
      levels: asset.levels.map((level) => {
        const { pattern: _, shadow, ...rest } = level;
        return { ...rest, ...kept(frameBytes(level)), shadow: shadow && kept(frameBytes(shadow)) };
      }),
    },
    transfer,
  };
}

/** An import's master as bytes, with the buffer to hand over. */
export function masterBytes(master: CourseImageDocument): {
  readonly master: MasterBytes;
  readonly transfer: ArrayBuffer[];
} {
  const { indices: slots, ...rest } = master;
  const indices = Uint8Array.from(slots);
  return { master: { ...rest, indices }, transfer: [indices.buffer] };
}

/** The image a worker read, made again from its bytes: its frames' patterns made, nothing read again. */
export function assetOfBytes(bytes: AssetBytes): CourseImage {
  const frame = ({ width, height, anchorX, anchorY, indices }: FrameBytes): SpriteFrame =>
    Object.freeze({ width, height, anchorX, anchorY, pattern: new IndexedPattern(width, height, indices) });
  return Object.freeze({
    ...bytes,
    levels: Object.freeze(
      bytes.levels.map((level) => {
        const { indices: _, shadow, ...rest } = level;
        return Object.freeze({ ...rest, ...frame(level), shadow: shadow && frame(shadow) });
      }),
    ),
  });
}

/** An original's file by the key of its revision, which a worker keeps a few of. */
export interface OriginalFile {
  readonly key: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

const read = new Map<string, CourseImage>();
/** The originals of `files`, each read once for its key (the last few kept). */
export function readOriginals(files: readonly OriginalFile[]): CourseImage[] {
  return files.map(({ key, bytes }) => {
    let asset = read.get(key);
    if (!asset) {
      asset = readCourseImage(JSON.parse(new TextDecoder().decode(bytes)));
      read.set(key, asset);
      for (const old of read.keys()) if (read.size > 8) read.delete(old);
    }
    return asset;
  });
}
