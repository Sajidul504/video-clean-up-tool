/**
 * How big the copy is that the editor plays. Exports always come from the original
 * videos, so a smaller copy only makes playback lighter for slow computers and battery.
 *
 * - "360": 360p at 30 pictures a second, light enough for any computer
 * - "original": the size of the original. One H.264 video is played as it is, at its
 *   own frame rate; several are converted at the size of the largest.
 *
 * The values are the playback sizes that stitch_videos accepts.
 */

export const PLAYBACK_QUALITIES = ["360", "original"] as const;
export type PlaybackQuality = (typeof PLAYBACK_QUALITIES)[number];
export const DEFAULT_PLAYBACK_QUALITY: PlaybackQuality = "360";

const KEY = "playbackQuality";

export function getPlaybackQuality(): PlaybackQuality {
  const saved = localStorage.getItem(KEY);
  return PLAYBACK_QUALITIES.find((quality) => quality === saved) ?? DEFAULT_PLAYBACK_QUALITY;
}

export function setPlaybackQuality(quality: PlaybackQuality) {
  localStorage.setItem(KEY, quality);
}
