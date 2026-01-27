/**
 * TranscriptEditor component - Word and paragraph-level transcript editing interface
 *
 * Consumes Zustand store to render span-wrapped words with interactive editing.
 * Users can:
 * - Click to select words and double-click to delete/restore them
 * - Toggle between word and paragraph editing modes
 * - Drag to select multiple words
 * - Shift+click to select range of words
 * - Press Delete key to delete selected words
 * - Delete/restore entire paragraphs in paragraph mode
 */

import { useMemo, useCallback, useEffect } from "react";
import { FileText, Film, Type } from "lucide-react";
import { useTranscriptStore } from "@store/transcriptStore";
import type { TranscriptionWord, Paragraph } from "../types/transcript";
import { WordSpan } from "./WordSpan";
import { ScrollArea } from "./ui/scroll-area";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { SegmentHeader } from "./ui/segment-header";
import { cn } from "@/lib/utils";
import { useWordSelection } from "@hooks/useWordSelection";

export interface TranscriptEditorProps {
  /** Optional className for container styling */
  className?: string;
}

/**
 * Group words by clip ID for rendering
 */
interface ClipWords {
  clipId: string;
  clipName: string;
  words: TranscriptionWord[];
}

/**
 * TranscriptEditor component
 *
 * Main transcript editing interface that:
 * - Groups words by clip with headers
 * - Renders span-wrapped words using WordSpan component
 * - Provides click-to-select and double-click-to-delete interactions
 * - Shows visual feedback for deleted and selected words
 */
export function TranscriptEditor({ className }: TranscriptEditorProps) {
  // Select store state and actions
  const {
    words,
    paragraphs,
    deletedWordIds,
    selectedWordIds,
    editMode,
    toggleWordSelection,
    deleteWord,
    restoreWord,
    deleteSelectedWords,
    setEditMode,
    deleteParagraph,
    restoreParagraph,
  } = useTranscriptStore();

  // Group words by clip ID using useMemo for performance
  const clipsGrouped = useMemo(() => {
    const groups = new Map<string, ClipWords>();

    for (const word of words) {
      const clipId = word.id.split("-")[0]; // Extract clip ID from word ID
      const clipName = `Clip ${clipId}`; // Default clip name

      if (!groups.has(clipId)) {
        groups.set(clipId, {
          clipId,
          clipName,
          words: [],
        });
      }

      groups.get(clipId)!.words.push(word);
    }

    return Array.from(groups.values());
  }, [words]);

  // Handle word click - toggle selection
  const handleWordClick = useCallback(
    (word: TranscriptionWord) => {
      toggleWordSelection(word.id);
    },
    [toggleWordSelection]
  );

  // Handle word double-click - toggle deletion
  const handleWordDoubleClick = useCallback(
    (word: TranscriptionWord) => {
      if (deletedWordIds.has(word.id)) {
        restoreWord(word.id);
      } else {
        deleteWord(word.id);
      }
    },
    [deletedWordIds, deleteWord, restoreWord]
  );

  // Multi-word selection hook
  const {
    handleMouseUp,
    selectedRangeWords,
    clearSelection,
    registerWordIds,
  } = useWordSelection({
    onMultiSelect: (wordIds) => {
      // Merge with existing selections
      wordIds.forEach((id) => {
        if (!selectedWordIds.includes(id)) {
          toggleWordSelection(id);
        }
      });
    },
  });

  // Register word IDs for range selection
  useEffect(() => {
    const wordIds = words.map((w) => w.id);
    registerWordIds(wordIds);
  }, [words, registerWordIds]);

  // Handle Delete key - delete all selected words
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedWordIds.length > 0) {
          e.preventDefault();
          deleteSelectedWords();
          clearSelection();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedWordIds, deleteSelectedWords, clearSelection]);

  // Check if paragraph is deleted (all words deleted)
  const isParagraphDeleted = useCallback(
    (paragraph: Paragraph): boolean => {
      return paragraph.wordIds.every((id) => deletedWordIds.has(id));
    },
    [deletedWordIds]
  );

  // Handle paragraph deletion
  const handleDeleteParagraph = useCallback(
    (paragraphId: string) => {
      deleteParagraph(paragraphId);
    },
    [deleteParagraph]
  );

  // Handle paragraph restoration
  const handleRestoreParagraph = useCallback(
    (paragraphId: string) => {
      restoreParagraph(paragraphId);
    },
    [restoreParagraph]
  );

  // Combine selected IDs from store and drag selection
  const allSelectedIds = useMemo(() => {
    const combined = [...selectedWordIds, ...selectedRangeWords];
    return Array.from(new Set(combined));
  }, [selectedWordIds, selectedRangeWords]);

  const hasWords = words.length > 0;

  return (
    <aside
      className={cn(
        "w-[320px] border-r border-border bg-card flex flex-col shrink-0",
        className
      )}
    >
      {/* Header */}
      <div className="h-12 border-b border-border px-4 flex items-center justify-between shrink-0">
        <h2 className="font-semibold text-sm flex items-center gap-2">
          <FileText className="w-4 h-4 text-muted-foreground" />
          Transcript Editor
        </h2>

        {/* Mode toggle */}
        {hasWords && (
          <div className="flex items-center gap-1">
            <Button
              variant={editMode === "word" ? "default" : "ghost"}
              size="sm"
              onClick={() => setEditMode("word")}
              className="h-7 px-3 text-xs"
              title="Edit individual words"
            >
              <Type className="w-3 h-3 mr-1" />
              Word
            </Button>
            <Button
              variant={editMode === "paragraph" ? "default" : "ghost"}
              size="sm"
              onClick={() => setEditMode("paragraph")}
              className="h-7 px-3 text-xs"
              title="Edit by paragraph"
            >
              <FileText className="w-3 h-3 mr-1" />
              Paragraph
            </Button>
          </div>
        )}
      </div>

      {/* Stats */}
      {hasWords && (
        <div className="px-3 py-2 border-b border-border flex gap-2 flex-wrap shrink-0">
          <Badge variant="secondary" className="text-xs">
            {words.length} words
          </Badge>
          {deletedWordIds.size > 0 && (
            <Badge variant="destructive" className="text-xs">
              {deletedWordIds.size} deleted
            </Badge>
          )}
          {selectedWordIds.length > 0 && (
            <Badge variant="secondary" className="text-xs">
              {selectedWordIds.length} selected
            </Badge>
          )}
        </div>
      )}

      {/* Transcript Content */}
      <ScrollArea className="flex-1">
        <div className="p-4">
          {!hasWords ? (
            <div className="flex flex-col items-center justify-center h-48 text-center">
              <FileText className="w-12 h-12 text-muted-foreground mb-3 opacity-30" />
              <p className="text-sm text-muted-foreground mb-1">
                No transcript available
              </p>
              <p className="text-xs text-muted-foreground">
                Import a video to start transcription
              </p>
            </div>
          ) : editMode === "paragraph" ? (
            /* Paragraph mode rendering */
            <div className="space-y-3" onMouseUp={handleMouseUp}>
              {paragraphs.map((paragraph) => {
                const paragraphWords = words.filter((w) =>
                  paragraph.wordIds.includes(w.id)
                );

                if (paragraphWords.length === 0) return null;

                const isDeleted = isParagraphDeleted(paragraph);

                return (
                  <div key={paragraph.id}>
                    <SegmentHeader
                      paragraph={paragraph}
                      isDeleted={isDeleted}
                      onDelete={handleDeleteParagraph}
                      onRestore={handleRestoreParagraph}
                    />
                    <div className="text-sm leading-relaxed pl-3 py-2">
                      {paragraphWords.map((word) => (
                        <WordSpan
                          key={word.id}
                          word={word}
                          isDeleted={deletedWordIds.has(word.id)}
                          isSelected={allSelectedIds.includes(word.id)}
                          onClick={handleWordClick}
                          onDoubleClick={handleWordDoubleClick}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Word mode rendering */
            <div className="space-y-4" onMouseUp={handleMouseUp}>
              {/* Render words grouped by clip */}
              {clipsGrouped.map((clip) => (
                <div key={clip.clipId}>
                  {/* Clip header */}
                  <div className="flex items-center gap-2 mb-2 pb-1 border-b border-border/50">
                    <Film className="w-3 h-3 text-muted-foreground" />
                    <span className="text-xs font-medium text-muted-foreground">
                      {clip.clipName}
                    </span>
                    <Badge variant="outline" className="text-xs">
                      {clip.words.length} words
                    </Badge>
                  </div>

                  {/* Words */}
                  <div className="text-sm leading-relaxed">
                    {clip.words.map((word) => (
                      <WordSpan
                        key={word.id}
                        word={word}
                        isDeleted={deletedWordIds.has(word.id)}
                        isSelected={allSelectedIds.includes(word.id)}
                        onClick={handleWordClick}
                        onDoubleClick={handleWordDoubleClick}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}
