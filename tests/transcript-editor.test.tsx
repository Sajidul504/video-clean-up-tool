import { act, fireEvent, render, screen } from "@testing-library/react";
import { TranscriptEditor } from "../src/components/TranscriptEditor";
import { useTranscriptStore } from "../src/store/transcriptStore";
import { playbackClock } from "../src/utils/playback-clock";
import type { TranscriptionWord } from "../src/types/transcript";

const LINE = 20;
const VIEW = 200;
// One word a second, each on its own line
const words = Array.from({ length: 100 }, (_, i) => ({
  id: `clip-${i}`, word: `word${i}`, startTime: i, endTime: i + 0.6, confidence: 1,
})) as TranscriptionWord[];

const scrollTo = jest.fn();

beforeAll(() => {
  global.CSS = { escape: (text: string) => text } as never;
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { get: () => VIEW });
  Object.defineProperty(HTMLElement.prototype, "scrollHeight", { get: () => 100 * LINE });
  const positions = new WeakMap<Element, number>();
  Object.defineProperty(HTMLElement.prototype, "scrollTop", {
    get() { return positions.get(this) ?? 0; },
    set(top: number) { positions.set(this, top); scrollTo(top); },
  });
  // Every movement is finished at once
  global.requestAnimationFrame = (callback) => { callback(Infinity); return 0; };
  // jsdom has no layout
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const id = this.dataset.wordId;
    const scrolled = this.closest(".overflow-y-auto")?.scrollTop ?? 0;
    const top = id ? Number(id.split("-")[1]) * LINE - scrolled : 0;
    return { top, bottom: top + (id ? LINE : VIEW) } as DOMRect;
  };
});

function setup() {
  act(() => useTranscriptStore.getState().setTranscript(words, []));
  scrollTo.mockClear();
  const at = (currentTime: number, isPlaying = true) => (
    <TranscriptEditor currentTime={currentTime} isPlaying={isPlaying} />
  );
  const { rerender, container } = render(at(0));
  return {
    show: (time: number, playing = true) => rerender(at(time, playing)),
    list: container.querySelector(".overflow-y-auto")!,
  };
}

it("keeps the spoken word at the same height while the video plays, also in pauses", () => {
  const { show, list } = setup();
  for (const time of [19, 20.2, 20.9, 21.3]) {
    show(time);
    expect(Math.floor(time) * LINE - list.scrollTop).toBe(VIEW * 0.4);
  }
  expect(scrollTo).toHaveBeenCalledTimes(3);
});

it("stops when the user scrolls, and follows again when asked to", () => {
  const { show } = setup();
  show(19);
  fireEvent.wheel(screen.getByText("word19"));
  scrollTo.mockClear();
  show(20);
  show(21);
  expect(scrollTo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Follow video"));
  expect(scrollTo).toHaveBeenCalledWith(21 * LINE - VIEW * 0.4);
  expect(screen.queryByText("Follow video")).toBeNull();

  fireEvent.wheel(screen.getByText("word21"));
  show(60); // a click on the timeline
  expect(scrollTo).toHaveBeenLastCalledWith(60 * LINE - VIEW * 0.4);
});

it("does not move words away from under the mouse", () => {
  jest.useFakeTimers({ doNotFake: ["requestAnimationFrame"] });
  const { show } = setup();
  show(19);
  scrollTo.mockClear();
  fireEvent.pointerDown(screen.getByText("word23"));
  show(23);
  fireEvent.pointerUp(screen.getByText("word23"));
  show(23.3);
  expect(scrollTo).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1100);
  show(24.2);
  expect(scrollTo).toHaveBeenCalledTimes(1);
  jest.useRealTimers();
});

it("leaves the text alone while paused, unless the word is out of view", () => {
  const { show } = setup();
  show(0, false);
  show(5, false);
  expect(scrollTo).not.toHaveBeenCalled();
  show(50, false);
  expect(scrollTo).toHaveBeenCalledTimes(1);
});

describe("while the video plays", () => {
  const play = (time: number) => act(() => playbackClock.publish({ source: time, edited: time }));
  const word = (i: number) => screen.getByText(`word${i}`);

  it("marks the spoken word and follows it, from the time of the video", () => {
    const { list } = setup();
    play(30.2);
    expect(word(30)).toHaveAttribute("data-playing");
    expect(30 * LINE - list.scrollTop).toBe(VIEW * 0.4);
    play(31.1);
    expect(word(30)).not.toHaveAttribute("data-playing");
    expect(word(31)).toHaveAttribute("data-playing");
    // Between two words nothing is spoken
    play(31.8);
    expect(document.querySelector("[data-playing]")).toBeNull();
  });

  it("stays at the word where the video stopped", () => {
    const { show } = setup();
    show(10);
    play(40.2);
    scrollTo.mockClear();
    // The app still has the time at which playing started
    show(10, false);
    expect(word(40)).toHaveAttribute("data-playing");
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
