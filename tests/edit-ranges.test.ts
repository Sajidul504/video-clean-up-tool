import { calculateStatistics } from "../src/services/analysis-service";
import {
  getKeptRanges,
  getRemovedRanges,
  getTranscriptCuts,
  splitByType,
  toEditedTime,
  totalSeconds,
} from "../src/utils/edit-ranges";

const cut = (startTime: number, endTime: number, isActive = false) => ({ startTime, endTime, isActive });

describe("getRemovedRanges", () => {
  it("joins overlapping cuts from any source, in order", () => {
    const removed = getRemovedRanges([cut(5, 7), cut(1, 2), cut(6, 8)], 10);
    expect(removed).toEqual([{ start: 1, end: 2 }, { start: 5, end: 8 }]);
  });

  it("keeps what the user switched back on", () => {
    expect(getRemovedRanges([cut(1, 2), cut(4, 8, true)], 10)).toEqual([{ start: 1, end: 2 }]);
  });

  it("still removes a deleted word inside a segment that was switched back on", () => {
    expect(getRemovedRanges([cut(4, 8, true), cut(5, 6)], 10)).toEqual([{ start: 5, end: 6 }]);
  });

  it("does not leave flickers between cuts or at the ends", () => {
    const removed = getRemovedRanges([cut(0.05, 1), cut(1.06, 2), cut(5, 9.95)], 10);
    expect(removed).toEqual([{ start: 0, end: 2 }, { start: 5, end: 10 }]);
  });

  it("stays inside the video", () => {
    expect(getRemovedRanges([cut(-1, 1), cut(9, 12), cut(20, 21)], 10)).toEqual([
      { start: 0, end: 1 },
      { start: 9, end: 10 },
    ]);
  });
});

describe("getKeptRanges", () => {
  it("returns everything that is not removed", () => {
    const kept = getKeptRanges([{ start: 1, end: 2 }, { start: 5, end: 8 }], 10);
    expect(kept).toEqual([{ start: 0, end: 1 }, { start: 2, end: 5 }, { start: 8, end: 10 }]);
    expect(totalSeconds(kept)).toBe(6);
  });

  it("returns the whole video when nothing is removed, and nothing when all is", () => {
    expect(getKeptRanges([], 10)).toEqual([{ start: 0, end: 10 }]);
    expect(getKeptRanges([{ start: 0, end: 10 }], 10)).toEqual([]);
  });
});

describe("getTranscriptCuts", () => {
  const words = [
    { id: "a", word: "So", startTime: 0, endTime: 0.4, confidence: 1 },
    { id: "b", word: "I", startTime: 0.4, endTime: 0.5, confidence: 1 },
    { id: "c", word: "really", startTime: 0.5, endTime: 0.9, confidence: 1 },
    { id: "d", word: "think", startTime: 1.1, endTime: 1.5, confidence: 1 },
    { id: "e", word: "yes", startTime: 3, endTime: 3.4, confidence: 1 },
  ];
  const cuts = (...ids: string[]) =>
    getTranscriptCuts(words, new Set(ids)).map((c) => [c.startTime, c.endTime]);

  it("joins neighbouring deleted words, but not across a long pause", () => {
    expect(cuts("c", "d", "e")).toEqual([[0.5, 1.5], [3, 3.4]]);
  });

  it("never removes a short word that was kept between two deleted ones", () => {
    expect(cuts("a", "c")).toEqual([[0, 0.4], [0.5, 0.9]]);
  });

  it("returns nothing when no word is deleted", () => {
    expect(cuts()).toEqual([]);
  });
});

describe("toEditedTime", () => {
  const removed = [{ start: 1, end: 2 }, { start: 5, end: 8 }];

  it("leaves out everything cut before the given time", () => {
    expect([0.5, 1, 1.5, 2, 4, 10].map((t) => toEditedTime(t, removed))).toEqual([0.5, 1, 1, 1, 3, 6]);
  });
});

describe("calculateStatistics", () => {
  it("counts overlapping cuts once and ignores segments that are kept", () => {
    const stats = calculateStatistics(
      [
        { id: "1", type: "silence", startTime: 1, endTime: 3, isActive: false },
        { id: "2", type: "filler_word", startTime: 2, endTime: 4, isActive: false },
        { id: "3", type: "filler_word", startTime: 6, endTime: 7, isActive: true },
      ],
      10
    );
    expect(stats).toMatchObject({ time_saved: 3, edited_duration: 7, filler_count: 2, silence_count: 1 });
    expect(stats.removal_percentage).toBeCloseTo(30);
  });
});

describe("splitByType", () => {
  type Type = "filler_word" | "silence" | "transcript_cut";
  const typed = (type: Type, startTime: number, endTime: number, isActive = false) =>
    ({ id: `${type}-${startTime}`, type, startTime, endTime, isActive });

  it("gives every removed moment the type it is removed for", () => {
    const segments = [
      typed("silence", 1, 2),
      typed("filler_word", 2.05, 3), // the flicker between them is removed too
      typed("silence", 5, 8),
      typed("transcript_cut", 6, 7),
      typed("silence", 9, 9.5, true),
    ];
    const removed = getRemovedRanges(segments, 10);
    const pieces = splitByType(removed, segments);
    expect(pieces).toEqual([
      { start: 1, end: 2.05, type: "silence" },
      { start: 2.05, end: 3, type: "filler_word" },
      { start: 5, end: 6, type: "silence" },
      { start: 6, end: 7, type: "transcript_cut" },
      { start: 7, end: 8, type: "silence" },
    ]);
    expect(totalSeconds(pieces)).toBeCloseTo(totalSeconds(removed));
  });
});
