/**
 * Persistence utilities for transcript undo/redo history
 *
 * Provides save/load functions for Zustand temporal state using Tauri's store plugin.
 * Handles Set serialization for deletedWordIds across app restarts.
 */

import { load } from "@tauri-apps/plugin-store";
import { useTranscriptStore } from "./transcriptStore";

/**
 * Store file name for undo history persistence
 */
const STORE_FILE = "transcript-undo-history.json";

/**
 * Helper to convert Set to array safely
 */
function setToArray<T>(set: Set<T>): T[] {
  return Array.from(set);
}

/**
 * Helper to convert array to Set safely
 */
function arrayToSet<T>(arr: T[] | undefined): Set<T> {
  return new Set(arr ?? []);
}

/**
 * Save current transcript state and undo/redo history to disk
 *
 * Converts Set<string> for deletedWordIds to arrays for JSON serialization.
 * Saves both current state and temporal history (pastStates/futureStates).
 */
export async function saveUndoHistory(): Promise<void> {
  const store = await load(STORE_FILE, { defaults: {} });

  // Get current state
  const currentState = useTranscriptStore.getState();

  // Get temporal history
  const temporalState = useTranscriptStore.temporal.getState();

  // Serialize everything (Sets need conversion to arrays)
  const serialized = {
    state: {
      words: currentState.words,
      deletedWordIds: setToArray(currentState.deletedWordIds),
      editMode: currentState.editMode,
      selectedWordIds: currentState.selectedWordIds,
      paragraphs: currentState.paragraphs,
    },
    temporal: {
      pastStates: temporalState.pastStates.map((s: any) => ({
        words: s.words ?? [],
        deletedWordIds: setToArray(s.deletedWordIds ?? new Set<string>()),
        editMode: s.editMode ?? "word",
        selectedWordIds: s.selectedWordIds ?? [],
        paragraphs: s.paragraphs ?? [],
      })),
      futureStates: temporalState.futureStates.map((s: any) => ({
        words: s.words ?? [],
        deletedWordIds: setToArray(s.deletedWordIds ?? new Set<string>()),
        editMode: s.editMode ?? "word",
        selectedWordIds: s.selectedWordIds ?? [],
        paragraphs: s.paragraphs ?? [],
      })),
    },
  };

  await store.set("history", serialized);
  await store.save();
}

/**
 * Load undo history from disk and restore transcript state
 *
 * Converts arrays back to Set<string> for deletedWordIds.
 * Returns early if no saved history exists.
 * Restores both main state and temporal history.
 */
export async function loadUndoHistory(): Promise<void> {
  const store = await load(STORE_FILE, { defaults: {} });
  const serialized = await store.get<{
    state: {
      words: any[];
      deletedWordIds: string[];
      editMode: "word" | "paragraph";
      selectedWordIds: string[];
      paragraphs: any[];
    };
    temporal: {
      pastStates: any[];
      futureStates: any[];
    };
  }>("history");

  // Return early if no history exists
  if (!serialized) {
    return;
  }

  // Restore main state with Set conversion
  useTranscriptStore.setState({
    words: serialized.state.words,
    deletedWordIds: arrayToSet(serialized.state.deletedWordIds),
    editMode: serialized.state.editMode,
    selectedWordIds: serialized.state.selectedWordIds,
    paragraphs: serialized.state.paragraphs,
  });

  // Restore temporal history with Set conversion
  const temporal = useTranscriptStore.temporal.getState();
  temporal.pastStates = serialized.temporal.pastStates.map((s: any) => ({
    words: s.words ?? [],
    deletedWordIds: arrayToSet(s.deletedWordIds),
    editMode: s.editMode ?? "word",
    selectedWordIds: s.selectedWordIds ?? [],
    paragraphs: s.paragraphs ?? [],
  }));
  temporal.futureStates = serialized.temporal.futureStates.map((s: any) => ({
    words: s.words ?? [],
    deletedWordIds: arrayToSet(s.deletedWordIds),
    editMode: s.editMode ?? "word",
    selectedWordIds: s.selectedWordIds ?? [],
    paragraphs: s.paragraphs ?? [],
  }));
}

/**
 * Clear saved undo history from disk
 *
 * Useful for starting fresh or when loading a new project.
 */
export async function clearUndoHistory(): Promise<void> {
  const store = await load(STORE_FILE, { defaults: {} });
  await store.delete("history");
  await store.save();
}
