/**
 * Which file the player plays: the light 360p copy, or the original quality.
 *
 * The 360p copy is the working video: transcription, the waveform and exports all go
 * from it to the originals. "Original" only changes what is shown. One original that
 * the player can play as it is (H.264 with AAC or MP3 sound) is shown directly, at
 * once. Several originals, or one the player cannot play, get a copy at their own
 * size once; that copy is kept for the next time.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getVideoMetadata } from "../services";
import { useTauriEvent } from "./useTauriEvent";
import {
  getPlaybackQuality,
  setPlaybackQuality,
  type PlaybackQuality,
} from "@utils/playback-quality";

/** The copy at the original size, in the working folder */
export const ORIGINAL_VIDEO = "timeline_original.mp4";

/** Sound the player plays in an MP4 */
const PLAYABLE_AUDIO = ["aac", "mp3", "none"];

/** The working video, once it fits the clips of the project */
export interface WorkingCopy {
  path: string;
  /** What the player loads */
  src: string;
  /** The originals it was made from, in order */
  videos: string[];
}

interface Shown {
  /** The originals it shows */
  key: string;
  src: string;
  frameRate?: number;
  height?: number;
}

export interface PlaybackSource {
  quality: PlaybackQuality;
  changeQuality: (quality: PlaybackQuality) => void;
  /** What the player loads: the 360p copy until the original quality is ready */
  src: string | null;
  /** Pictures a second of what is shown */
  frameRate?: number;
  /** Height of the working copy, normally 360 */
  copyHeight?: number;
  /** Percent done while a copy at the original size is being made */
  preparing: number | null;
}

const keyOf = (videos: string[]) => videos.join("\n");

export function usePlaybackSource(workingDir: string | null, copy: WorkingCopy | null): PlaybackSource {
  const [quality, setQuality] = useState<PlaybackQuality>(getPlaybackQuality);
  const [copyInfo, setCopyInfo] = useState<Shown | null>(null);
  const [original, setOriginal] = useState<Shown | null>(null);
  const [preparing, setPreparing] = useState<number | null>(null);
  // The originals of the copy being made now
  const makingRef = useRef<string | null>(null);

  const copyKey = copy ? keyOf(copy.videos) : null;
  const copyPath = copy?.path;
  const copySrc = copy?.src;

  // Frame rate and height of the working copy
  useEffect(() => {
    if (!copyPath || !copySrc) return;
    let cancelled = false;
    getVideoMetadata(copyPath)
      .then((info) => {
        if (!cancelled) setCopyInfo({ key: copySrc, src: copySrc, frameRate: info.fps, height: info.height });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [copyPath, copySrc]);

  // Find or make the original quality when it is chosen
  useEffect(() => {
    if (quality !== "original" || !copy || !copyKey || !workingDir) return;
    if (original?.key === copyKey || makingRef.current === copyKey) return;
    const videos = copy.videos;
    let cancelled = false;

    (async () => {
      if (videos.length === 1) {
        const info = await getVideoMetadata(videos[0]).catch(() => null);
        if (info && info.codec === "h264" && PLAYABLE_AUDIO.includes(info.audioCodec)) {
          if (!cancelled) {
            setOriginal({ key: copyKey, src: convertFileSrc(videos[0]), frameRate: info.fps, height: info.height });
          }
          return;
        }
      }

      // A copy made earlier for the same originals
      const path = `${workingDir}/working/${ORIGINAL_VIDEO}`;
      const sources = await invoke<{ path: string }[]>("get_working_media_sources", { videoPath: path }).catch(
        () => []
      );
      if (keyOf(sources.map((source) => source.path)) === copyKey) {
        const info = await getVideoMetadata(path).catch(() => null);
        if (info && !cancelled) {
          setOriginal({ key: copyKey, src: `${convertFileSrc(path)}?v=${Date.now()}`, frameRate: info.fps, height: info.height });
          return;
        }
      }

      if (cancelled || makingRef.current) return;
      makingRef.current = copyKey;
      setPreparing(0);
      invoke("stitch_videos", {
        videoPaths: videos,
        outputPath: path,
        targetResolution: null,
        playbackSize: "original",
      }).catch(() => {
        makingRef.current = null;
        setPreparing(null);
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [quality, copy, copyKey, workingDir, original?.key]);

  useTauriEvent<{ output_path: string; sources: { path: string }[] }>("stitch-complete", {
    onEvent: (result) => {
      if (!result.output_path.endsWith(ORIGINAL_VIDEO) || !makingRef.current) return;
      const key = keyOf(result.sources.map((source) => source.path));
      makingRef.current = null;
      setPreparing(null);
      getVideoMetadata(result.output_path)
        .then((info) => {
          setOriginal({
            key,
            src: `${convertFileSrc(result.output_path)}?v=${Date.now()}`,
            frameRate: info.fps,
            height: info.height,
          });
        })
        .catch(() => {});
    },
  });

  useTauriEvent<{ progress: number }>("stitch-progress", {
    onEvent: (progress) => {
      if (makingRef.current) setPreparing(progress.progress);
    },
  });

  // Could not be made: back to the 360p copy, which is there
  useTauriEvent<string>("stitch-error", {
    onEvent: () => {
      if (!makingRef.current) return;
      makingRef.current = null;
      setPreparing(null);
      setQuality("360");
    },
  });

  const changeQuality = useCallback((next: PlaybackQuality) => {
    setPlaybackQuality(next);
    setQuality(next);
  }, []);

  const showOriginal = quality === "original" && original !== null && original.key === copyKey;
  const shown = showOriginal ? original : copySrc && copyInfo?.key === copySrc ? copyInfo : null;
  return {
    quality,
    changeQuality,
    src: showOriginal ? original.src : copySrc ?? null,
    frameRate: shown?.frameRate,
    copyHeight: copyInfo?.key === copySrc ? copyInfo?.height : undefined,
    preparing: quality === "original" ? preparing : null,
  };
}
