/**
 * Simple VideoPlayer component for single video playback
 * Uses the combined working media file - no clip switching, no transitions
 */

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Play, Pause, Volume1, Volume2, VolumeX, Maximize, Loader2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTime } from "@utils/time-formatter";
import { toEditedTime, toSourceTime } from "@utils/edit-ranges";
import { isPlayShortcut, videoArrow } from "@utils/play-shortcut";
import { playbackClock } from "@utils/playback-clock";
import { useVolume } from "../hooks/useVolume";
import { LiveTime } from "./LiveTime";
import { FrameRateMeter } from "./FrameRateMeter";
import type { PlaybackQuality } from "@utils/playback-quality";

/** Seeking can land this much before the requested time */
const SEEK_TOLERANCE = 0.02;
/**
 * Seconds before a removed segment at which the player jumps over it. A jump takes
 * effect about this much later, and the sound goes on until then.
 */
const JUMP_AHEAD = 0.03;
/** Closer to the end than this counts as finished */
const END_TOLERANCE = 0.1;
/** Pictures a second of the 360p copy: PROXY_FPS in video_stitcher.rs */
const PROXY_FRAME_RATE = 30;

interface VideoPlayerProps {
  videoSrc: string;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  playbackSpeed: 0.5 | 1.0 | 1.5 | 2.0;
  removedSegments?: Array<{ start: number; end: number }>;
  /**
   * Changes with every seek. The app keeps its time while the video plays, so a seek
   * can be to the time it already has, and the video must still go there.
   */
  seekCount?: number;
  /** Pictures a second of the video, for stepping one at a time with the arrow keys */
  frameRate?: number;
  /** What the player shows: the 360p copy or the original quality. No menu without it. */
  quality?: PlaybackQuality;
  onQualityChange?: (quality: PlaybackQuality) => void;
  /** Height of the working copy, for the menu: normally 360 */
  copyHeight?: number;
  /** Percent done while the original quality is being prepared */
  preparingOriginal?: number | null;
  /**
   * Where the video stopped: paused, ended or restarted. While it plays, the time goes
   * to the playback clock instead, so that the app is not drawn again four times a second.
   */
  onTimeUpdate: (time: number) => void;
  /** Called for every picture during playback with the position in the unedited video */
  onFrame?: (sourceTime: number) => void;
  onPlayPause: (playing: boolean) => void;
  onSeek: (time: number) => void;
  onSpeedChange: (speed: 0.5 | 1.0 | 1.5 | 2.0) => void;
}

export function VideoPlayer({
  videoSrc,
  duration,
  currentTime,
  isPlaying,
  playbackSpeed,
  removedSegments = [],
  seekCount,
  frameRate = PROXY_FRAME_RATE,
  quality,
  onQualityChange,
  copyHeight,
  preparingOriginal = null,
  onTimeUpdate,
  onFrame,
  onPlayPause,
  onSeek,
  onSpeedChange,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playIntentRef = useRef(false);
  const currentTimeRef = useRef(currentTime);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onSeekRef = useRef(onSeek);
  const onFrameRef = useRef(onFrame);
  // The last time that came from the video itself. Any other time is a seek.
  const reportedTimeRef = useRef(currentTime);
  const seekCountRef = useRef(seekCount);
  // A step waits until the app shows it, so that a held arrow key stops where it is let go
  const stepPendingRef = useRef(false);
  // Where the picture is, in the unedited video. A new file (another playback quality)
  // starts here, also when it is switched during playback.
  const placeRef = useRef(0);
  const scrubberContainerRef = useRef<HTMLDivElement>(null);

  const { level: volume, setLevel: setVolume, toggleMute } = useVolume(videoRef, videoSrc);
  const VolumeIcon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [videoDuration, setVideoDuration] = useState(0);

  // Sync refs with props
  useEffect(() => {
    currentTimeRef.current = currentTime;
    onTimeUpdateRef.current = onTimeUpdate;
  }, [currentTime, onTimeUpdate]);
  useEffect(() => {
    onSeekRef.current = onSeek;
    onFrameRef.current = onFrame;
  }, [onSeek, onFrame]);

  // Effective duration (excluding removed segments)
  const effectiveDuration = useMemo(() => {
    let removedDuration = 0;
    for (const seg of removedSegments) {
      removedDuration += seg.end - seg.start;
    }
    return Math.max(0, duration - removedDuration);
  }, [duration, removedSegments]);

  const formattedDuration = formatTime(effectiveDuration);

  /** Tells the app where the video is now */
  const report = useCallback((time: number) => {
    reportedTimeRef.current = time;
    onTimeUpdateRef.current(time);
  }, []);

  /** Where the video is, also while it plays: the app only knows where it started */
  const liveTime = useCallback(() => {
    const video = videoRef.current;
    return video ? toEditedTime(video.currentTime, removedSegments) : currentTimeRef.current;
  }, [removedSegments]);

  // Starts and stops the video at once, not after the app has been drawn again: on a
  // slow or battery-saving computer that takes a noticeable moment
  const togglePlayPause = useCallback(() => {
    // Not the isPlaying of the last drawing, which can be a press behind
    const shouldPlay = !playIntentRef.current;
    playIntentRef.current = shouldPlay;
    const video = videoRef.current;
    if (video && !shouldPlay) {
      video.pause();
      report(liveTime());
    } else if (video && (video.ended || currentTime >= effectiveDuration - END_TOLERANCE)) {
      // Finished: play it again from the start
      video.currentTime = 0;
      report(0);
    }
    if (shouldPlay && video?.paused && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      video.play().catch(() => {});
    }
    onPlayPause(shouldPlay);
  }, [currentTime, effectiveDuration, liveTime, report, onPlayPause]);

  // Handle seek
  const handleSeek = useCallback((newTime: number) => {
    onSeek(newTime);
  }, [onSeek]);

  /** Shows a time of the working video at once, not after the app has been drawn again */
  const goTo = useCallback((sourceTime: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = sourceTime;
    stepPendingRef.current = true;
    onSeek(toEditedTime(sourceTime, removedSegments));
  }, [removedSegments, onSeek]);

  /** One picture forward or back, to find a place exactly */
  const stepFrame = useCallback((direction: 1 | -1) => {
    const video = videoRef.current;
    if (!video) return;
    const frame = Math.floor(video.currentTime * frameRate + 1e-6) + direction;
    // The middle of the picture, so that rounding cannot show the one next to it
    let target = Math.min(duration, Math.max(0, (frame + 0.5) / frameRate));
    // Removed parts are passed over, as in playback
    const removed = removedSegments.find((seg) => target >= seg.start && target < seg.end);
    if (removed) {
      target = direction > 0 ? removed.end : Math.max(0, removed.start - 0.5 / frameRate);
    }
    goTo(target);
  }, [duration, frameRate, removedSegments, goTo]);

  /**
   * The next or the previous cut. It stops on the last picture before the cut, so that
   * playing from there shows how the cut looks and sounds.
   */
  const jumpToCut = useCallback((direction: 1 | -1) => {
    const video = videoRef.current;
    if (!video) return;
    const now = video.currentTime;
    const stops = removedSegments.map((seg) => Math.max(0, seg.start - 0.5 / frameRate));
    const stop = direction > 0
      ? stops.find((time) => time > now + 0.001)
      : stops.filter((time) => time < now - 0.001).pop();
    if (stop !== undefined) goTo(stop);
  }, [frameRate, removedSegments, goTo]);

  // Handle speed change
  const handleSpeedChange = useCallback((speed: number) => {
    onSpeedChange(speed as 0.5 | 1.0 | 1.5 | 2.0);
    (document.activeElement as HTMLElement)?.blur();
  }, [onSpeedChange]);

  // The space bar plays and pauses, wherever the last click was
  useEffect(() => {
    if (!videoSrc) return;
    const handleSpace = (e: KeyboardEvent) => {
      if (!isPlayShortcut(e)) return;
      // Also keeps the last clicked button from being pressed again
      e.preventDefault();
      if (!e.repeat) togglePlayPause();
    };
    window.addEventListener("keydown", handleSpace);
    return () => window.removeEventListener("keydown", handleSpace);
  }, [videoSrc, togglePlayPause]);

  // The arrow keys move through a paused video, also wherever the last click was. While
  // it plays they do nothing: only the space bar and the pause button stop it.
  useEffect(() => {
    if (!videoSrc) return;
    const handleArrow = (e: KeyboardEvent) => {
      const arrow = videoArrow(e);
      if (!arrow || playIntentRef.current) return;
      e.preventDefault();
      if (e.repeat && stepPendingRef.current) return;
      if (arrow === "ArrowLeft") stepFrame(-1);
      else if (arrow === "ArrowRight") stepFrame(1);
      else jumpToCut(arrow === "ArrowUp" ? 1 : -1);
    };
    window.addEventListener("keydown", handleArrow);
    return () => window.removeEventListener("keydown", handleArrow);
  }, [videoSrc, stepFrame, jumpToCut]);

  // Set loading state when video source changes
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (videoSrc) {
      setIsLoading(true);
      setHasError(false);
      console.log('[VideoPlayer] Video source changed:', videoSrc);
      // Force reload the video
      video.load();
    }
  }, [videoSrc]);

  // Sync video element with props (separate from videoSrc changes)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    stepPendingRef.current = false;

    // Convert effective time to original time for video seeking
    // (currentTime is effective time with deletions removed, video needs original time)
    const originalTime = toSourceTime(currentTime, removedSegments);

    // Go to a new time, also during playback. Without a seek, only correct the
    // position of a paused video, which changes when something is cut or restored.
    // A video that is being paused now stays where it is: while it played, the app kept
    // the time at which it started.
    const isSeek = currentTime !== reportedTimeRef.current || seekCount !== seekCountRef.current;
    reportedTimeRef.current = currentTime;
    seekCountRef.current = seekCount;
    const distance = Math.abs(video.currentTime - originalTime);
    if (isSeek ? distance > 0.001 : !isPlaying && video.paused && distance > 0.1) {
      video.currentTime = originalTime;
      placeRef.current = originalTime;
    }

    // Sync play state
    playIntentRef.current = isPlaying;

    // A video that just ended is paused before its "ended" event arrives.
    // Playing it then would start it over.
    if (
      isPlaying &&
      video.paused &&
      !video.ended &&
      video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
    ) {
      video.play().catch(() => {});
    } else if (!isPlaying && !video.paused) {
      video.pause();
    }

    // Update playback speed. A new file starts at the default speed: that is this one too.
    video.playbackRate = playbackSpeed;
    video.defaultPlaybackRate = playbackSpeed;
  }, [currentTime, isPlaying, playbackSpeed, removedSegments, seekCount]);

  // The time where the video stopped. While it plays, the frame loop below tells the
  // playback clock instead.
  const handleTimeUpdate = useCallback(() => {
    const video = videoRef.current;
    // A file that is only starting to load is at 0, which is not where the picture is
    if (!video?.paused || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
    placeRef.current = video.currentTime;
    const time = liveTime();
    if (Math.abs(time - currentTimeRef.current) > 0.01) report(time);
  }, [liveTime, report]);

  // While playing, skip removed segments, and move the scrubber and everything that
  // follows the playback clock on every frame. "timeupdate" events come only about 4
  // times per second, which would let the start of each removed segment be heard.
  useEffect(() => {
    if (!isPlaying) return;

    let rafId = 0;
    const update = () => {
      rafId = requestAnimationFrame(update);
      const video = videoRef.current;
      if (!video) return;

      // A new file is loading (another playback quality): it is at 0 until it is ready
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      const time = video.currentTime;
      const editedTime = toEditedTime(time, removedSegments);
      if (!video.seeking && !video.ended) {
        placeRef.current = time;
        const removed = removedSegments.find(
          (seg) =>
            time >= seg.start - JUMP_AHEAD * video.playbackRate && time < seg.end - SEEK_TOLERANCE
        );
        if (removed) {
          video.currentTime = removed.end;
        } else {
          onFrameRef.current?.(time);
          playbackClock.publish({ source: time, edited: editedTime });
        }
      }

      const pct = effectiveDuration > 0 ? (editedTime / effectiveDuration) * 100 : 0;
      scrubberContainerRef.current?.style.setProperty("--scrubber-pos", `${pct}%`);
    };
    rafId = requestAnimationFrame(update);

    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, effectiveDuration, removedSegments]);

  // Handle video events
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleLoadedMetadata = () => {
      console.log('[VideoPlayer] Loaded metadata:', {
        duration: video.duration,
        readyState: video.readyState,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
      });
      if (video.duration && video.duration > 0) {
        setVideoDuration(video.duration);
      }
      setIsLoading(false);
      // Where the last file was; a small value at the start makes the first picture show
      video.currentTime = Math.min(Math.max(0.01, placeRef.current), video.duration || Infinity);
      if (playIntentRef.current && video.paused && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        video.play().catch(() => {});
      }
    };

    const handleError = (e: Event) => {
      console.error('[VideoPlayer] Video error:', {
        error: (e.target as HTMLVideoElement).error,
        src: video.src,
        networkState: video.networkState,
        readyState: video.readyState,
      });
      setHasError(true);
      setIsLoading(false);
    };

    const handleCanPlay = () => {
      console.log('[VideoPlayer] Can play');
      if (playIntentRef.current && video.paused && !video.ended && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        video.play().catch(() => {});
      }
    };

    // Without this the app still wants to play, and starts the video over
    const handleEnded = () => {
      playIntentRef.current = false;
      onPlayPause(false);
    };

    const handleLoadStart = () => {
      console.log('[VideoPlayer] Load started:', video.src);
    };

    video.addEventListener("loadedmetadata", handleLoadedMetadata);
    video.addEventListener("canplay", handleCanPlay);
    video.addEventListener("error", handleError);
    video.addEventListener("timeupdate", handleTimeUpdate);
    video.addEventListener("pause", handleTimeUpdate);
    video.addEventListener("ended", handleEnded);
    video.addEventListener("loadstart", handleLoadStart);

    return () => {
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeEventListener("canplay", handleCanPlay);
      video.removeEventListener("error", handleError);
      video.removeEventListener("timeupdate", handleTimeUpdate);
      video.removeEventListener("pause", handleTimeUpdate);
      video.removeEventListener("ended", handleEnded);
      video.removeEventListener("loadstart", handleLoadStart);
    };
  }, [handleTimeUpdate, onPlayPause]);

  // Scrubber position for non-playing state
  useEffect(() => {
    if (!isPlaying && scrubberContainerRef.current) {
      const scrubberPos = effectiveDuration > 0 ? (currentTime / effectiveDuration) * 100 : 0;
      scrubberContainerRef.current.style.setProperty("--scrubber-pos", `${scrubberPos}%`);
    }
  }, [currentTime, effectiveDuration, isPlaying]);

  // Don't render if no video
  if (!videoSrc) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-8">
        <p className="text-zinc-400">No video to play</p>
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-full bg-black flex flex-col"
      onMouseEnter={() => setShowControls(true)}
      onMouseLeave={() => setShowControls(false)}
      tabIndex={0}
    >
      {/* Video Element */}
      <video
        ref={videoRef}
        src={videoSrc}
        className="w-full h-full object-contain"
        preload="auto"
        playsInline
      />

      {/* Loading Spinner */}
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/50 pointer-events-none">
          <Loader2 className="w-12 h-12 text-primary animate-spin" />
        </div>
      )}

      {/* Error State */}
      {hasError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80">
          <AlertCircle className="w-12 h-12 text-destructive mb-3" />
          <p className="text-white">Failed to load video</p>
        </div>
      )}

      {/* Video Controls */}
      <div
        className={cn(
          "absolute bottom-0 left-0 right-0 flex items-center gap-2 p-3",
          "bg-gradient-to-t from-black/90 to-transparent",
          "transition-opacity duration-200 pointer-events-auto",
          showControls || isPlaying ? "opacity-100" : "opacity-0"
        )}
      >
        {/* Play/Pause */}
        <button
          onClick={togglePlayPause}
          title={isPlaying ? "Pause (Space)" : "Play (Space)"}
          className="flex items-center justify-center w-10 h-10 bg-white text-black rounded-lg hover:bg-white/90 transition-colors"
          aria-label={isPlaying ? "Pause" : "Play"}
          type="button"
        >
          {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
        </button>

        {/* Scrubber */}
        <div
          ref={scrubberContainerRef}
          className="flex-1 h-4 flex items-center cursor-pointer group relative"
          style={{ "--scrubber-pos": "0%" } as React.CSSProperties}
        >
          <input
            type="range"
            min={0}
            max={effectiveDuration}
            step={0.1}
            value={currentTime}
            onChange={(e) => handleSeek(parseFloat(e.target.value))}
            className="absolute inset-0 opacity-0 cursor-pointer z-30"
            aria-label="Seek"
            // The arrow keys move through the video here too
            data-video-arrows
          />
          <div className="w-full h-1 bg-white/20 rounded-full overflow-hidden relative">
            <div
              className="h-full bg-white/40"
              style={{ width: `${(videoDuration > 0 ? (videoDuration / duration) * 100 : 0)}%` }}
            />
            <div
              className="absolute top-1/2 left-0 h-1 bg-primary"
              style={{ width: "var(--scrubber-pos)", transform: "translateY(-50%)" }}
            />
          </div>
          <div
            className={cn(
              "absolute top-1/2 h-3 w-3 bg-primary border-2 border-white rounded-full shadow-lg transition-opacity pointer-events-none",
              showControls || isPlaying ? "opacity-100" : "opacity-0"
            )}
            style={{ left: "var(--scrubber-pos)", transform: "translate(-50%, -50%)" }}
          />
        </div>

        {/* Time Display */}
        <div className="text-xs text-white font-mono tabular-nums min-w-[5.5rem] text-center">
          <LiveTime time={currentTime} scale="edited" /> / {formattedDuration}
        </div>

        {/* Frame rate, green while playback keeps up and red when it lags */}
        <FrameRateMeter
          videoRef={videoRef}
          playing={isPlaying}
          frameRate={frameRate}
          playbackSpeed={playbackSpeed}
        />

        {/* Playback quality */}
        {quality && onQualityChange && (
          <select
            value={quality}
            onChange={(e) => onQualityChange(e.target.value as PlaybackQuality)}
            className="px-2 py-1 bg-black/50 border border-white/20 rounded text-white text-xs cursor-pointer hover:bg-black/70"
            aria-label="Playback quality"
            title="What the editor plays. Exports always use the original video."
          >
            <option value="360">{copyHeight ?? 360}p</option>
            <option value="original">
              {preparingOriginal === null ? "Original" : `Original (preparing ${preparingOriginal}%)`}
            </option>
          </select>
        )}

        {/* Speed */}
        <select
          value={playbackSpeed}
          onChange={(e) => handleSpeedChange(parseFloat(e.target.value))}
          className="w-14 px-2 py-1 bg-black/50 border border-white/20 rounded text-white text-xs cursor-pointer hover:bg-black/70"
          aria-label="Playback speed"
        >
          <option value={0.5}>0.5x</option>
          <option value={1.0}>1x</option>
          <option value={1.5}>1.5x</option>
          <option value={2.0}>2x</option>
        </select>

        {/* Volume */}
        <div className="flex items-center">
          <button
            onClick={toggleMute}
            title={volume === 0 ? "Turn sound on" : "Mute"}
            className="flex items-center justify-center w-8 h-8 rounded hover:bg-white/10 transition-colors text-white"
            aria-label={volume === 0 ? "Turn sound on" : "Mute"}
            type="button"
          >
            <VolumeIcon className="w-4 h-4" />
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            // The player uses the arrow keys for seeking and speed
            onKeyDown={(e) => e.key.startsWith("Arrow") && e.stopPropagation()}
            title={`Volume: ${Math.round(volume * 100)}%`}
            className="w-20 h-1 cursor-pointer accent-primary"
            aria-label="Volume"
          />
        </div>

        {/* Fullscreen */}
        <button
          onClick={() => {
            if (document.fullscreenElement) {
              document.exitFullscreen();
            } else if (videoRef.current) {
              videoRef.current.requestFullscreen();
            }
          }}
          title="Fullscreen"
          className="flex items-center justify-center w-8 h-8 rounded hover:bg-white/10 transition-colors text-white"
          aria-label="Fullscreen"
        >
          <Maximize className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export default VideoPlayer;
