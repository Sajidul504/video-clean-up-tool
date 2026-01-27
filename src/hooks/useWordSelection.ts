/**
 * Multi-Word Selection Hook
 *
 * Enables drag and Shift+click selection across multiple words.
 * Uses Selection API for drag-based multi-word selection.
 */

import { useState, useCallback, useEffect, useRef } from "react";

export interface UseWordSelectionOptions {
  /** Callback when a single word is selected */
  onWordSelect?: (wordId: string) => void;
  /** Callback when a single word is deselected */
  onWordDeselect?: (wordId: string) => void;
  /** Callback when multiple words are selected via drag or Shift+click */
  onMultiSelect?: (wordIds: string[]) => void;
}

export interface WordSelectionReturn {
  /** Call from onMouseUp to handle drag selection */
  handleMouseUp: () => void;
  /** Array of word IDs from drag selection */
  selectedRangeWords: string[];
  /** Clear window selection */
  clearSelection: () => void;
  /** Track last selected word for Shift+click range selection */
  handleWordClick: (wordId: string, event: React.MouseEvent) => void;
}

/**
 * Multi-word selection hook with drag and Shift+click support
 *
 * Drag selection:
 * - Uses window.getSelection() to retrieve current selection
 * - Finds all [data-word-id] spans within selection range
 * - Calls onMultiSelect with array of selected word IDs
 *
 * Shift+click selection:
 * - Tracks last selected word ID
 * - On Shift+click, selects all words between last and current word
 * - Calls onMultiSelect with word IDs in range (inclusive)
 *
 * @example
 * ```tsx
 * const { handleMouseUp, selectedRangeWords, clearSelection, handleWordClick } = useWordSelection({
 *   onMultiSelect: (wordIds) => {
 *     console.log('Selected words:', wordIds);
 *   },
 * });
 *
 * <div onMouseUp={handleMouseUp}>
 *   {words.map(word => (
 *     <span
 *       key={word.id}
 *       data-word-id={word.id}
 *       onMouseDown={(e) => handleWordClick(word.id, e)}
 *     >
 *       {word.word}
 *     </span>
 *   ))}
 * </div>
 * ```
 */
export function useWordSelection(
  options: UseWordSelectionOptions = {}
): WordSelectionReturn {
  const { onWordSelect, onWordDeselect, onMultiSelect } = options;

  const [selectedRangeWords, setSelectedRangeWords] = useState<string[]>([]);
  const [lastSelectedWord, setLastSelectedWord] = useState<string | null>(null);

  // Track word index map for range selection
  const wordIndexMapRef = useRef<Map<string, number>>(new Map());

  /**
   * Clear window selection
   */
  const clearSelection = useCallback(() => {
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
    }
    setSelectedRangeWords([]);
  }, []);

  /**
   * Handle mouse up - detect drag selection
   */
  const handleMouseUp = useCallback(() => {
    const selection = window.getSelection();

    if (!selection || selection.isCollapsed) {
      // No range selection, clear previous drag selection
      setSelectedRangeWords([]);
      return;
    }

    try {
      // Get the selection range
      const range = selection.getRangeAt(0);

      // Find all [data-word-id] spans within range
      const container = range.commonAncestorContainer;
      const parentElement =
        container.nodeType === Node.TEXT_NODE
          ? container.parentElement
          : (container as HTMLElement);

      if (!parentElement) {
        setSelectedRangeWords([]);
        return;
      }

      // Query all word spans in the container
      const wordSpans = parentElement.querySelectorAll("[data-word-id]");
      const selectedWordIds: string[] = [];

      // Check each span if it's within the selection
      wordSpans.forEach((span) => {
        if (selection.containsNode(span, true)) {
          const wordId = span.getAttribute("data-word-id");
          if (wordId) {
            selectedWordIds.push(wordId);
          }
        }
      });

      // Update selected range words
      setSelectedRangeWords(selectedWordIds);

      // Notify parent component
      if (selectedWordIds.length > 0) {
        onMultiSelect?.(selectedWordIds);
      }
    } catch (error) {
      // Selection may be invalid (e.g., across iframes)
      console.error("Error handling word selection:", error);
      setSelectedRangeWords([]);
    }
  }, [onMultiSelect]);

  /**
   * Handle word click with Shift+click range selection
   */
  const handleWordClick = useCallback(
    (wordId: string, event: React.MouseEvent) => {
      // Check if Shift key is pressed
      if (event.shiftKey && lastSelectedWord) {
        // Find word indices
        const lastIdx = wordIndexMapRef.current.get(lastSelectedWord);
        const currentIdx = wordIndexMapRef.current.get(wordId);

        if (
          lastIdx !== undefined &&
          currentIdx !== undefined &&
          lastIdx !== currentIdx
        ) {
          // Select range between last and current word (inclusive)
          const startIdx = Math.min(lastIdx, currentIdx);
          const endIdx = Math.max(lastIdx, currentIdx);

          // Build array of word IDs in range
          const wordIdsInRange: string[] = [];
          for (let i = startIdx; i <= endIdx; i++) {
            for (const [id, idx] of wordIndexMapRef.current.entries()) {
              if (idx === i) {
                wordIdsInRange.push(id);
                break;
              }
            }
          }

          // Notify parent component
          if (wordIdsInRange.length > 0) {
            onMultiSelect?.(wordIdsInRange);
          }
        }
      } else {
        // Normal click - track as last selected
        setLastSelectedWord(wordId);
        onWordSelect?.(wordId);
      }
    },
    [lastSelectedWord, onWordSelect, onMultiSelect]
  );

  /**
   * Register word IDs with their indices for range selection
   * This should be called when words are rendered
   */
  const registerWordIds = useCallback((wordIds: string[]) => {
    const newMap = new Map<string, number>();
    wordIds.forEach((id, index) => {
      newMap.set(id, index);
    });
    wordIndexMapRef.current = newMap;
  }, []);

  // Auto-register words when they change (detect via store or prop)
  // For now, we'll expose a method to register words
  useEffect(() => {
    // This is a placeholder - in practice, the parent component
    // should call registerWordIds when words are loaded
    // or we can accept wordIds as a parameter to the hook
  }, [registerWordIds]);

  return {
    handleMouseUp,
    selectedRangeWords,
    clearSelection,
    handleWordClick,
    // Expose for parent to register word IDs
    registerWordIds,
  };
}

/**
 * Export hook registration method separately for clarity
 */
export interface WordSelectionWithRegistration extends WordSelectionReturn {
  /** Register word IDs with their indices for Shift+click range selection */
  registerWordIds: (wordIds: string[]) => void;
}
