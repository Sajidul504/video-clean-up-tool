/**
 * Simple VideoPlayer component for single video playback
 * Uses the combined working media file - no clip switching, no transitions
 */

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Play, Pause, Volume1, Volume2, VolumeX, Maximize, Loader2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTime } from "@utils/time-formatter";
import { toEditedTime, toSourceTime } from "@utils/edit-ranges";
import { isPlayShortcut } from "@utils/play-shortcut";
import { useVolume } from "../hooks/useVolume";

/** Seeking can land this much before the requested time */
const SEEK_TOLERANCE = 0.02;
/**
 * Seconds before a removed segment at which the player jumps over it. A jump takes
 * effect about this much later, and the sound goes on until then.
 */
const JUMP_AHEAD = 0.03;
/** Closer to the end than this counts as finished */
const END_TOLERANCE = 0.1;

interface VideoPlayerProps {
  videoSrc: string;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  playbackSpeed: 0.5 | 1.0 | 1.5 | 2.0;
  removedSegments?: Array<{ start: number; end: number }>;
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

  // Format times for display
  const formattedTime = formatTime(currentTime);
  const formattedDuration = formatTime(effectiveDuration);

  // Toggle play/pause
  const togglePlayPause = useCallback(() => {
    const shouldPlay = !isPlaying;
    playIntentRef.current = shouldPlay;
    const video = videoRef.current;
    if (shouldPlay && video && (video.ended || currentTime >= effectiveDuration - END_TOLERANCE)) {
      // Finished: play it again from the start
      video.currentTime = 0;
      onTimeUpdate(0);
    }
    onPlayPause(shouldPlay);
  }, [isPlaying, currentTime, effectiveDuration, onTimeUpdate, onPlayPause]);

  // Handle seek
  const handleSeek = useCallback((newTime: number) => {
    onSeek(newTime);
  }, [onSeek]);

  // Handle speed change
  const handleSpeedChange = useCallback((speed: number) => {
    onSpeedChange(speed as 0.5 | 1.0 | 1.5 | 2.0);
    (document.activeElement as HTMLElement)?.blur();
  }, [onSpeedChange]);

  // Keyboard shortcuts
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      switch (e.key) {
        case "ArrowLeft":
          handleSeek(Math.max(0, currentTime - 5));
          break;
        case "ArrowRight":
          handleSeek(Math.min(effectiveDuration, currentTime + 5));
          break;
        case "ArrowUp": {
          const speeds: Array<0.5 | 1.0 | 1.5 | 2.0> = [0.5, 1.0, 1.5, 2.0];
          const idx = speeds.indexOf(playbackSpeed);
          if (idx < speeds.length - 1) handleSpeedChange(speeds[idx + 1]);
          break;
        }
        case "ArrowDown": {
          const speeds: Array<0.5 | 1.0 | 1.5 | 2.0> = [2.0, 1.5, 1.0, 0.5];
          const idx = speeds.indexOf(playbackSpeed);
          if (idx < speeds.length - 1) handleSpeedChange(speeds[idx + 1]);
          break;
        }
      }
    },
    [currentTime, effectiveDuration, playbackSpeed, handleSeek, handleSpeedChange]
  );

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

    // Convert effective time to original time for video seeking
    // (currentTime is effective time with deletions removed, video needs original time)
    const originalTime = toSourceTime(currentTime, removedSegments);

    // Go to a new time, also during playback. Without a seek, only correct the
    // position of a paused video, which changes when something is cut or restored.
    // A video that is being paused now stays where it is: the last reported time is
    // up to a quarter of a second old.
    const isSeek = currentTime !== reportedTimeRef.current;
    reportedTimeRef.current = currentTime;
    const distance = Math.abs(video.currentTime - originalTime);
    if (isSeek ? distance > 0.001 : !isPlaying && video.paused && distance > 0.1) {
      video.currentTime = originalTime;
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

    // Update playback speed
    video.playbackRate = playbackSpeed;
  }, [currentTime, isPlaying, playbackSpeed, removedSegments]);

  // Handle time updates from video element
  const handleTimeUpdate = useCallback(() => {
    if (!videoRef.current) return;

    const adjustedTime = toEditedTime(videoRef.current.currentTime, removedSegments);
    if (Math.abs(adjustedTime - currentTimeRef.current) > 0.01) {
      reportedTimeRef.current = adjustedTime;
      onTimeUpdateRef.current?.(adjustedTime);
    }
  }, [removedSegments]);

  // While playing, skip removed segments and update the scrubber on every frame.
  // "timeupdate" events come only about 4 times per second, which would let the
  // start of each removed segment be heard.
  useEffect(() => {
    if (!isPlaying) return;

    let rafId = 0;
    const update = () => {
      rafId = requestAnimationFrame(update);
      const video = videoRef.current;
      if (!video) return;

      const time = video.currentTime;
      if (!video.seeking && !video.ended) {
        const removed = removedSegments.find(
          (seg) =>
            time >= seg.start - JUMP_AHEAD * video.playbackRate && time < seg.end - SEEK_TOLERANCE
        );
        if (removed) {
          video.currentTime = removed.end;
        } else {
          onFrameRef.current?.(time);
        }
      }

      const pct = effectiveDuration > 0 ? (toEditedTime(time, removedSegments) / effectiveDuration) * 100 : 0;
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
      // Seek to small value to trigger frame rendering for preview
      video.currentTime = 0.01;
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
    video.addEventListener("ended", handleEnded);
    video.addEventListener("loadstart", handleLoadStart);

    return () => {
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeEventListener("canplay", handleCanPlay);
      video.removeEventListener("error", handleError);
      video.removeEventListener("timeupdate", handleTimeUpdate);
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
      onKeyDown={handleKeyDown}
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
          {formattedTime} / {formattedDuration}
        </div>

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
