/**
 * Works out which parts of the working media are removed and which are kept.
 *
 * The player, the timeline and the export all use these functions, so the
 * exported video is exactly what the preview shows.
 */

import type { Segment } from "../types/segment";
import type { TranscriptionWord } from "../types/transcript";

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

/** Total length of a list of ranges */
export function totalSeconds(ranges: TimeRange[]): number {
  return ranges.reduce((sum, range) => sum + range.end - range.start, 0);
}
