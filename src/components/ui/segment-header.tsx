/**
 * SegmentHeader Component
 *
 * Displays paragraph header with metadata and delete/restore actions.
 * Rendered for each paragraph in paragraph-level editing mode.
 */

import { FileText, Trash2, Undo } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Badge } from "./badge";
import type { Paragraph } from "@/types/transcript";

export interface SegmentHeaderProps {
  /** Paragraph data */
  paragraph: Paragraph;
  /** Whether all words in paragraph are deleted */
  isDeleted: boolean;
  /** Delete paragraph handler */
  onDelete: (paragraphId: string) => void;
  /** Restore paragraph handler */
  onRestore?: (paragraphId: string) => void;
}

/**
 * Format time in seconds to MM:SS
 */
function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

/**
 * Get paragraph preview text (first 50 chars)
 */
function getPreviewText(text: string): string {
  return text.length > 50 ? text.slice(0, 50) + "..." : text;
}

/**
 * SegmentHeader component
 *
 * Displays paragraph metadata and actions:
 * - Paragraph indicator icon
 * - Text preview (first 50 chars)
 * - Word count badge
 * - Duration badge (start - end time)
 * - Delete button (red if deleted, gray if not)
 * - Restore button (only shown if deleted)
 *
 * @example
 * ```tsx
 * <SegmentHeader
 *   paragraph={paragraph}
 *   isDeleted={isParagraphDeleted(paragraph)}
 *   onDelete={handleDeleteParagraph}
 *   onRestore={handleRestoreParagraph}
 * />
 * ```
 */
export function SegmentHeader({
  paragraph,
  isDeleted,
  onDelete,
  onRestore,
}: SegmentHeaderProps) {
  const wordCount = paragraph.wordIds.length;
  const duration = `${formatTime(paragraph.startTime)} - ${formatTime(
    paragraph.endTime
  )}`;

  return (
    <div
      className={cn(
        "flex items-center gap-2 py-2 px-3 border-b border-border/50",
        "hover:bg-muted/50 transition-colors",
        isDeleted && "opacity-60"
      )}
    >
      {/* Paragraph indicator */}
      <FileText
        className={cn(
          "w-4 h-4 shrink-0",
          isDeleted ? "text-muted-foreground" : "text-primary"
        )}
      />

      {/* Paragraph preview */}
      <span
        className={cn(
          "text-sm flex-1 truncate",
          isDeleted
            ? "text-muted-foreground line-through"
            : "text-foreground"
        )}
      >
        {getPreviewText(paragraph.text)}
      </span>

      {/* Word count badge */}
      <Badge
        variant="outline"
        className={cn(
          "text-xs shrink-0",
          isDeleted && "border-muted-foreground/30"
        )}
      >
        {wordCount} {wordCount === 1 ? "word" : "words"}
      </Badge>

      {/* Duration badge */}
      <Badge
        variant="secondary"
        className="text-xs shrink-0 font-mono"
        title={`Duration: ${duration}`}
      >
        {duration}
      </Badge>

      {/* Delete button */}
      {!isDeleted && (
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0 h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
          onClick={() => onDelete(paragraph.id)}
          title="Delete paragraph"
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      )}

      {/* Restore button (only if deleted) */}
      {isDeleted && onRestore && (
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0 h-7 w-7 text-primary hover:text-primary hover:bg-primary/10"
          onClick={() => onRestore(paragraph.id)}
          title="Restore paragraph"
        >
          <Undo className="w-4 h-4" />
        </Button>
      )}
    </div>
  );
}
