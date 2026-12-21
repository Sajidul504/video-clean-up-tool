import { useState } from "react";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { VideoPlayer } from "../src/components/VideoPlayer";
import { usePlaybackSource, type WorkingCopy } from "../src/hooks/usePlaybackSource";
import { getPlaybackQuality, setPlaybackQuality } from "../src/utils/playback-quality";
import { formatFrameRate, readFrameRate } from "../src/utils/frame-rate-meter";
import type { PlaybackQuality } from "../src/utils/playback-quality";

/** What get_video_metadata says about each file */
const metadata: Record<string, { fps: number; height: number; codec: string; audioCodec: string }> = {};
const invoke = jest.fn(async (command: string, args?: Record<string, unknown>) => {
  if (command === "get_video_metadata") {
    const info = metadata[args!.videoPath as string];
    if (!info) throw new Error("not found");
    return info;
  }
  if (command === "get_working_media_sources") return [];
  return undefined;
});
jest.mock("@tauri-apps/api/core", () => ({
  invoke: (command: string, args?: Record<string, unknown>) => invoke(command, args),
  convertFileSrc: (path: string) => `asset://${path}`,
}));

/** Lets a test send the events of the Rust side */
const handlers: Record<string, ((event: { payload: unknown }) => void)[]> = {};
jest.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, handler: (event: { payload: unknown }) => void) => {
    (handlers[name] ??= []).push(handler);
    return () => {
      handlers[name] = handlers[name].filter((h) => h !== handler);
    };
  },
}));
const emit = (name: string, payload: unknown) =>
  act(async () => (handlers[name] ?? []).forEach((handler) => handler({ payload })));

const COPY: WorkingCopy = {
  path: "C:/work/working/timeline_proxy.mp4",
  src: "asset://C:/work/working/timeline_proxy.mp4?v=1",
  videos: ["C:/videos/a.mp4"],
};

beforeEach(() => {
  localStorage.clear();
  invoke.mockClear();
  for (const key of Object.keys(metadata)) delete metadata[key];
  metadata[COPY.path] = { fps: 30, height: 360, codec: "h264", audioCodec: "aac" };
});

describe("playback quality setting", () => {
  it("is 360p unless Original was chosen", () => {
    expect(getPlaybackQuality()).toBe("360");
    setPlaybackQuality("original");
    expect(getPlaybackQuality()).toBe("original");
    localStorage.setItem("playbackQuality", "720");
    expect(getPlaybackQuality()).toBe("360");
  });
});

describe("what the player shows", () => {
  it("plays the 360p copy at first", async () => {
    const { result } = renderHook(() => usePlaybackSource("C:/work", COPY));
    expect(result.current.quality).toBe("360");
    expect(result.current.src).toBe(COPY.src);
    await waitFor(() => expect(result.current.frameRate).toBe(30));
    expect(result.current.copyHeight).toBe(360);
  });

  it("plays one original directly, at its own frame rate", async () => {
    metadata["C:/videos/a.mp4"] = { fps: 59.94, height: 2160, codec: "h264", audioCodec: "aac" };
    const { result } = renderHook(() => usePlaybackSource("C:/work", COPY));
    act(() => result.current.changeQuality("original"));
    await waitFor(() => expect(result.current.src).toBe("asset://C:/videos/a.mp4"));
    expect(result.current.frameRate).toBe(59.94);
    expect(invoke).not.toHaveBeenCalledWith("stitch_videos", expect.anything());
    expect(getPlaybackQuality()).toBe("original");

    act(() => result.current.changeQuality("360"));
    expect(result.current.src).toBe(COPY.src);
  });

  it("makes a copy at the original size of several videos, showing the 360p copy meanwhile", async () => {
    const copy = { ...COPY, videos: ["C:/videos/a.mp4", "C:/videos/b.mp4"] };
    const { result } = renderHook(() => usePlaybackSource("C:/work", copy));
    act(() => result.current.changeQuality("original"));
    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith("stitch_videos", {
        videoPaths: copy.videos,
        outputPath: "C:/work/working/timeline_original.mp4",
        targetResolution: null,
        playbackSize: "original",
      })
    );
    expect(result.current.src).toBe(COPY.src);
    expect(result.current.preparing).toBe(0);

    await emit("stitch-progress", { progress: 40 });
    expect(result.current.preparing).toBe(40);

    metadata["C:/work/working/timeline_original.mp4"] = { fps: 60, height: 1080, codec: "h264", audioCodec: "aac" };
    await emit("stitch-complete", {
      output_path: "C:/work/working/timeline_original.mp4",
      sources: copy.videos.map((path) => ({ path })),
    });
    await waitFor(() => expect(result.current.src).toMatch(/^asset:\/\/C:\/work\/working\/timeline_original\.mp4\?v=/));
    expect(result.current.preparing).toBeNull();
    expect(result.current.frameRate).toBe(60);
  });

  it("goes back to 360p when the copy cannot be made", async () => {
    const copy = { ...COPY, videos: ["C:/videos/a.mp4", "C:/videos/b.mp4"] };
    const { result } = renderHook(() => usePlaybackSource("C:/work", copy));
    act(() => result.current.changeQuality("original"));
    await waitFor(() => expect(result.current.preparing).toBe(0));
    await emit("stitch-error", "no space left");
    expect(result.current.quality).toBe("360");
    expect(result.current.preparing).toBeNull();
    expect(result.current.src).toBe(COPY.src);
  });
});

/** The player as App uses it, with the quality menu */
function Player({ onQuality }: { onQuality: (quality: PlaybackQuality) => void }) {
  const [quality, setQuality] = useState<PlaybackQuality>("360");
  const [playing, setPlaying] = useState(false);
  return (
    <VideoPlayer
      videoSrc="video.mp4"
      duration={10}
      currentTime={0}
      isPlaying={playing}
      playbackSpeed={1}
      frameRate={30}
      quality={quality}
      onQualityChange={(next) => {
        setQuality(next);
        onQuality(next);
      }}
      onTimeUpdate={() => {}}
      onPlayPause={setPlaying}
      onSeek={() => {}}
      onSpeedChange={() => {}}
    />
  );
}

describe("player", () => {
  beforeAll(() => {
    HTMLMediaElement.prototype.load = () => {};
    jest.spyOn(console, "log").mockImplementation(() => {});
  });

  it("switches the quality from its menu", () => {
    const onQuality = jest.fn();
    render(<Player onQuality={onQuality} />);
    const menu = screen.getByRole("combobox", { name: "Playback quality" });
    expect(menu).toHaveValue("360");
    expect(screen.getByRole("option", { name: "360p" })).toBeInTheDocument();
    fireEvent.change(menu, { target: { value: "original" } });
    expect(onQuality).toHaveBeenCalledWith("original");
    expect(menu).toHaveValue("original");
  });

  it("starts a new file where the last one was", () => {
    const { container, rerender } = render(
      <VideoPlayer videoSrc="a.mp4" duration={10} currentTime={4} isPlaying={false} playbackSpeed={1.5}
        onTimeUpdate={() => {}} onPlayPause={() => {}} onSeek={() => {}} onSpeedChange={() => {}} />
    );
    const video = container.querySelector("video")!;
    Object.defineProperty(video, "paused", { get: () => true });
    Object.defineProperty(video, "duration", { get: () => 10 });
    rerender(
      <VideoPlayer videoSrc="b.mp4" duration={10} currentTime={4} isPlaying={false} playbackSpeed={1.5}
        onTimeUpdate={() => {}} onPlayPause={() => {}} onSeek={() => {}} onSpeedChange={() => {}} />
    );
    video.currentTime = 0; // A new file starts at 0
    fireEvent(video, new Event("loadedmetadata"));
    expect(video.currentTime).toBe(4);
    expect(video.defaultPlaybackRate).toBe(1.5);
  });
});

describe("frame rate counter", () => {
  /** Shows pictures to the player: `perSecond` of them for `seconds` */
  function playFrames(video: HTMLVideoElement, perSecond: number, seconds: number, dropped = 0) {
    let callback: VideoFrameCallbackRequestCallback | null = null;
    let shown = 0;
    video.requestVideoFrameCallback = (cb) => {
      callback = cb;
      return 1;
    };
    video.cancelVideoFrameCallback = () => {};
    video.getVideoPlaybackQuality = () => ({ droppedVideoFrames: dropped, totalVideoFrames: shown } as VideoPlaybackQuality);
    return () => {
      for (let i = 0; i <= perSecond * seconds; i++) {
        const now = (i * 1000) / perSecond;
        act(() => callback!(now, { presentedFrames: shown++ } as VideoFrameCallbackMetadata));
      }
    };
  }

  function renderPlaying() {
    const result = render(<Player onQuality={() => {}} />);
    return { ...result, video: result.container.querySelector("video")! };
  }

  it("shows the frame rate of the video while paused", () => {
    renderPlaying();
    const meter = screen.getByRole("status");
    expect(meter).toHaveTextContent("30 fps");
    expect(meter).toHaveAttribute("data-state", "idle");
  });

  it("is green while the computer keeps up", () => {
    const { video } = renderPlaying();
    const run = playFrames(video, 30, 1);
    Object.defineProperty(video, "paused", { get: () => false, configurable: true });
    video.play = async () => {};
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    run();
    const meter = screen.getByRole("status");
    expect(meter).toHaveAttribute("data-state", "smooth");
    expect(meter).toHaveTextContent("30 fps");
  });

  it("is red when it lags", () => {
    const { video } = renderPlaying();
    const run = playFrames(video, 18, 1);
    video.play = async () => {};
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    run();
    const meter = screen.getByRole("status");
    expect(meter).toHaveAttribute("data-state", "lagging");
    expect(meter).toHaveTextContent("18 fps");
  });

  it("reads the rate between two moments", () => {
    const at = (time: number, shown: number, dropped = 0) => ({ time, shown, dropped });
    expect(readFrameRate(at(0, 0), at(500, 15), 30)).toEqual({ fps: 30, smooth: true });
    expect(readFrameRate(at(0, 0), at(500, 12), 30)!.smooth).toBe(false);
    // Pictures dropped on the way
    expect(readFrameRate(at(0, 0), at(1000, 30, 6), 30)!.smooth).toBe(false);
    // A 120 fps video on a 60 Hz screen
    expect(readFrameRate(at(0, 0), at(1000, 60), 120)!.smooth).toBe(true);
    expect(readFrameRate(at(0, 0), at(0, 0), 30)).toBeNull();
    expect(formatFrameRate(29.97)).toBe("29.97");
    expect(formatFrameRate(30)).toBe("30");
    expect(formatFrameRate(23.976)).toBe("23.98");
  });
});
