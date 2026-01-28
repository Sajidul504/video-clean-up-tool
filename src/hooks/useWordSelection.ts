/**
 * Multi-Word Selection Hook
 *
 * Enables drag and Shift+click selection across multiple words.
 * Uses Selection API for drag-based multi-word selection.
 */

import { useState, useCallback, useRef } from "react";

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
  /** Register word IDs with their indices for Shift+click range selection */
  registerWordIds: (wordIds: string[]) => void;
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
  const { onWordSelect, onMultiSelect } = options;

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
      const range = selection.getRangeAt(0);
      const wordSpans = document.querySelectorAll("[data-word-id]");
      const selectedWordIds: string[] = [];

      // Check each span if it intersects with the selection
      wordSpans.forEach((span) => {
        const wordId = span.getAttribute("data-word-id");
        if (!wordId) return;

        // Create a range for this word span to check intersection
        const spanRange = document.createRange();
        try {
          spanRange.selectNodeContents(span);
        } catch (e) {
          // Span might be empty or invalid, skip
          return;
        }

        // Check if this span intersects with the selection using multiple methods
        let isInSelection = false;

        // Method 1: intersectsNode (most reliable)
        if (range.intersectsNode(span)) {
          isInSelection = true;
        }

        // Method 2: containsNode with partial containment
        if (!isInSelection && selection.containsNode(span, true)) {
          isInSelection = true;
        }

        // Method 3: Check if span's text node overlaps with selection range
        // This is the fallback for edge cases (like last word)
        if (!isInSelection) {
          const textNodes = getTextNodes(span);
          for (const node of textNodes) {
            const nodeRange = document.createRange();
            nodeRange.selectNodeContents(node);

            const startToStart = range.compareBoundaryPoints(range.START_TO_START, nodeRange);
            const startToEnd = range.compareBoundaryPoints(range.START_TO_END, nodeRange);
            const endToStart = range.compareBoundaryPoints(range.END_TO_START, nodeRange);
            const endToEnd = range.compareBoundaryPoints(range.END_TO_END, nodeRange);

            // If selection overlaps with this text node at all
            if (startToEnd <= 0 && endToStart >= 0) {
              isInSelection = true;
              break;
            }
          }
        }

        if (isInSelection) {
          selectedWordIds.push(wordId);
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
   * Helper to get all text nodes within an element
   */
  function getTextNodes(element: Element): Text[] {
    const textNodes: Text[] = [];
    const walker = document.createTreeWalker(
      element,
      NodeFilter.SHOW_TEXT,
      null
    );
    let node;
    while ((node = walker.nextNode())) {
      textNodes.push(node as Text);
    }
    return textNodes;
  }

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

  return {
    handleMouseUp,
    selectedRangeWords,
    clearSelection,
    handleWordClick,
    registerWordIds,
  };
}
