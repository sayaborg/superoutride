// Milliseconds: display-only budget of 0.1 ns for accumulated fixed steps at an integer-ms tie.
// For example, 60 additions of 1/60 s err by about 1e-12 ms; ranking/deadlines remain exact.
const TIMER_ROUNDING_TOLERANCE_MILLISECONDS = 1e-7;

/** Race seconds as the whole milliseconds displays show: floored, after the rounding tolerance. */
export function raceMilliseconds(seconds: number): number {
  return Math.floor(seconds * 1000 + TIMER_ROUNDING_TOLERANCE_MILLISECONDS);
}

/** The one time format: minutes ' seconds " thousandths, such as 1'23"456. */
export function formatRaceTime(seconds: number): string {
  const totalMilliseconds = raceMilliseconds(seconds);
  const minutes = Math.floor(totalMilliseconds / 60_000);
  const secondsPart = Math.floor((totalMilliseconds % 60_000) / 1000);
  const milliseconds = totalMilliseconds % 1000;
  return `${minutes}'${secondsPart.toString().padStart(2, '0')}"${milliseconds.toString().padStart(3, '0')}`;
}
