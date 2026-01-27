/**
 * TranscriptEditor component - Word-level transcript editing interface
 *
 * Consumes Zustand store to render span-wrapped words with interactive editing.
 * Users can click to select words and double-click to delete/restore them.
 */

import { useMemo, useCallback } from "react";
import { FileText, Film } from "lucide-react";
import { useTranscriptStore } from "@store/transcriptStore";
import type { TranscriptionWord } from "../types/transcript";
import { WordSpan } from "./WordSpan";
import { ScrollArea } from "./ui/scroll-area";
import { Badge } from "./ui/badge";
import { cn } from "@/lib/utils";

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
    deletedWordIds,
    selectedWordIds,
    toggleWordSelection,
    deleteWord,
    restoreWord,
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

  const hasWords = words.length > 0;

  return (
    <aside
      className={cn(
        "w-[320px] border-r border-border bg-card flex flex-col shrink-0",
        className
      )}
    >
      {/* Header */}
      <div className="h-12 border-b border-border px-4 flex items-center shrink-0">
        <h2 className="font-semibold text-sm flex items-center gap-2">
          <FileText className="w-4 h-4 text-muted-foreground" />
          Transcript Editor
        </h2>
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
          ) : (
            <div className="space-y-4">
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
                        isSelected={selectedWordIds.includes(word.id)}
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
