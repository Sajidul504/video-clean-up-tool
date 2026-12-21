import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { VideoPlayer } from "../src/components/VideoPlayer";

const DURATION = 10;
const REMOVED = [{ start: 8, end: 10 }];

/** Keeps the state that App keeps for the player */
function Player() {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  return (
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
    frame(0);
    expect(video.currentTime).toBe(7.9);
    video.currentTime = 7.98;
    frame(0);
    expect(video.currentTime).toBe(10);
    raf.mockRestore();
  });
});
