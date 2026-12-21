/**
 * Draws the timeline: ruler and audio waveform.
 *
 * Only the visible part is drawn, so long videos stay fast at any zoom.
 */

import type { WaveformData } from "../types/video-metadata";
import type { ClipBoundary } from "../hooks/useProjectTimeline";
import type { TypedRange } from "./edit-ranges";
import { REMOVAL_STYLES, REMOVAL_TYPES } from "./segment-colors";

export const RULER_HEIGHT = 24;
export const WAVEFORM_HEIGHT = 92;

/** Distances between ruler labels, in seconds */
const LABEL_STEPS = [0.1, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
const MIN_LABEL_DISTANCE = 72;

export interface TimelineColors {
  background: string;
  text: string;
  line: string;
}

export interface TimelineView {
  width: number;
  scrollLeft: number;
  /** Pixels per second */
  zoom: number;
  duration: number;
  /** Undefined while the audio is still being read */
  waveform?: WaveformData;
  removed: TypedRange[];
  clipBoundaries: ClipBoundary[];
  colors: TimelineColors;
}

/** Seconds between two ruler labels, so that they never touch */
export function rulerStep(zoom: number): number {
  return (
    LABEL_STEPS.find((step) => step * zoom >= MIN_LABEL_DISTANCE) ??
    LABEL_STEPS[LABEL_STEPS.length - 1]
  );
}

/** "1:05", or "1:05.3" when labels are less than a second apart */
export function rulerLabel(time: number, step: number): string {
  const tenths = Math.round(time * 10);
  const minutes = Math.floor(tenths / 600);
  const seconds = String(Math.floor((tenths % 600) / 10)).padStart(2, "0");
  return `${minutes}:${seconds}${step < 1 ? `.${tenths % 10}` : ""}`;
}

/** Loudest and average level (0-1) of the audio between two times */
export function audioLevel(
  { peaks, samples_per_second: rate }: WaveformData,
  from: number,
  to: number
): { peak: number; average: number } {
  const first = from * rate;
  const last = to * rate;
  if (last - first < 1) {
    // Closer than the data is fine: draw a smooth line between the points.
    const position = (first + last) / 2;
    const index = Math.floor(position);
    const level = peaks[index] ?? 0;
    const value = (level + ((peaks[index + 1] ?? level) - level) * (position - index)) / 255;
    return { peak: value, average: value };
  }
  const end = Math.min(peaks.length, Math.ceil(last));
  const start = Math.max(0, Math.floor(first));
  let peak = 0;
  let sum = 0;
  for (let i = start; i < end; i++) {
    peak = Math.max(peak, peaks[i]);
    sum += peaks[i];
  }
  return { peak: peak / 255, average: end > start ? sum / (end - start) / 255 : 0 };
}

/** Quiet speech would be a flat line without this */
const toHeight = (level: number) => Math.pow(level, 0.6);

function drawRuler(ctx: CanvasRenderingContext2D, view: TimelineView) {
  const { width, scrollLeft, zoom, duration, colors } = view;
  const step = rulerStep(zoom);
  const minor = step / 5;
  ctx.font = "10px ui-monospace, Consolas, monospace";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";

  // Start one label early: its text can reach into view.
  const firstTick = Math.max(0, Math.floor(scrollLeft / zoom / step) * 5);
  const lastTime = Math.min(duration, (scrollLeft + width) / zoom);
  for (let i = firstTick; i * minor <= lastTime + 1e-6; i++) {
    const x = Math.round(i * minor * zoom - scrollLeft);
    const labelled = i % 5 === 0;
    ctx.fillStyle = colors.line;
    ctx.fillRect(x, labelled ? 6 : RULER_HEIGHT - 5, 1, RULER_HEIGHT);
    if (labelled) {
      ctx.fillStyle = colors.text;
      ctx.fillText(rulerLabel(i * minor, step), x + 4, 10);
    }
  }
}

/** Outline of the waveform, mirrored around the middle of the track */
function waveformShape(view: TimelineView, waveform: WaveformData, kind: "peak" | "average") {
  const { width, scrollLeft, zoom, duration } = view;
  const middle = RULER_HEIGHT + WAVEFORM_HEIGHT / 2;
  const reach = WAVEFORM_HEIGHT / 2 - 3;
  const end = Math.min(width, Math.ceil(duration * zoom - scrollLeft));
  const heights: number[] = [];
  for (let x = 0; x < end; x++) {
    const level = audioLevel(waveform, (scrollLeft + x) / zoom, (scrollLeft + x + 1) / zoom);
    heights.push(Math.max(0.5, toHeight(level[kind]) * reach));
  }
  const path = new Path2D();
  path.moveTo(0, middle);
  heights.forEach((height, x) => path.lineTo(x + 0.5, middle - height));
  path.lineTo(end, middle);
  for (let x = end - 1; x >= 0; x--) path.lineTo(x + 0.5, middle + heights[x]);
  path.closePath();
  return path;
}

function drawWaveform(ctx: CanvasRenderingContext2D, view: TimelineView) {
  const { width, scrollLeft, zoom, duration, waveform, removed, colors } = view;
  const right = Math.min(width, duration * zoom - scrollLeft);
  ctx.fillStyle = "#1d2b4f";
  ctx.fillRect(0, RULER_HEIGHT, right, WAVEFORM_HEIGHT);

  const visibleCuts = removed
    .map(({ start, end, type }) => ({
      left: start * zoom - scrollLeft,
      right: end * zoom - scrollLeft,
      type,
    }))
    .filter((cut) => cut.right > 0 && cut.left < width);

  if (!waveform || waveform.peaks.length === 0) {
    ctx.fillStyle = "#a9bdf5";
    ctx.font = "12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(
      waveform ? "No audio in this video" : "Reading audio…",
      right / 2,
      RULER_HEIGHT + WAVEFORM_HEIGHT / 2
    );
  }
  const shapes = waveform?.peaks.length
    ? { peak: waveformShape(view, waveform, "peak"), average: waveformShape(view, waveform, "average") }
    : null;
  const fill = (outer: string, inner: string) => {
    if (!shapes) return;
    ctx.fillStyle = outer;
    ctx.fill(shapes.peak);
    ctx.fillStyle = inner;
    ctx.fill(shapes.average);
  };
  fill("#5f86ee", "#a9bdf5");

  // Removed parts: the same waveform in the colour of their type
  for (const type of REMOVAL_TYPES) {
    const cuts = visibleCuts.filter((cut) => cut.type === type);
    if (cuts.length === 0) continue;
    const style = REMOVAL_STYLES[type];
    ctx.save();
    ctx.beginPath();
    for (const cut of cuts) {
      ctx.rect(cut.left, RULER_HEIGHT, Math.max(1, cut.right - cut.left), WAVEFORM_HEIGHT);
    }
    ctx.clip();
    ctx.fillStyle = style.background;
    ctx.fillRect(0, RULER_HEIGHT, right, WAVEFORM_HEIGHT);
    fill(style.peak, style.average);
    ctx.restore();
  }

  ctx.fillStyle = colors.line;
  ctx.fillRect(0, RULER_HEIGHT + WAVEFORM_HEIGHT, width, 1);
}

function drawClipBoundaries(ctx: CanvasRenderingContext2D, view: TimelineView) {
  if (view.clipBoundaries.length < 2) return;
  ctx.font = "11px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  for (const clip of view.clipBoundaries) {
    const x = Math.round(clip.projectTime * view.zoom - view.scrollLeft);
    ctx.fillRect(x, RULER_HEIGHT, 1, WAVEFORM_HEIGHT);
    ctx.fillText(clip.clipName, x + 5, RULER_HEIGHT + 9);
  }
}

export function drawTimeline(ctx: CanvasRenderingContext2D, view: TimelineView) {
  ctx.fillStyle = view.colors.background;
  ctx.fillRect(0, 0, view.width, RULER_HEIGHT + WAVEFORM_HEIGHT + 1);
  if (view.duration <= 0) return;
  drawRuler(ctx, view);
  drawWaveform(ctx, view);
  drawClipBoundaries(ctx, view);
}
