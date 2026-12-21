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
