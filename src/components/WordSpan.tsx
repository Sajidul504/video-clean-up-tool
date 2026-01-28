/**
 * Individual word span component with interactive editing
 *
 * Provides click-to-select, click-to-seek, and double-click-to-delete functionality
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
  /** Whether this word is currently playing (during video playback) */
  isPlaying?: boolean;
  /** Click handler - toggles selection (optionally receives event for Shift detection) */
  onClick: (word: TranscriptionWord, event?: React.MouseEvent) => void;
  /** Double-click handler - toggles deletion */
  onDoubleClick: (word: TranscriptionWord) => void;
  /** Seek callback - seeks video to word's timestamp */
  onSeek?: (time: number) => void;
}

/**
 * WordSpan component
 *
 * Renders individual words with conditional styling based on state:
 * - Deleted: strikethrough, gray, reduced opacity
 * - Selected: background highlight
 * - Playing: distinctive highlight during video playback
 * - Normal: hover effect
 */
export function WordSpan({
  word,
  isDeleted,
  isSelected,
  isPlaying = false,
  onClick,
  onDoubleClick,
  onSeek,
}: WordSpanProps) {
  const handleClick = (e: React.MouseEvent) => {
    // If seek is available and not selecting, seek on click
    if (onSeek && !e.shiftKey && !isDeleted) {
      onSeek(word.startTime);
    }
    // Always trigger selection for multi-select (pass event for Shift detection)
    onClick(word, e);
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
        "inline transition-colors cursor-pointer rounded px-0.5 break-words",
        // Deleted state
        isDeleted && "line-through text-muted-foreground opacity-50",
        // Playing state (highest priority visual feedback)
        !isDeleted && isPlaying && "bg-primary text-primary-foreground font-medium",
        // Selected state (only if not deleted and not playing)
        !isDeleted && !isPlaying && isSelected && "bg-primary/20",
        // Hover state (only if not deleted, not playing, not selected)
        !isDeleted && !isPlaying && !isSelected && "hover:bg-muted"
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
