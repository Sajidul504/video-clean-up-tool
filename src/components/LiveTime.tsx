/**
 * A time that keeps up with the playing video by itself, so that its parent does not
 * have to render again. It shows `time` until the video plays on from there.
 */

import { useEffect, useState } from "react";
import { formatTime } from "@utils/time-formatter";
import { playbackClock, type PlaybackPosition } from "@utils/playback-clock";

export interface LiveTimeProps {
  /** The time the app knows of: where the video was paused or went to */
  time: number;
  /** Which time of the playing video to show */
  scale: keyof PlaybackPosition;
}

export function LiveTime({ time, scale }: LiveTimeProps) {
  const [live, setLive] = useState<string | null>(null);
  const [knownTime, setKnownTime] = useState(time);
  // A new time from the app replaces what the video said before
  if (time !== knownTime) {
    setKnownTime(time);
    setLive(null);
  }

  // Renders only when the text changes: once a second
  useEffect(
    () => playbackClock.subscribe((position) => setLive(formatTime(position[scale]))),
    [scale]
  );

  return <>{live ?? formatTime(time)}</>;
}
