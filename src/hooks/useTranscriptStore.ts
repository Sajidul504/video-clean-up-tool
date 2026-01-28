/**
 * Hook for accessing the transcript store
 *
 * Provides typed access to the Zustand transcript store with temporal middleware.
 * This hook re-exports the store for use in components.
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { words, deleteWord } = useTranscriptStore();
 *   return <div>{words.length} words</div>;
 * }
 * ```
 */

import { useTranscriptStore as useTranscriptStoreImpl } from "../store/transcriptStore";

/**
 * Hook for accessing the transcript store
 */
export const useTranscriptStore = useTranscriptStoreImpl;
