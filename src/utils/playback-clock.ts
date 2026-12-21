/**
 * Where the playing video is, for every picture it shows.
 *
 * The player tells it. The parts of the window that follow the video (playhead, times,
 * the word being spoken) listen and change only themselves: rendering the whole app for
 * every new time made playback stutter on slower computers and on battery. The app's
 * own `currentTime` changes only when the video jumps, pauses or stops.
 */

export interface PlaybackPosition {
  /** Seconds in the original video */
  source: number;
  /** Seconds in the edited video, without the removed parts */
  edited: number;
}

type Listener = (position: PlaybackPosition) => void;

const listeners = new Set<Listener>();

export const playbackClock = {
  publish(position: PlaybackPosition) {
    listeners.forEach((listener) => listener(position));
  },

  /** Returns a function that stops listening */
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
