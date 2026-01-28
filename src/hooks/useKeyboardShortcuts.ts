/**
 * Global keyboard shortcuts for undo/redo
 *
 * Mac: Cmd+Z (undo), Cmd+Shift+Z (redo)
 * Windows/Linux: Ctrl+Z (undo), Ctrl+Shift+Z (redo)
 *
 * Uses the reactive useTemporalStore to check history availability
 * and prevent unnecessary undo/redo calls when history is empty.
 */

import { useEffect } from "react";
import { useTemporalStore } from "./useTemporalStore";

/**
 * Global keyboard shortcuts hook for undo/redo
 *
 * Sets up a window-level keydown listener for:
 * - Mac: Cmd+Z (undo), Cmd+Shift+Z (redo)
 * - Windows/Linux: Ctrl+Z (undo), Ctrl+Shift+Z (redo)
 *
 * Browser default undo behavior is prevented with e.preventDefault().
 *
 * @example
 * ```tsx
 * function App() {
 *   useKeyboardShortcuts(); // Enable global undo/redo shortcuts
 *   return <MainView />;
 * }
 * ```
 */
export function useKeyboardShortcuts() {
  const { undo, redo, pastStates, futureStates } = useTemporalStore();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Platform detection: Mac uses metaKey (Cmd), Windows/Linux use ctrlKey
      const isMac = /mac|iphone|ipad|ipod/i.test(navigator.platform);
      const modifierKey = isMac ? e.metaKey : e.ctrlKey;

      // Check for Z key with modifier
      if (modifierKey && e.key === "z") {
        // Prevent browser's native undo (e.g., in input fields)
        e.preventDefault();

        if (e.shiftKey) {
          // Redo: Cmd+Shift+Z or Ctrl+Shift+Z
          console.log("Redo triggered, futureStates:", futureStates.length);
          if (futureStates.length > 0) {
            redo();
          } else {
            console.log("Nothing to redo");
          }
        } else {
          // Undo: Cmd+Z or Ctrl+Z
          console.log("Undo triggered, pastStates:", pastStates.length);
          if (pastStates.length > 0) {
            undo();
          } else {
            console.log("Nothing to undo");
          }
        }
      }
    };

    // Add listener to window for global keyboard handling
    window.addEventListener("keydown", handleKeyDown);

    // Cleanup: remove listener on unmount
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [undo, redo, pastStates.length, futureStates.length]);
}
