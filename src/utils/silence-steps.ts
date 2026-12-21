/**
 * The lengths the "Silence to keep" slider steps through, in seconds.
 *
 * 1 s sits in the middle. Below it the steps are a tenth of a second; above it they
 * grow, so the right half reaches 10 s without the slider getting fiddly.
 */
export const SILENCE_STEPS = [
  0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 7, 10,
];

export const DEFAULT_SILENCE_SECONDS = 2;

/** The slider position closest to `ms` milliseconds */
export function silenceStep(ms: number): number {
  let best = 0;
  SILENCE_STEPS.forEach((seconds, step) => {
    if (Math.abs(seconds * 1000 - ms) < Math.abs(SILENCE_STEPS[best] * 1000 - ms)) best = step;
  });
  return best;
}

/** "0.5 s", "1.25 s", "10 s" */
export function formatSeconds(seconds: number): string {
  return `${Number(seconds.toFixed(2))} s`;
}
