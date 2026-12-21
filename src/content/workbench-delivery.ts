/**
 * The messages between the workbench and a game page it opens on its build. The page asks with `{type:
 * WORKBENCH_REQUEST}`, and the workbench answers with `{type: WORKBENCH_DELIVERY}` and a `MessagePort` that serves the
 * delivery held for that game: the page sends a `WorkbenchFileRequest` for each file it needs, by its path in the
 * delivery layout (`manifest.json` first), and the port answers each with a `WorkbenchFileAnswer`.
 */
export const WORKBENCH_REQUEST = 'superoutride.workbench-delivery-request';
export const WORKBENCH_DELIVERY = 'superoutride.workbench-delivery';

export interface WorkbenchFileRequest {
  readonly id: number;
  readonly path: string;
}

/** The file's bytes, or why there are none. */
export type WorkbenchFileAnswer =
  { readonly id: number; readonly bytes: Uint8Array<ArrayBuffer> } | { readonly id: number; readonly message: string };
