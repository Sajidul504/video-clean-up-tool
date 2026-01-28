/**
 * Simple VideoPlayer component for single video playback
 * Uses the combined working media file - no clip switching, no transitions
 */

import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { Play, Pause, Volume2, Maximize, Loader2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTime } from "@utils/time-formatter";

interface VideoPlayerProps {
  videoSrc: string;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  playbackSpeed: 0.5 | 1.0 | 1.5 | 2.0;
  removedSegments?: Array<{ start: number; end: number }>;
  onTimeUpdate: (time: number) => void;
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
  onPlayPause,
  onSeek,
  onSpeedChange,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const playIntentRef = useRef(false);
  const currentTimeRef = useRef(currentTime);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  const onSeekRef = useRef(onSeek);
  const scrubberContainerRef = useRef<HTMLDivElement>(null);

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
  }, [onSeek]);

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
    onPlayPause(shouldPlay);
  }, [isPlaying, onPlayPause]);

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
        case " ":
          e.preventDefault();
          togglePlayPause();
          break;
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
    [currentTime, effectiveDuration, playbackSpeed, togglePlayPause, handleSeek, handleSpeedChange]
  );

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
    let originalTime = currentTime;
    for (const seg of removedSegments) {
      if (seg.start <= originalTime) {
        originalTime += seg.end - seg.start;
      } else {
        break;
      }
    }

    console.log('[VideoPlayer] Sync: currentTime (effective)=', currentTime, 'originalTime=', originalTime, 'video.currentTime=', video.currentTime);

    // Update time when not playing or when seeking
    if (!isPlaying && Math.abs(video.currentTime - originalTime) > 0.1) {
      video.currentTime = originalTime;
    }

    // Sync play state
    playIntentRef.current = isPlaying;

    if (isPlaying && video.paused && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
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

    let time = videoRef.current.currentTime;

    // Check if we're in a deleted segment - if so, skip to the end
    for (const seg of removedSegments) {
      if (time >= seg.start && time < seg.end) {
        // We're in a deleted segment, seek to the end
        console.log('[VideoPlayer] In deleted segment, skipping to', seg.end);
        videoRef.current.currentTime = seg.end;
        return;
      }
    }

    // Adjust for removed segments
    let removedOffset = 0;
    for (const seg of removedSegments) {
      if (time < seg.start) {
        break;
      }
      removedOffset += seg.end - seg.start;
    }

    const adjustedTime = Math.max(0, time - removedOffset);
    console.log('[VideoPlayer] Time update: time=', time, 'adjustedTime=', adjustedTime, 'currentTimeRef=', currentTimeRef.current);
    if (Math.abs(adjustedTime - currentTimeRef.current) > 0.01) {
      console.log('[VideoPlayer] Reporting time update:', adjustedTime);
      onTimeUpdateRef.current?.(adjustedTime);
    }
  }, [removedSegments]);

  // Update scrubber via CSS variable for 60fps updates
  useEffect(() => {
    if (!isPlaying || !scrubberContainerRef.current) return;

    const updateScrubber = () => {
      if (!videoRef.current) return;
      const pct = duration > 0 ? (videoRef.current.currentTime / duration) * 100 : 0;
      scrubberContainerRef.current!.style.setProperty("--scrubber-pos", `${pct}%`);
      requestAnimationFrame(updateScrubber);
    };
    const rafId = requestAnimationFrame(updateScrubber);

    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, duration]);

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
      if (playIntentRef.current && video.paused && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        video.play().catch(() => {});
      }
    };

    const handleLoadStart = () => {
      console.log('[VideoPlayer] Load started:', video.src);
    };

    video.addEventListener("loadedmetadata", handleLoadedMetadata);
    video.addEventListener("canplay", handleCanPlay);
    video.addEventListener("error", handleError);
    video.addEventListener("timeupdate", handleTimeUpdate);
    video.addEventListener("loadstart", handleLoadStart);

    return () => {
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeEventListener("canplay", handleCanPlay);
      video.removeEventListener("error", handleError);
      video.removeEventListener("timeupdate", handleTimeUpdate);
      video.removeEventListener("loadstart", handleLoadStart);
    };
  }, [handleTimeUpdate]);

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
        <button
          title="Volume"
          className="flex items-center justify-center w-8 h-8 rounded hover:bg-white/10 transition-colors text-white"
          aria-label="Volume"
        >
          <Volume2 className="w-4 h-4" />
        </button>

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
