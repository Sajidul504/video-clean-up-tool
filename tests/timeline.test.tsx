import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Timeline } from "../src/components/Timeline";
import { VideoPlayer } from "../src/components/VideoPlayer";
import { audioLevel, rulerLabel, rulerStep } from "../src/utils/timeline-drawing";
import { useScrub } from "../src/hooks/useScrub";
import { toEditedTime, toSourceTime } from "../src/utils/edit-ranges";
import type { Segment } from "../src/types/segment";

const DURATION = 100;
const VIEW_WIDTH = 1000;
const REMOVED = [{ start: 20, end: 30 }];
const SEGMENT: Segment = {
  id: "um", type: "filler_word", content: "um", startTime: 20, endTime: 30,
  isActive: false, manuallyEdited: false,
};

const onSeek = jest.fn();
const onToggle = jest.fn();
const onCutAdd = jest.fn();
const onCutChange = jest.fn();

/** Keeps the state that App keeps for the player and the timeline */
function Editor({ initialZoom = 50 }) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(initialZoom);
  const { handleScrubStart, handleScrubEnd } = useScrub(playing, setPlaying, time, 90);
  return (
    <>
      <button onClick={() => setPlaying((p) => !p)}>play or pause</button>
      <VideoPlayer
        videoSrc="video.mp4"
        duration={DURATION}
        currentTime={time}
        isPlaying={playing}
        playbackSpeed={1}
        removedSegments={REMOVED}
        onTimeUpdate={setTime}
        onPlayPause={setPlaying}
        onSeek={setTime}
        onSpeedChange={() => {}}
      />
      <Timeline
        duration={DURATION}
        currentTime={toSourceTime(time, REMOVED)}
        segments={[SEGMENT]}
        zoom={zoom}
        onSeek={(t) => {
          onSeek(t);
          setTime(toEditedTime(t, REMOVED));
        }}
        onScrubStart={handleScrubStart}
        onScrubEnd={handleScrubEnd}
        onSegmentToggle={onToggle}
        onCutAdd={onCutAdd}
        onCutChange={onCutChange}
        onZoomChange={setZoom}
      />
    </>
  );
}

function setup(initialZoom?: number) {
  const { container } = render(<Editor initialZoom={initialZoom} />);
  const video = container.querySelector("video")!;
  let paused = true;
  Object.defineProperty(video, "paused", { get: () => paused });
  Object.defineProperty(video, "readyState", { get: () => 4 });
  video.play = jest.fn(async () => { paused = false; });
  video.pause = () => { paused = true; };

  const track = screen.getByTestId("timeline-track");
  const scroller = track.parentElement!;
  // jsdom has no layout: the track moves left by the scroll position, like in a browser.
  track.getBoundingClientRect = () => ({ left: 100 - scroller.scrollLeft }) as DOMRect;
  scroller.getBoundingClientRect = () => ({ left: 100 }) as DOMRect;

  const playheadX = () => {
    const x = parseFloat(screen.getByTestId("playhead").style.transform.replace("translateX(", ""));
    return 100 + x - scroller.scrollLeft;
  };
  const press = (clientX: number) => {
    fireEvent.pointerDown(track, { clientX, button: 0 });
    fireEvent.pointerUp(track, { clientX, button: 0 });
  };
  const playOrPause = () => fireEvent.click(screen.getByText("play or pause"));
  return { video, track, scroller, playheadX, press, playOrPause };
}

beforeAll(() => {
  HTMLMediaElement.prototype.load = () => {};
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { get: () => VIEW_WIDTH });
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  // jsdom does not pass on the mouse position of pointer events
  window.PointerEvent = class extends MouseEvent {} as never;
  jest.spyOn(console, "log").mockImplementation(() => {});
});
beforeEach(() => jest.clearAllMocks());

describe("pressing the timeline", () => {
  it.each([10, 50, 500])("puts the playhead under the mouse at %i px/s, also when scrolled", (zoom) => {
    const { scroller, playheadX, press, video } = setup(zoom);
    for (const scrollLeft of [0, zoom * 45]) {
      act(() => {
        scroller.scrollLeft = scrollLeft;
        fireEvent.scroll(scroller);
      });
      press(643);
      expect(scroller.scrollLeft).toBe(scrollLeft);
      const time = (643 - 100 + scrollLeft) / zoom;
      expect(onSeek).toHaveBeenLastCalledWith(time);
      expect(playheadX()).toBeCloseTo(643);
      expect(video.currentTime).toBeCloseTo(time);
    }
  });

  it("leaves a paused video paused", () => {
    const { press, video } = setup();
    press(100 + 50 * 5);
    press(100 + 50 * 12);
    expect(video.currentTime).toBeCloseTo(12);
    expect(video.paused).toBe(true);
    expect(video.play).not.toHaveBeenCalled();
  });

  it("goes on playing from the new place, and stays paused once paused again", () => {
    const { press, video, playOrPause } = setup();
    playOrPause();
    press(100 + 50 * 5);
    expect(video.currentTime).toBeCloseTo(5);
    expect(video.paused).toBe(false);

    video.currentTime = 7;
    fireEvent(video, new Event("timeupdate"));
    expect(video.currentTime).toBe(7);

    press(100 + 50 * 12);
    expect(video.currentTime).toBeCloseTo(12);
    expect(video.paused).toBe(false);

    playOrPause();
    press(100 + 50 * 3);
    expect(video.currentTime).toBeCloseTo(3);
    expect(video.paused).toBe(true);
  });

  it.each([true, false])("keeps the playhead under the mouse while dragging (playing: %s)", (playing) => {
    const { track, playheadX, video, playOrPause } = setup();
    if (playing) playOrPause();
    fireEvent.pointerDown(track, { clientX: 300, button: 0 });
    fireEvent.pointerMove(track, { clientX: 512 });
    expect(playheadX()).toBeCloseTo(512);
    expect(video.paused).toBe(true);
    fireEvent.pointerUp(track, { clientX: 512 });
    expect(video.paused).toBe(!playing);
  });

  it("goes to the end of a removed part", () => {
    const { press, video } = setup(10);
    press(100 + 10 * 25);
    expect(video.currentTime).toBeCloseTo(30);
  });

  it("toggles a detected segment without moving the playhead", () => {
    setup();
    const segment = screen.getByRole("button", { name: /^um/ });
    fireEvent.pointerDown(segment, { button: 0 });
    fireEvent.click(segment);
    expect(onToggle).toHaveBeenCalledWith("um");
    expect(onSeek).not.toHaveBeenCalled();
  });
});

describe("changing cuts", () => {
  const drag = (element: Element, from: number, to: number) => {
    fireEvent.pointerDown(element, { clientX: from, button: 0 });
    fireEvent.pointerMove(element, { clientX: to });
    fireEvent.pointerUp(element, { clientX: to });
    fireEvent.click(element);
  };
  const block = () => screen.getByRole("button", { name: /^um/ });

  // "um" is at 20-30 s. At 10 px/s a second is 10 px, and the track starts at 100.
  it.each([
    ["moves", null, 350, 400, { start: 25, end: 35 }],
    ["does not move past the start of", null, 350, 50, { start: 0, end: 10 }],
    ["changes the start of", "start", 300, 250, { start: 15, end: 30 }],
    ["changes the end of", "end", 400, 450, { start: 20, end: 35 }],
    ["does not turn around", "end", 400, 120, { start: 20, end: 20.05 }],
  ])("%s a segment by dragging", (_, edge, from, to, expected) => {
    setup(10);
    const grip = edge ? block().querySelector(`[data-edge=${edge}]`)! : block();
    drag(grip, from, to);
    expect(onCutChange).toHaveBeenCalledWith("um", expected);
    expect(onToggle).not.toHaveBeenCalled();
    expect(onSeek).not.toHaveBeenCalled();
  });

  it("makes a cut by dragging in either direction while adding cuts", () => {
    const { track, press } = setup(10);
    fireEvent.click(screen.getByRole("button", { name: "Add cut" }));
    drag(track, 600, 500);
    expect(onCutAdd).toHaveBeenCalledWith({ start: 40, end: 50 });
    expect(onSeek).not.toHaveBeenCalled();

    // A click still moves the playhead
    press(700);
    expect(onCutAdd).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenLastCalledWith(60);

    fireEvent.keyDown(document.body, { key: "Escape" });
    drag(track, 500, 600);
    expect(onCutAdd).toHaveBeenCalledTimes(1);
  });
});

describe("zooming", () => {
  it("keeps the time under the mouse in place", () => {
    const { scroller } = setup(50);
    scroller.scrollLeft = 2000;
    const timeUnderMouse = (zoom: number) => (scroller.scrollLeft + 300) / zoom;
    const before = timeUnderMouse(50);
    fireEvent.wheel(scroller, { deltaY: -100, ctrlKey: true, clientX: 400 });
    expect(timeUnderMouse(75)).toBeCloseTo(before);
  });

  it("can show the whole video", () => {
    const { track } = setup(50);
    fireEvent.click(screen.getByRole("button", { name: "Show the whole video" }));
    expect(track.style.width).toBe(`${VIEW_WIDTH}px`);
  });
});

describe("drawing", () => {
  it("chooses ruler labels that do not touch", () => {
    expect(rulerStep(500)).toBe(0.5);
    expect(rulerStep(50)).toBe(2);
    expect(rulerStep(0.7)).toBe(120);
    expect(rulerLabel(65.5, 0.5)).toBe("1:05.5");
    expect(rulerLabel(1217, 1)).toBe("20:17");
  });

  it("reads the waveform at the right time", () => {
    const peaks = Array.from({ length: 400 }, () => 0);
    peaks[300] = 255; // 1.5 s
    const waveform = { peaks, samples_per_second: 200 };
    expect(audioLevel(waveform, 1.4, 1.6).peak).toBe(1);
    expect(audioLevel(waveform, 1.4, 1.6).average).toBeCloseTo(1 / 40);
    expect(audioLevel(waveform, 1.2, 1.4).peak).toBe(0);
    expect(audioLevel(waveform, 1.5, 1.5).peak).toBe(1);
    expect(audioLevel(waveform, 5, 6)).toEqual({ peak: 0, average: 0 });
  });

  it("converts edited times back to the same place", () => {
    for (const time of [0, 19.9, 30, 30.1, 99]) {
      expect(toSourceTime(toEditedTime(time, REMOVED), REMOVED)).toBeCloseTo(time);
    }
    expect(toSourceTime(20 - 1e-9, REMOVED)).toBeCloseTo(30);
  });
});

it("shows every type of removal in its own colour, and says which is which", () => {
  const types = ["filler_word", "silence", "transcript_cut", "user_cut"] as const;
  const segments: Segment[] = types.map((type, i) => ({
    id: type, type, content: type, startTime: i * 10, endTime: i * 10 + 5, isActive: false,
  }));
  render(
    <Timeline
      duration={DURATION} currentTime={0} segments={segments} zoom={50}
      onSeek={onSeek} onScrubStart={() => {}} onScrubEnd={() => {}}
      onSegmentToggle={onToggle} onCutAdd={onCutAdd} onCutChange={onCutChange} onZoomChange={() => {}}
    />
  );
  const classes = types.map((type) => screen.getByTitle(new RegExp(`^${type === "user_cut" ? "user_cut" : type}`))).map((block) => block.className);
  expect(new Set(classes).size).toBe(4);
  expect(screen.getByLabelText("Colours").textContent).toBe("Fillers: 1Silences: 1Deleted words: 1Your cuts: 1");
});
