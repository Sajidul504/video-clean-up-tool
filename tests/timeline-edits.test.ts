import { applyAdjustments, getTranscriptCuts, getUserCuts } from "../src/utils/edit-ranges";
import { useTranscriptStore } from "../src/store/transcriptStore";
import type { Segment } from "../src/types/segment";
import type { TranscriptionWord } from "../src/types/transcript";

const store = () => useTranscriptStore.getState();
const history = () => useTranscriptStore.temporal.getState();
const um: Segment = { id: "um", type: "filler_word", startTime: 5, endTime: 6, isActive: false };

beforeEach(() => store().restoreTimelineEdits());

it("undoes and redoes one change at a time, and never the loading of a project", () => {
  const words = [{ id: "a", word: "a", startTime: 0, endTime: 1 }] as TranscriptionWord[];
  store().restoreState(words, [], []);
  store().addCut({ start: 1, end: 2 });
  store().toggleWordSelection("a");
  store().clearSelection();
  const [cut] = getUserCuts(store().timelineEdits.cuts);
  store().changeCut(cut, { start: 3, end: 4 });
  expect(store().timelineEdits.cuts[0]).toMatchObject({ startTime: 3, endTime: 4 });

  history().undo();
  expect(store().timelineEdits.cuts[0]).toMatchObject({ startTime: 1, endTime: 2 });
  history().undo();
  expect(store().timelineEdits.cuts).toEqual([]);
  history().undo();
  expect(store().words).toEqual(words);
  history().redo();
  history().redo();
  expect(store().timelineEdits.cuts[0].startTime).toBe(3);

  store().deleteCut(cut.id);
  expect(store().timelineEdits.cuts).toEqual([]);
});

it("keeps new times through saving, and can change them again", () => {
  store().changeCut(um, { start: 4, end: 6 });
  store().changeCut(um, { start: 4, end: 7 });
  const saved = JSON.parse(JSON.stringify(store().timelineEdits));
  const other = { ...um, id: "uh", startTime: 8, endTime: 9 };
  const [changed, same] = applyAdjustments([um, other], saved.adjustments);
  expect(changed).toMatchObject({ startTime: 4, endTime: 7, duration: 3, isActive: false });
  expect(same).toBe(other);
});

it("drops the new times of deleted words when other words join the cut", () => {
  const words = [0, 1, 2].map((i) => ({ id: `${i}`, word: "x", startTime: i, endTime: i + 0.9 })) as TranscriptionWord[];
  const [cut] = getTranscriptCuts(words, new Set(["0"]));
  store().changeCut(cut, { start: 0.2, end: 0.7 });
  const { adjustments } = store().timelineEdits;
  expect(applyAdjustments([cut], adjustments)[0].endTime).toBe(0.7);
  const joined = getTranscriptCuts(words, new Set(["0", "1"]));
  expect(applyAdjustments(joined, adjustments)[0].endTime).toBe(1.9);
});
