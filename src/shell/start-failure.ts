/** What the page says, outside the frame, of a start that failed for `error`. */
export const startFailure = (error: unknown): string =>
  `Course could not start: ${error instanceof Error ? error.message : String(error)}`;
