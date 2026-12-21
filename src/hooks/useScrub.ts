import { useCallback, useRef } from "react";

/** Do not start playing closer than this to the end, in seconds */
const END_TOLERANCE = 0.1;

/**
 * Moving the playhead with the mouse does not change whether the video plays: a
 * paused video stays paused, and a playing one goes on from the new place. It waits
 * while the mouse button is down, so that the playhead stays under the pointer.
 *
 * `currentTime` and `duration` are in edited time.
 */
export function useScrub(
  isPlaying: boolean,
  setIsPlaying: (playing: boolean) => void,
  currentTime: number,
  duration: number
) {
  const latestRef = useRef({ isPlaying, currentTime, duration });
  latestRef.current = { isPlaying, currentTime, duration };
  // Whether the video played when the mouse went down; null when it is up
  const wasPlayingRef = useRef<boolean | null>(null);

  const handleScrubStart = useCallback(() => {
    wasPlayingRef.current ??= latestRef.current.isPlaying;
    setIsPlaying(false);
  }, [setIsPlaying]);

  const handleScrubEnd = useCallback(() => {
    const { currentTime, duration } = latestRef.current;
    if (wasPlayingRef.current && currentTime < duration - END_TOLERANCE) setIsPlaying(true);
    wasPlayingRef.current = null;
  }, [setIsPlaying]);

  return { handleScrubStart, handleScrubEnd };
}
