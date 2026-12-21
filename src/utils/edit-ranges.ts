/**
 * Works out which parts of the working media are removed and which are kept.
 *
 * The player, the timeline and the export all use these functions, so the
 * exported video is exactly what the preview shows.
 */

import type { Segment } from "../types/segment";
import type { TranscriptionWord } from "../types/transcript";
import { removalType, REMOVAL_TYPES, type RemovalType } from "./segment-colors";

/** A stretch of time in seconds */
export interface TimeRange {
  start: number;
  end: number;
}

/** A kept piece shorter than this between two cuts would only be a flicker */
export const MIN_KEPT_SECONDS = 0.1;

/**
 * Join all inactive segments into ordered ranges that do not overlap.
 * Active segments are ignored: the user chose to keep them.
 */
export function getRemovedRanges(
  segments: Array<Pick<Segment, "startTime" | "endTime" | "isActive">>,
  duration: number
): TimeRange[] {
  const cuts = segments
    .filter((segment) => !segment.isActive)
    .map((segment) => ({
      start: Math.max(0, segment.startTime),
      end: Math.min(duration, segment.endTime),
    }))
    .filter((range) => range.end > range.start)
    .sort((a, b) => a.start - b.start);

  const removed: TimeRange[] = [];
  for (const cut of cuts) {
    const last = removed[removed.length - 1];
    const keptBefore = cut.start - (last ? last.end : 0);
    if (last && keptBefore < MIN_KEPT_SECONDS) {
      last.end = Math.max(last.end, cut.end);
    } else {
      removed.push(keptBefore < MIN_KEPT_SECONDS ? { start: 0, end: cut.end } : cut);
    }
  }

  const last = removed[removed.length - 1];
  if (last && duration - last.end < MIN_KEPT_SECONDS) {
    last.end = duration;
  }
  return removed;
}

/** A removed stretch and why it is removed */
export interface TypedRange extends TimeRange {
  type: RemovalType;
}

/** When two types cover the same moment, the one listed last is shown */
const SHOWN_LAST: RemovalType[] = ["silence", "filler_word", "transcript_cut", "user_cut"];

/**
 * Split the removed ranges by type. The flickers that getRemovedRanges adds between
 * two cuts count as part of the cut before them.
 */
export function splitByType(removed: TimeRange[], segments: Segment[]): TypedRange[] {
  const cuts = segments
    .filter((segment) => !segment.isActive)
    .map((s) => ({ start: s.startTime, end: s.endTime, type: removalType(s) }));

  return removed.flatMap((range) => {
    const inside = cuts.filter((cut) => cut.start < range.end && cut.end > range.start);
    const edges = [range.start, range.end];
    for (const cut of inside) edges.push(cut.start, cut.end);
    const times = [...new Set(edges)]
      .filter((time) => time >= range.start && time <= range.end)
      .sort((a, b) => a - b);

    const pieces: TypedRange[] = [];
    let type = inside.reduce((a, b) => (b.start < a.start ? b : a), inside[0])?.type ?? REMOVAL_TYPES[0];
    for (let i = 0; i + 1 < times.length; i++) {
      const [start, end] = [times[i], times[i + 1]];
      const covering = inside.filter((cut) => cut.start <= start && cut.end >= end);
      type = SHOWN_LAST.filter((t) => covering.some((cut) => cut.type === t)).pop() ?? type;
      const last = pieces[pieces.length - 1];
      if (last?.type === type) last.end = end;
      else pieces.push({ start, end, type });
    }
    return pieces;
  });
}

/**
 * The detected segments as they apply to the video: with removal switched off
 * all of them are kept, and the user's choices come back when it is on again.
 */
export function applyRemoval(segments: Segment[], removeDetected: boolean): Segment[] {
  return removeDetected ? segments : segments.map((segment) => ({ ...segment, isActive: true }));
}

/** A cut the user added on the timeline */
export interface UserCut {
  id: string;
  startTime: number;
  endTime: number;
}

/** New times the user gave to a detected segment or a transcript cut */
export interface Adjustment {
  /** The times it had. With any other times it is no longer the same cut. */
  from: TimeRange;
  to: TimeRange;
}

/** Everything the user changed on the timeline itself */
export interface TimelineEdits {
  cuts: UserCut[];
  /** By segment id */
  adjustments: Record<string, Adjustment>;
}

/** Apply the times the user changed on the timeline */
export function applyAdjustments(
  segments: Segment[],
  adjustments: Record<string, Adjustment>
): Segment[] {
  return segments.map((segment) => {
    const change = adjustments[segment.id];
    if (change?.from.start !== segment.startTime || change.from.end !== segment.endTime) {
      return segment;
    }
    const { start, end } = change.to;
    return { ...segment, startTime: start, endTime: end, duration: end - start, manuallyEdited: true };
  });
}

/** The user's cuts as segments */
export function getUserCuts(cuts: UserCut[]): Segment[] {
  return cuts.map((cut) => ({ ...cut, type: "user_cut", content: "cut", isActive: false }));
}

/** Neighbouring deleted words with a shorter pause between them become one cut */
const MAX_PAUSE_IN_CUT = 0.3;

/** Turn words deleted from the transcript into cuts */
export function getTranscriptCuts(
  words: TranscriptionWord[],
  deletedWordIds: Set<string>
): Segment[] {
  const cuts: Segment[] = [];
  let previousDeleted = false;
  for (const word of [...words].sort((a, b) => a.startTime - b.startTime)) {
    const deleted = deletedWordIds.has(word.id);
    if (deleted) {
      const last = cuts[cuts.length - 1];
      if (previousDeleted && word.startTime <= last.endTime + MAX_PAUSE_IN_CUT) {
        last.endTime = Math.max(last.endTime, word.endTime);
      } else {
        cuts.push({
          id: `transcript-cut-${word.id}`,
          type: "transcript_cut",
          startTime: word.startTime,
          endTime: word.endTime,
          isActive: false,
          content: "Deleted",
          manuallyEdited: true,
        });
      }
    }
    previousDeleted = deleted;
  }
  return cuts;
}

/** Everything between the removed ranges */
export function getKeptRanges(removed: TimeRange[], duration: number): TimeRange[] {
  const kept: TimeRange[] = [];
  let position = 0;
  for (const range of removed) {
    if (range.start > position) {
      kept.push({ start: position, end: range.start });
    }
    position = Math.max(position, range.end);
  }
  if (position < duration) {
    kept.push({ start: position, end: duration });
  }
  return kept;
}

/** Convert a time in the working media to a time in the edited video */
export function toEditedTime(time: number, removed: TimeRange[]): number {
  let cutBefore = 0;
  for (const range of removed) {
    if (time <= range.start) break;
    cutBefore += Math.min(time, range.end) - range.start;
  }
  return time - cutBefore;
}

/** Rounding can put a time just before the cut it belongs to */
const ROUNDING = 1e-6;

/**
 * Convert a time in the edited video to a time in the working media.
 * The moment of a cut becomes the end of the removed part.
 */
export function toSourceTime(time: number, removed: TimeRange[]): number {
  let source = time;
  for (const range of removed) {
    if (range.start > source + ROUNDING) break;
    source += range.end - range.start;
  }
  return source;
}

/** Total length of a list of ranges */
export function totalSeconds(ranges: TimeRange[]): number {
  return ranges.reduce((sum, range) => sum + range.end - range.start, 0);
}
