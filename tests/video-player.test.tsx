import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { VideoPlayer } from "../src/components/VideoPlayer";
import { playbackClock } from "../src/utils/playback-clock";

const DURATION = 10;
const REMOVED = [{ start: 8, end: 10 }];

/** Keeps the state that App keeps for the player */
function Player({ removed = REMOVED }: { removed?: Array<{ start: number; end: number }> }) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [seeks, setSeeks] = useState(0);
  return (
    <VideoPlayer
      videoSrc="video.mp4"
      duration={DURATION}
      currentTime={time}
      isPlaying={playing}
      playbackSpeed={1}
      removedSegments={removed}
      seekCount={seeks}
      onTimeUpdate={setTime}
      onPlayPause={setPlaying}
      onSeek={(t) => {
        setTime(t);
        setSeeks((n) => n + 1);
      }}
      onSpeedChange={() => {}}
    />
  );
}

/** jsdom does not play media, so act like a browser does */
function setupVideo(container: HTMLElement) {
  const video = container.querySelector("video")!;
  let paused = true;
  Object.defineProperty(video, "paused", { get: () => paused });
  Object.defineProperty(video, "readyState", { get: () => 4 });
  Object.defineProperty(video, "ended", { get: () => video.currentTime >= DURATION });
  const play = jest.fn(async () => {
    if (video.ended) video.currentTime = 0;
    paused = false;
  });
  video.play = play;
  video.pause = () => {
    paused = true;
  };
  // The app can react to the last "timeupdate" before "ended" arrives
  const reachEnd = () => {
    paused = true;
    video.currentTime = DURATION;
    fireEvent(video, new Event("timeupdate"));
    fireEvent(video, new Event("canplay"));
    fireEvent(video, new Event("ended"));
  };
  return { video, play, reachEnd };
}

beforeAll(() => {
  HTMLMediaElement.prototype.load = () => {};
  jest.spyOn(console, "log").mockImplementation(() => {});
});

describe("VideoPlayer at the end of the video", () => {
  it("stops instead of starting over", () => {
    const { container } = render(<Player />);
    const { video, play, reachEnd } = setupVideo(container);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();

    play.mockClear();
    reachEnd();
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    expect(play).not.toHaveBeenCalled();
    expect(video.currentTime).toBe(DURATION);
    expect(video.paused).toBe(true);
    expect(screen.getByText("00:08 / 00:08")).toBeInTheDocument();
  });

  it("plays from the start when play is pressed again", () => {
    const { container } = render(<Player />);
    const { video, play, reachEnd } = setupVideo(container);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    reachEnd();

    play.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(video.currentTime).toBe(0);
    expect(play).toHaveBeenCalled();
    expect(screen.getByText("00:00 / 00:08")).toBeInTheDocument();
  });
});

describe("space bar", () => {
  const space = (target: Element, init = {}) => fireEvent.keyDown(target, { key: " ", code: "Space", ...init });

  it("plays and pauses wherever the last click was", () => {
    const onClick = jest.fn();
    const { container } = render(<><button onClick={onClick}>Other</button><Player /></>);
    const { video } = setupVideo(container);

    // false: the browser's own action for the key is stopped
    expect(space(document.body)).toBe(false);
    expect(video.paused).toBe(false);
    expect(space(screen.getByText("Other"))).toBe(false);
    expect(video.paused).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
    space(container.querySelector("video")!);
    expect(video.paused).toBe(false);
  });

  it("pauses where the video is, not at the last reported time", () => {
    const { container } = render(<Player />);
    const { video } = setupVideo(container);
    space(document.body);
    video.currentTime = 3;
    fireEvent(video, new Event("timeupdate"));
    video.currentTime = 3.24;
    space(document.body);
    expect(video.paused).toBe(true);
    expect(video.currentTime).toBe(3.24);
  });

  it("switches once while the key is held down", () => {
    const { container } = render(<Player />);
    const { video } = setupVideo(container);
    space(document.body);
    space(document.body, { repeat: true });
    space(document.body, { repeat: true });
    expect(video.paused).toBe(false);
  });

  it("types a space in text fields and is left alone in dialogs", () => {
    const { container } = render(
      <>
        <input aria-label="name" />
        <textarea aria-label="notes" />
        <Player />
      </>
    );
    const { video } = setupVideo(container);
    expect(space(screen.getByLabelText("name"))).toBe(true);
    expect(space(screen.getByLabelText("notes"))).toBe(true);
    const dialog = document.body.appendChild(document.createElement("div"));
    dialog.setAttribute("role", "dialog");
    expect(space(document.body)).toBe(true);
    dialog.remove();
    expect(video.paused).toBe(true);
  });
});

describe("volume", () => {
  beforeEach(() => localStorage.clear());
  const slider = () => screen.getByLabelText<HTMLInputElement>("Volume");

  it("changes how loud the video is, and is remembered", () => {
    const { container, unmount } = render(<Player />);
    fireEvent.change(slider(), { target: { value: "0.3" } });
    expect(container.querySelector("video")!.volume).toBe(0.3);
    unmount();
    const again = render(<Player />);
    expect(again.container.querySelector("video")!.volume).toBe(0.3);
    expect(slider().value).toBe("0.3");
  });

  it("mutes and comes back at the same volume", () => {
    const { container } = render(<Player />);
    const video = container.querySelector("video")!;
    fireEvent.change(slider(), { target: { value: "0.7" } });
    fireEvent.click(screen.getByLabelText("Mute"));
    expect(video.muted).toBe(true);
    expect(slider().value).toBe("0");
    fireEvent.click(screen.getByLabelText("Turn sound on"));
    expect(video.muted).toBe(false);
    expect(video.volume).toBe(0.7);
  });
});

describe("VideoPlayer at a removed segment", () => {
  it("jumps just before it starts, so nothing of it is heard", () => {
    let frame: FrameRequestCallback = () => {};
    const raf = jest.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frame = callback;
      return 1;
    });
    const { container } = render(<Player />);
    const { video } = setupVideo(container);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));

    video.currentTime = 7.9;
    act(() => frame(0));
    expect(video.currentTime).toBe(7.9);
    video.currentTime = 7.98;
    act(() => frame(0));
    expect(video.currentTime).toBe(10);
    raf.mockRestore();
  });
});

describe("while the video plays", () => {
  it("pauses at once, before the app is drawn again", () => {
    const onTimeUpdate = jest.fn();
    const onPlayPause = jest.fn();
    // The app has not been drawn since playing started
    const { container } = render(
      <VideoPlayer
        videoSrc="video.mp4"
        duration={DURATION}
        currentTime={1}
        isPlaying={true}
        playbackSpeed={1}
        removedSegments={REMOVED}
        onTimeUpdate={onTimeUpdate}
        onPlayPause={onPlayPause}
        onSeek={() => {}}
        onSpeedChange={() => {}}
      />
    );
    const { video } = setupVideo(container);
    act(() => void video.play());
    video.currentTime = 4.5;
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(video.paused).toBe(true);
    expect(onTimeUpdate).toHaveBeenCalledWith(4.5);
    expect(onPlayPause).toHaveBeenCalledWith(false);
  });

  it("shows the time of the video without the app being drawn again", () => {
    render(<Player />);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    act(() => playbackClock.publish({ source: 3.4, edited: 3.4 }));
    expect(screen.getByText("00:03 / 00:08")).toBeInTheDocument();
  });

  it("goes to a time the app already has: the video has moved on since", () => {
    const props = {
      videoSrc: "video.mp4", duration: DURATION, currentTime: 2, isPlaying: true, playbackSpeed: 1 as const,
      removedSegments: REMOVED, onTimeUpdate: () => {}, onPlayPause: () => {}, onSeek: () => {}, onSpeedChange: () => {},
    };
    const { container, rerender } = render(<VideoPlayer {...props} seekCount={0} />);
    const { video } = setupVideo(container);
    video.currentTime = 6;
    rerender(<VideoPlayer {...props} seekCount={1} />);
    expect(video.currentTime).toBe(2);
  });
});

describe("arrow keys", () => {
  const key = (target: Element, name: string, init = {}) => fireEvent.keyDown(target, { key: name, ...init });
  const frame = (n: number) => (n + 0.5) / 30;

  it("step one picture at a time, wherever the last click was", () => {
    const { container } = render(<Player />);
    const { video } = setupVideo(container);
    video.currentTime = 5; // picture 150
    // false: the page does not scroll
    expect(key(document.body, "ArrowRight")).toBe(false);
    expect(video.currentTime).toBeCloseTo(frame(151));
    key(document.body, "ArrowLeft");
    key(screen.getByRole("button", { name: "Play" }), "ArrowLeft");
    expect(video.currentTime).toBeCloseTo(frame(149));
    // The seek bar of the player too
    key(screen.getByLabelText("Seek"), "ArrowLeft");
    expect(video.currentTime).toBeCloseTo(frame(148));
    expect(video.paused).toBe(true);
  });

  it("do nothing while the video plays: only the space bar and the button pause it", () => {
    const { container } = render(<Player />);
    const { video } = setupVideo(container);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    video.currentTime = 5;
    for (const arrow of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
      expect(key(document.body, arrow)).toBe(true);
    }
    expect(video.paused).toBe(false);
    expect(video.currentTime).toBe(5);
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  it("up and down go to the next and the previous cut, just before it", () => {
    const cuts = [{ start: 2, end: 3 }, { start: 5, end: 6 }];
    const { container } = render(<Player removed={cuts} />);
    const { video } = setupVideo(container);
    video.currentTime = 0.5;
    key(document.body, "ArrowUp");
    expect(video.currentTime).toBeCloseTo(2 - 0.5 / 30);
    key(document.body, "ArrowUp");
    expect(video.currentTime).toBeCloseTo(5 - 0.5 / 30);
    // No cut after the last one
    key(document.body, "ArrowUp");
    expect(video.currentTime).toBeCloseTo(5 - 0.5 / 30);
    key(document.body, "ArrowDown");
    expect(video.currentTime).toBeCloseTo(2 - 0.5 / 30);
    // The edited video is 1 s shorter before the second cut
    key(document.body, "ArrowUp");
    expect(screen.getByText("00:03 / 00:08")).toBeInTheDocument();
  });

  it("pass over removed parts", () => {
    const { container } = render(<Player />);
    const { video } = setupVideo(container);
    video.currentTime = frame(239); // 7.98, the last picture before 8-10 s
    key(document.body, "ArrowRight");
    expect(video.currentTime).toBe(10);
    key(document.body, "ArrowLeft");
    expect(video.currentTime).toBeCloseTo(frame(239));
  });

  it("leave sliders and text fields alone", () => {
    const { container } = render(<><input type="range" aria-label="Other slider" /><input aria-label="Name" /><Player /></>);
    const { video } = setupVideo(container);
    video.currentTime = 5;
    key(screen.getByLabelText("Other slider"), "ArrowRight");
    key(screen.getByLabelText("Name"), "ArrowRight");
    key(screen.getByLabelText("Volume"), "ArrowRight");
    expect(video.currentTime).toBe(5);
  });
});
