/**
 * Individual word span component with interactive editing
 *
 * Provides click-to-select and double-click-to-delete functionality
 * for transcript editing with visual feedback.
 */

import type { TranscriptionWord } from "../types/transcript";
import { cn } from "@/lib/utils";

export interface WordSpanProps {
  /** The word to render */
  word: TranscriptionWord;
  /** Whether this word is marked for deletion */
  isDeleted: boolean;
  /** Whether this word is currently selected */
  isSelected: boolean;
  /** Click handler - toggles selection */
  onClick: (word: TranscriptionWord) => void;
  /** Double-click handler - toggles deletion */
  onDoubleClick: (word: TranscriptionWord) => void;
}

/**
 * WordSpan component
 *
 * Renders individual words with conditional styling based on state:
 * - Deleted: strikethrough, gray, reduced opacity
 * - Selected: background highlight
 * - Normal: hover effect
 */
export function WordSpan({
  word,
  isDeleted,
  isSelected,
  onClick,
  onDoubleClick,
}: WordSpanProps) {
  const handleClick = () => {
    onClick(word);
  };

  const handleDoubleClick = () => {
    onDoubleClick(word);
  };

  return (
    <span
      data-word-id={word.id}
      data-start-time={word.startTime}
      data-end-time={word.endTime}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      className={cn(
        // Base styles
        "inline transition-colors cursor-pointer rounded px-0.5",
        // Deleted state
        isDeleted && "line-through text-muted-foreground opacity-50",
        // Selected state (only if not deleted)
        !isDeleted && isSelected && "bg-primary/20",
        // Hover state (only if not deleted)
        !isDeleted && "hover:bg-muted"
      )}
      title={`${word.word} (${word.startTime.toFixed(2)}s - ${word.endTime.toFixed(2)}s)${
        word.confidence ? ` - ${Math.round(word.confidence * 100)}% confidence` : ""
      }`}
    >
      {word.word}
      {/* Add space after word unless it ends with punctuation */}
      {!/[.!?;:,]$/.test(word.word) && " "}
    </span>
  );
}
