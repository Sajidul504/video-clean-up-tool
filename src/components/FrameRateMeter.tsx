/**
 * The frame rate of playback, with a light: green while the player keeps up with the
 * video, red when the computer cannot. When paused it shows the rate of the video.
 *
 * It counts the pictures the player really shows (requestVideoFrameCallback) and
 * changes twice a second. Only this small part of the window is drawn again for that.
 */

import { useEffect, useState, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { formatFrameRate, readFrameRate, type FrameRateReading, type FrameSample } from "@utils/frame-rate-meter";

/** How often the reading changes */
const WINDOW_MS = 500;

interface FrameRateMeterProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  playing: boolean;
  /** Pictures a second of the video */
  frameRate: number;
  playbackSpeed: number;
}

export function FrameRateMeter({ videoRef, playing, frameRate, playbackSpeed }: FrameRateMeterProps) {
  const [reading, setReading] = useState<FrameRateReading | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    setReading(null);
    if (!playing || !video || typeof video.requestVideoFrameCallback !== "function") return;

    const sample = (time: number, shown: number): FrameSample => ({
      time,
      shown,
      dropped: video.getVideoPlaybackQuality?.().droppedVideoFrames ?? 0,
    });
    let start: FrameSample | null = null;
    let handle = 0;
    const onFrame = (now: number, metadata: VideoFrameCallbackMetadata) => {
      handle = video.requestVideoFrameCallback(onFrame);
      const current = sample(now, metadata.presentedFrames);
      if (!start) {
        start = current;
      } else if (now - start.time >= WINDOW_MS) {
        const next = readFrameRate(start, current, frameRate * playbackSpeed);
        if (next) setReading(next);
        start = current;
      }
    };
    handle = video.requestVideoFrameCallback(onFrame);
    return () => video.cancelVideoFrameCallback(handle);
  }, [videoRef, playing, frameRate, playbackSpeed]);

  const fps = reading ? reading.fps : frameRate;
  const state = !reading ? "idle" : reading.smooth ? "smooth" : "lagging";
  const label =
    state === "idle"
      ? `Video frame rate: ${formatFrameRate(frameRate)} fps`
      : state === "smooth"
        ? `Playing in real time at ${Math.round(fps)} fps`
        : `Playback is lagging: ${Math.round(fps)} of ${formatFrameRate(Math.min(frameRate * playbackSpeed, 60))} fps`;

  return (
    <div
      className="flex items-center gap-1.5 rounded px-1.5 py-1 text-xs font-mono tabular-nums text-white"
      title={label}
      aria-label={label}
      role="status"
      data-state={state}
    >
      <span
        className={cn(
          "h-2 w-2 shrink-0 rounded-full",
          state === "idle" && "bg-white/40",
          state === "smooth" && "bg-emerald-500",
          state === "lagging" && "bg-red-500"
        )}
      />
      <span className="min-w-[2.75rem]">{reading ? Math.round(fps) : formatFrameRate(fps)} fps</span>
    </div>
  );
}
