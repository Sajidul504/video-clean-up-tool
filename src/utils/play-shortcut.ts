/** Inputs in which the space bar does nothing useful by itself */
const NOT_FOR_TYPING = ["range", "button", "submit", "checkbox", "radio"];

/** Whether a key press is a shortcut of the editor: not while typing or in a dialog */
export function isShortcut(e: KeyboardEvent, key: string): boolean {
  if (e.key.toLowerCase() !== key || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return false;
  if (document.querySelector('[role="dialog"]')) return false;
  const target = e.target;
  if (target instanceof HTMLInputElement) return NOT_FOR_TYPING.includes(target.type);
  return !(
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

/** The space bar plays and pauses. Buttons can still be pressed with Enter. */
export const isPlayShortcut = (e: KeyboardEvent) => isShortcut(e, " ");

/** Elements that move with the arrow keys themselves */
const OWN_ARROWS =
  'input, select, textarea, [role="slider"], [role="menu"], [role="menuitem"], [role="listbox"], [role="tablist"], [role="radiogroup"]';

const VIDEO_ARROWS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"] as const;
export type VideoArrow = (typeof VIDEO_ARROWS)[number];

/**
 * The arrow keys move through a paused video: left and right a picture at a time, up
 * and down from cut to cut. Sliders, lists and text fields keep their arrows, except
 * the seek bar of the player (data-video-arrows). Null when the key is not for that.
 */
export function videoArrow(e: KeyboardEvent): VideoArrow | null {
  const key = VIDEO_ARROWS.find((arrow) => arrow === e.key);
  if (!key || !isShortcut(e, key.toLowerCase())) return null;
  const target = e.target;
  if (target instanceof Element && !target.closest("[data-video-arrows]") && target.closest(OWN_ARROWS)) {
    return null;
  }
  return key;
}
