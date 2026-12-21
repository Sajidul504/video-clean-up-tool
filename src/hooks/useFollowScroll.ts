import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** A bigger step in time than this means the user went somewhere else in the video */
const JUMP_SECONDS = 1.5;
/** After a press in the list, leave it still this long: a double-click needs the same word twice */
const HOLD_MS = 1000;
/** Where the current line is kept, as a part of the height of the list */
const LINE_POSITION = 0.4;
const GLIDE_MS = 450;

/** Scroll smoothly to a place. Returns a function that stops it. */
function glide(list: HTMLElement, target: number): () => void {
  const from = list.scrollTop;
  const start = performance.now();
  let frame = 0;
  const step = (now: number) => {
    const done = Math.max(0, Math.min(1, (now - start) / GLIDE_MS));
    list.scrollTop = from + (target - from) * (1 - (1 - done) ** 3);
    if (done < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

interface FollowOptions {
  scrollRef: RefObject<HTMLElement | null>;
  /** Finds the element to keep in view */
  selector: string | null;
  currentTime: number;
  isPlaying: boolean;
}

/**
 * Keeps the current line of a list in view while the video plays, like song lyrics.
 *
 * Scrolling by hand stops it, until the user asks for it again, presses play, or goes
 * to another place in the video.
 */
export function useFollowScroll({ scrollRef, selector, currentTime, isPlaying }: FollowOptions) {
  const [following, setFollowing] = useState(true);
  const pressedRef = useRef(false);
  const holdUntilRef = useRef(0);
  const targetRef = useRef<number | null>(null);
  const stopGlideRef = useRef(() => {});

  // ---- Reasons to start again ----

  const timeRef = useRef(currentTime);
  useEffect(() => {
    const jumped = Math.abs(currentTime - timeRef.current) > JUMP_SECONDS;
    timeRef.current = currentTime;
    if (jumped) setFollowing(true);
  }, [currentTime]);
  useEffect(() => {
    if (isPlaying) setFollowing(true);
  }, [isPlaying]);

  // ---- Reasons to stop ----

  useEffect(() => {
    const list = scrollRef.current;
    if (!list) return;
    const stop = () => {
      stopGlideRef.current();
      targetRef.current = null;
      setFollowing(false);
    };
    const press = (e: PointerEvent) => {
      // Hold still under the mouse
      stopGlideRef.current();
      targetRef.current = null;
      // Only the scrollbar belongs to the list itself
      if (e.target === list && e.offsetX >= list.clientWidth) stop();
      pressedRef.current = true;
    };
    const release = () => {
      if (pressedRef.current) holdUntilRef.current = Date.now() + HOLD_MS;
      pressedRef.current = false;
    };
    list.addEventListener("wheel", stop, { passive: true });
    list.addEventListener("touchmove", stop, { passive: true });
    list.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      stopGlideRef.current();
      list.removeEventListener("wheel", stop);
      list.removeEventListener("touchmove", stop);
      list.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [scrollRef]);

  // ---- Scrolling ----

  // currentTime is here so that a scroll that had to wait happens a moment later
  useEffect(() => {
    const list = scrollRef.current;
    const line = selector && list?.querySelector(selector);
    if (!list || !line || !following) return;
    if (pressedRef.current || Date.now() < holdUntilRef.current) return;

    const view = list.getBoundingClientRect();
    const { top, bottom } = line.getBoundingClientRect();
    // A paused video only needs its word to be visible
    if (!isPlaying && top >= view.top && bottom <= view.bottom) return;

    const wanted = list.scrollTop + top - view.top - list.clientHeight * LINE_POSITION;
    const target = Math.round(Math.max(0, Math.min(list.scrollHeight - list.clientHeight, wanted)));
    // Words on the same line need no scrolling
    if (Math.abs(target - (targetRef.current ?? list.scrollTop)) < 4) return;
    targetRef.current = target;
    const far = Math.abs(target - list.scrollTop) > list.clientHeight * 2;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    stopGlideRef.current();
    if (far || still) list.scrollTop = target;
    else stopGlideRef.current = glide(list, target);
  }, [scrollRef, selector, following, isPlaying, currentTime]);

  const follow = useCallback(() => {
    targetRef.current = null;
    holdUntilRef.current = 0;
    setFollowing(true);
  }, []);

  return { following, follow };
}
