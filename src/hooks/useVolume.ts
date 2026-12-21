import { useCallback, useEffect, useState, type RefObject } from "react";

const STORAGE_KEY = "video-clean-up-tool-volume";
/** Used when the sound is switched on again after the slider was moved to 0 */
const AUDIBLE = 0.5;

interface Volume {
  /** 0-1 */
  level: number;
  muted: boolean;
}

function load(): Volume {
  try {
    const { level, muted } = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "");
    if (level >= 0 && level <= 1) return { level, muted: muted === true };
  } catch {
    // Nothing saved yet
  }
  return { level: 1, muted: false };
}

/**
 * Volume of the preview, remembered for the next time. Exports are not affected.
 *
 * @param videoSrc - The video element is new or reset when this changes
 */
export function useVolume(videoRef: RefObject<HTMLVideoElement | null>, videoSrc: string) {
  const [volume, setVolume] = useState(load);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = volume.level;
      videoRef.current.muted = volume.muted;
    }
  }, [videoRef, videoSrc, volume]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(volume));
  }, [volume]);

  const setLevel = useCallback((level: number) => setVolume({ level, muted: false }), []);
  const toggleMute = useCallback(
    () =>
      setVolume(({ level, muted }) =>
        level === 0 ? { level: AUDIBLE, muted: false } : { level, muted: !muted }
      ),
    []
  );

  return { level: volume.muted ? 0 : volume.level, setLevel, toggleMute };
}
