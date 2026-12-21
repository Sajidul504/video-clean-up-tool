/**
 * Zustand store with temporal middleware for transcript editing
 *
 * Provides reactive, undo/redo-enabled state management for transcript edits
 * while maintaining data integrity through non-destructive deletion.
 */

import { create } from "zustand";
import { temporal } from "zundo";
import { shallow } from "zustand/shallow";
import type { Segment } from "../types/segment";
import type { TimelineEdits, TimeRange } from "../utils/edit-ranges";
import type {
  EditMode,
  Paragraph,
  TranscriptEditState,
  TranscriptionWord,
} from "../types/transcript";

/**
 * Transcript state interface
 */
interface TranscriptState extends TranscriptEditState {
  /** Cuts added, moved or resized on the timeline. Here they share the undo history. */
  timelineEdits: TimelineEdits;
}

/**
 * Transcript actions interface
 */
interface TranscriptActions {
  // Word-level operations
  deleteWord: (wordId: string) => void;
  restoreWord: (wordId: string) => void;
  deleteSelectedWords: () => void;
  restoreWords: (wordIds: string[]) => void;
  restoreAllWords: () => void;

  // Timeline operations
  addCut: (range: TimeRange) => void;
  deleteCut: (id: string) => void;
  /** Give a cut new times. `segment` has the times it was detected or added with. */
  changeCut: (segment: Segment, range: TimeRange) => void;
  /** Load the edits of a project, or clear them */
  restoreTimelineEdits: (edits?: TimelineEdits) => void;

  // Selection operations
  toggleWordSelection: (wordId: string) => void;
  clearSelection: () => void;
  selectAll: () => void;

  // Mode operations
  setEditMode: (mode: EditMode) => void;

  // Paragraph operations
  deleteParagraph: (paragraphId: string) => void;
  restoreParagraph: (paragraphId: string) => void;

  // Data initialization
  setTranscript: (words: TranscriptionWord[], paragraphs: Paragraph[]) => void;

  // Restore full state (for project loading)
  restoreState: (words: TranscriptionWord[], paragraphs: Paragraph[], deletedWordIds: string[]) => void;
}

/**
 * Combined store interface
 * Exported for use with TemporalState typing in hooks
 */
export type TranscriptStore = TranscriptState & TranscriptActions;

/** What undo and redo bring back */
type UndoState = Omit<TranscriptStore, "selectedWordIds" | "editMode">;

const NO_EDITS: TimelineEdits = { cuts: [], adjustments: {} };

/** Loading something is not a step to undo: that would empty the project */
const forgetHistory = () => useTranscriptStore.temporal.getState().clear();

/**
 * Initial state
 */
const initialState: TranscriptState = {
  words: [],
  deletedWordIds: new Set<string>(),
  editMode: "word",
  selectedWordIds: [],
  paragraphs: [],
  timelineEdits: NO_EDITS,
};

/**
 * Zustand store with temporal middleware for undo/redo
 *
 * Non-destructive deletion: Words are never removed from the words array.
 * Instead, deletedWordIds Set tracks which words are marked for deletion.
 */
export const useTranscriptStore = create<TranscriptStore>()(
  temporal(
    (set, get) => ({
      ...initialState,

      // Word-level operations

      /**
       * Mark a word as deleted (non-destructive)
       */
      deleteWord: (wordId: string) => {
        set({
          deletedWordIds: new Set([...get().deletedWordIds, wordId]),
        });
      },

      /**
       * Restore a previously deleted word
       */
      restoreWord: (wordId: string) => {
        const newDeletedIds = new Set(get().deletedWordIds);
        newDeletedIds.delete(wordId);
        set({ deletedWordIds: newDeletedIds });
      },

      /**
       * Delete all currently selected words
       */
      deleteSelectedWords: () => {
        const { selectedWordIds, deletedWordIds } = get();
        set({
          deletedWordIds: new Set([...deletedWordIds, ...selectedWordIds]),
          selectedWordIds: [], // Clear selection after deletion
        });
      },

      restoreWords: (wordIds: string[]) => {
        const deletedWordIds = new Set(get().deletedWordIds);
        wordIds.forEach((id) => deletedWordIds.delete(id));
        set({ deletedWordIds });
      },

      // Timeline operations

      addCut: ({ start, end }) => {
        const { cuts, adjustments } = get().timelineEdits;
        const cut = { id: `user-cut-${crypto.randomUUID()}`, startTime: start, endTime: end };
        set({ timelineEdits: { cuts: [...cuts, cut], adjustments } });
      },

      deleteCut: (id) => {
        const { cuts, adjustments } = get().timelineEdits;
        set({ timelineEdits: { cuts: cuts.filter((cut) => cut.id !== id), adjustments } });
      },

      changeCut: ({ id, type, startTime, endTime }, range) => {
        const { cuts, adjustments } = get().timelineEdits;
        if (type === "user_cut") {
          const changed = { id, startTime: range.start, endTime: range.end };
          set({
            timelineEdits: {
              cuts: cuts.map((cut) => (cut.id === id ? changed : cut)),
              adjustments,
            },
          });
        } else {
          const change = { from: { start: startTime, end: endTime }, to: range };
          set({ timelineEdits: { cuts, adjustments: { ...adjustments, [id]: change } } });
        }
      },

      restoreTimelineEdits: (edits = NO_EDITS) => {
        set({ timelineEdits: edits });
        forgetHistory();
      },

      /**
       * Restore all deleted words
       */
      restoreAllWords: () => {
        set({ deletedWordIds: new Set<string>() });
      },

      // Selection operations

      /**
       * Toggle word selection state
       */
      toggleWordSelection: (wordId: string) => {
        const { selectedWordIds } = get();
        const isSelected = selectedWordIds.includes(wordId);

        if (isSelected) {
          set({
            selectedWordIds: selectedWordIds.filter((id) => id !== wordId),
          });
        } else {
          set({
            selectedWordIds: [...selectedWordIds, wordId],
          });
        }
      },

      /**
       * Clear all selections
       */
      clearSelection: () => {
        set({ selectedWordIds: [] });
      },

      /**
       * Select all non-deleted words
       */
      selectAll: () => {
        const { words, deletedWordIds } = get();
        const activeWordIds = words
          .filter((word) => !deletedWordIds.has(word.id))
          .map((word) => word.id);
        set({ selectedWordIds: activeWordIds });
      },

      // Mode operations

      /**
       * Set editing mode (word or paragraph)
       */
      setEditMode: (mode: EditMode) => {
        set({ editMode: mode });
      },

      // Paragraph operations

      /**
       * Delete all words in a paragraph
       */
      deleteParagraph: (paragraphId: string) => {
        const { paragraphs, deletedWordIds } = get();
        const paragraph = paragraphs.find((p) => p.id === paragraphId);

        if (paragraph) {
          set({
            deletedWordIds: new Set([
              ...deletedWordIds,
              ...paragraph.wordIds,
            ]),
          });
        }
      },

      /**
       * Restore all words in a paragraph
       */
      restoreParagraph: (paragraphId: string) => {
        const { paragraphs, deletedWordIds } = get();
        const paragraph = paragraphs.find((p) => p.id === paragraphId);

        if (paragraph) {
          const newDeletedIds = new Set(deletedWordIds);
          paragraph.wordIds.forEach((wordId) => {
            newDeletedIds.delete(wordId);
          });
          set({ deletedWordIds: newDeletedIds });
        }
      },

      // Data initialization

      /**
       * Initialize or replace transcript data
       */
      setTranscript: (
        words: TranscriptionWord[],
        paragraphs: Paragraph[]
      ) => {
        set({
          words,
          paragraphs,
          deletedWordIds: new Set<string>(),
          selectedWordIds: [],
        });
        forgetHistory();
      },

      /**
       * Restore full state from saved project (for project loading)
       * Preserves deletedWordIds from the saved project
       */
      restoreState: (
        words: TranscriptionWord[],
        paragraphs: Paragraph[],
        deletedWordIds: string[]
      ) => {
        set({
          words,
          paragraphs,
          deletedWordIds: new Set(deletedWordIds),
          selectedWordIds: [],
        });
        forgetHistory();
      },
    }),
    {
      // Temporal middleware configuration
      limit: 50, // Keep last 50 states for undo/redo

      // Selecting a word changes nothing that can be undone
      equality: (past: UndoState, current: UndoState) => shallow(past, current),

      // Exclude transient state from undo/redo history
      // Users don't expect to undo selection changes or mode toggles
      partialize: (state) => {
        const { selectedWordIds, editMode, ...rest } = state;
        return rest;
      },
    }
  )
);

/**
 * Access temporal store (undo/redo functionality)
 *
 * Usage:
 * ```tsx
 * const temporal = useTemporalStore();
 * temporal.undo(); // Undo last action
 * temporal.redo(); // Redo last undone action
 * temporal.pastStates.length; // Number of undoable states
 * temporal.futureStates.length; // Number of redoable states
 * ```
 */
export const useTemporalStore = () => useTranscriptStore.temporal;
