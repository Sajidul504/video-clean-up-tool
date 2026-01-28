/**
 * Reactive hook for accessing temporal state (undo/redo history)
 *
 * The existing useTemporalStore export in transcriptStore.ts is NOT reactive -
 * it only returns a reference to the temporal store. Changes to pastStates and
 * futureStates don't trigger component re-renders.
 *
 * This hook uses useStoreWithEqualityFn to provide reactive access, ensuring
 * UI components re-render when undo/redo history changes.
 */

import { useStoreWithEqualityFn } from "zustand/traditional";
import type { TemporalState } from "zundo";
import { useTranscriptStore } from "./useTranscriptStore";
import type { TranscriptStore } from "../store/transcriptStore";

/**
 * The partial state tracked by temporal middleware.
 *
 * Excludes transient state (selectedWordIds, editMode) that users don't
 * expect to undo. Only tracks persistent edits (deletedWordIds, words, paragraphs).
 */
type PartialTranscriptState = Omit<
  TranscriptStore,
  "selectedWordIds" | "editMode"
>;

/**
 * Reactive hook for accessing temporal state (undo/redo history)
 *
 * Changes to pastStates and futureStates will trigger component re-renders,
 * allowing UI to disable undo/redo buttons when history is empty.
 *
 * @returns TemporalState with undo, redo, pastStates, futureStates
 *
 * @example
 * ```tsx
 * function UndoRedoButtons() {
 *   const { undo, redo, pastStates, futureStates } = useTemporalStore();
 *
 *   return (
 *     <>
 *       <button onClick={undo} disabled={pastStates.length === 0}>
 *         Undo
 *       </button>
 *       <button onClick={redo} disabled={futureStates.length === 0}>
 *         Redo
 *       </button>
 *     </>
 *   );
 * }
 * ```
 */
export function useTemporalStore(): TemporalState<PartialTranscriptState> {
  return useStoreWithEqualityFn(
    useTranscriptStore.temporal,
    (state) => state
  );
}
