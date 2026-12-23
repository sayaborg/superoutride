export function mustGet<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}

/**
 * Give `change` the number a person left in `input`. An empty or unfinished field, which holds no number, and a number
 * `change` refuses with a `RangeError` change nothing; `show` then writes the values kept, in every case.
 */
export function takeNumber(input: HTMLInputElement, change: (value: number) => void, show: () => void): void {
  const value = input.valueAsNumber;
  try {
    if (Number.isFinite(value)) change(value);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  show();
}
