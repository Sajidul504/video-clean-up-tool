/**
 * How many pictures a second the player shows, and whether that keeps up with the
 * video: the green or red light next to the frame rate on the player.
 */

/** What the player had shown at one moment */
export interface FrameSample {
  /** Milliseconds, from performance.now() */
  time: number;
  /** Pictures shown so far */
  shown: number;
  /** Pictures the player dropped so far */
  dropped: number;
}

export interface FrameRateReading {
  /** Pictures shown a second */
  fps: number;
  /** Whether that is the speed of the video */
  smooth: boolean;
}

/** A screen shows at most about this many pictures a second */
const SCREEN_RATE = 60;
/** Shown pictures a second, as a part of what the video has, that still count as smooth */
const SMOOTH_SHARE = 0.9;
/** Dropped pictures, as a part of those shown, that still count as smooth */
const DROPPED_SHARE = 0.05;

/**
 * Compares two samples. `expected` is the frame rate of the video times the playback
 * speed; a screen cannot show more than about 60 a second, so more is not expected.
 */
export function readFrameRate(from: FrameSample, to: FrameSample, expected: number): FrameRateReading | null {
  const seconds = (to.time - from.time) / 1000;
  if (seconds <= 0) return null;
  const shown = to.shown - from.shown;
  const dropped = Math.max(0, to.dropped - from.dropped);
  const fps = shown / seconds;
  const target = Math.min(expected, SCREEN_RATE);
  return {
    fps,
    smooth: fps >= target * SMOOTH_SHARE && dropped <= Math.max(1, shown * DROPPED_SHARE),
  };
}

/** The frame rate as shown: 29.97 as 29.97, 30 as 30 */
export function formatFrameRate(fps: number): string {
  const rounded = Math.round(fps * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, "");
}
