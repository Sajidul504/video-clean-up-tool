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
 * - Click to seek video to word timestamp
 * - See current word highlighted during playback, and kept in view like song lyrics
 */

import { useMemo, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { FileText, Film, LocateFixed, Type, Video } from "lucide-react";
import { useTranscriptStore } from "@store/transcriptStore";
import type { TranscriptionWord, Paragraph } from "../types/transcript";
import { WordSpan } from "./WordSpan";
import { ScrollArea } from "./ui/scroll-area";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { SegmentHeader } from "./ui/segment-header";
import { cn } from "@/lib/utils";
import { useWordSelection } from "@hooks/useWordSelection";
import { useFollowScroll } from "@hooks/useFollowScroll";
import { toSourceTime } from "@utils/edit-ranges";
import { playbackClock, type PlaybackPosition } from "@utils/playback-clock";

export interface TranscriptEditorProps {
  /** Optional className for container styling */
  className?: string;
  /** Callback to switch to clips mode */
  onSwitchToClips?: () => void;
  /** Current video playback time for word highlighting (effective time) */
  currentTime?: number;
  isPlaying?: boolean;
  /** Callback to seek video to a specific timestamp */
  onSeek?: (time: number) => void;
  /** Removed segments for time conversion */
  removedSegments?: Array<{ start: number; end: number }>;
}

/** Finds the element of a word in the list */
const wordSelector = (id: string) => `[data-word-id="${CSS.escape(id)}"]`;

/** The word being spoken, and the last one that started: in a pause only the second exists */
function findWords(words: TranscriptionWord[], sourceTime: number) {
  let last: TranscriptionWord | undefined;
  for (const word of words) {
    if (word.startTime <= sourceTime && (!last || word.startTime >= last.startTime)) last = word;
  }
  last ??= words[0];
  const spoken = last && sourceTime >= last.startTime && sourceTime < last.endTime;
  return { spokenId: spoken ? last.id : null, lastId: last?.id ?? null };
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
export function TranscriptEditor({
  className,
  onSwitchToClips,
  currentTime = 0,
  isPlaying = false,
  onSeek,
  removedSegments = [],
}: TranscriptEditorProps) {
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
    clearSelection,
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

  // Handle word click - toggle selection (clears others first unless Shift held)
  const handleWordClick = useCallback(
    (word: TranscriptionWord, event?: React.MouseEvent) => {
      const isShiftKey = event?.shiftKey || false;

      // If not holding Shift, clear other selections first
      if (!isShiftKey && selectedWordIds.length > 0 && !selectedWordIds.includes(word.id)) {
        clearSelection();
      }

      toggleWordSelection(word.id);
    },
    [toggleWordSelection, clearSelection, selectedWordIds]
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
    registerWordIds,
  } = useWordSelection({
    onMultiSelect: (wordIds) => {
      // Clear current selection and select only the new range
      const currentStore = useTranscriptStore.getState();
      const toDeselect = currentStore.selectedWordIds.filter(id => !wordIds.includes(id));
      const toSelect = wordIds.filter(id => !currentStore.selectedWordIds.includes(id));

      // First deselect words not in range
      toDeselect.forEach(id => toggleWordSelection(id));
      // Then select words in range
      toSelect.forEach(id => toggleWordSelection(id));
    },
  });

  // Register word IDs for range selection
  useEffect(() => {
    const wordIds = words.map((w) => w.id);
    registerWordIds(wordIds);
  }, [words, registerWordIds]);

  // Handle Delete key - delete all selected words, Escape to clear selection
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedWordIds.length > 0) {
          e.preventDefault();
          deleteSelectedWords();
          clearSelection();
        }
      } else if (e.key === "Escape") {
        if (selectedWordIds.length > 0) {
          e.preventDefault();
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
    return new Set(combined);
  }, [selectedWordIds, selectedRangeWords]);
  const wordsById = useMemo(() => new Map(words.map((word) => [word.id, word])), [words]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const { following, follow, track } = useFollowScroll(scrollRef, isPlaying);

  // ---- The word of the video's time ----
  // While the video plays, the time comes from the playback clock many times a second.
  // Drawing thousands of words again for each would make playback stutter, so only the
  // mark on the spoken word moves (data-playing), and the list scrolls.

  const positionRef = useRef<PlaybackPosition>({ source: 0, edited: 0 });
  const highlightedRef = useRef<HTMLElement | null>(null);

  const highlight = useCallback((id: string | null) => {
    const current = highlightedRef.current;
    const shown = current?.isConnected ? current.dataset.wordId ?? null : null;
    if (shown === id) return;
    current?.removeAttribute("data-playing");
    const span = id ? scrollRef.current?.querySelector<HTMLElement>(wordSelector(id)) ?? null : null;
    span?.setAttribute("data-playing", "");
    highlightedRef.current = span;
  }, []);

  const showPosition = useCallback((playing: boolean) => {
    const { source, edited } = positionRef.current;
    const { spokenId, lastId } = findWords(words, source);
    highlight(spokenId);
    track(lastId && wordSelector(lastId), edited, playing);
  }, [words, highlight, track]);

  // A new time from the app: the video went somewhere, paused or stopped. Otherwise the
  // app still has the time at which playing started, and the clock knows better.
  const appTimeRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (currentTime === appTimeRef.current) return;
    appTimeRef.current = currentTime;
    positionRef.current = { source: toSourceTime(currentTime, removedSegments), edited: currentTime };
  }, [currentTime, removedSegments]);

  // After every drawing, which can bring new words
  useLayoutEffect(() => showPosition(isPlaying));

  useEffect(
    () =>
      playbackClock.subscribe((position) => {
        positionRef.current = position;
        showPosition(true);
      }),
    [showPosition]
  );

  const hasWords = words.length > 0;

  return (
    <aside
      className={cn(
        "w-[320px] min-w-0 max-w-full border-r border-border bg-card flex flex-col shrink-0 overflow-hidden",
        className
      )}
    >
      {/* Header */}
      <div className="h-11 border-b border-border px-2 flex items-center justify-between shrink-0 gap-1 min-w-0">
        <h2 className="font-semibold text-sm flex items-center gap-1.5 min-w-0 truncate">
          <FileText className="w-3.5 h-3.5 opacity-60 shrink-0" />
          <span className="truncate">Transcript</span>
        </h2>

        {/* Action buttons */}
        <div className="flex items-center gap-0.5 shrink-0">
          {/* Clips mode toggle */}
          <Button
            variant="ghost"
            size="sm"
            onClick={onSwitchToClips}
            className="h-7 px-2 text-xs gap-1"
            title="Switch to Clips panel"
          >
            <Video className="w-3 h-3" />
            <span className="hidden sm:inline">Clips</span>
          </Button>

          {/* Mode toggle */}
          {hasWords && (
            <>
              <Button
                variant={editMode === "word" ? "default" : "ghost"}
                size="sm"
                onClick={() => setEditMode("word")}
                className="h-7 px-2 text-xs gap-1"
                title="Edit individual words"
              >
                <Type className="w-3 h-3" />
                <span className="hidden sm:inline">Word</span>
              </Button>
              <Button
                variant={editMode === "paragraph" ? "default" : "ghost"}
                size="sm"
                onClick={() => setEditMode("paragraph")}
                className="h-7 px-2 text-xs gap-1"
                title="Edit by paragraph"
              >
                <FileText className="w-3 h-3" />
                <span className="hidden sm:inline">Para</span>
              </Button>
            </>
          )}
        </div>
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
              {selectedWordIds.filter(id => !deletedWordIds.has(id)).length} selected
            </Badge>
          )}
        </div>
      )}

      {/* Transcript Content */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <ScrollArea ref={scrollRef} className="flex-1 min-w-0">
          <div className="p-4 text-foreground min-w-0 overflow-hidden">
            {!hasWords ? (
              <div className="flex flex-col items-center justify-center h-48 text-center">
                <FileText className="w-12 h-12 opacity-30 mb-3" />
                <p className="text-sm opacity-80 mb-1">
                  No transcript available
                </p>
                <p className="text-xs opacity-60">
                  Import a video to start transcription
                </p>
              </div>
            ) : editMode === "paragraph" ? (
              /* Paragraph mode rendering */
              <div className="space-y-3 w-full" onMouseUp={handleMouseUp}>
                {paragraphs.map((paragraph) => {
                  const paragraphWords = paragraph.wordIds.flatMap((id) => wordsById.get(id) ?? []);

                  if (paragraphWords.length === 0) return null;

                  const isDeleted = isParagraphDeleted(paragraph);

                  return (
                    <div key={paragraph.id} className="w-full min-w-0">
                      <SegmentHeader
                        paragraph={paragraph}
                        isDeleted={isDeleted}
                        onDelete={handleDeleteParagraph}
                        onRestore={handleRestoreParagraph}
                      />
                      <div className="text-sm leading-relaxed pl-3 py-2 break-words w-full">
                        {paragraphWords.map((word) => (
                          <WordSpan
                            key={word.id}
                            word={word}
                            isDeleted={deletedWordIds.has(word.id)}
                            isSelected={allSelectedIds.has(word.id)}
                            onClick={handleWordClick}
                            onDoubleClick={handleWordDoubleClick}
                            onSeek={onSeek}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Word mode rendering */
              <div className="space-y-4 w-full" onMouseUp={handleMouseUp}>
                {/* Render words grouped by clip */}
                {clipsGrouped.map((clip) => (
                  <div key={clip.clipId} className="w-full min-w-0">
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
                    <div className="text-sm leading-relaxed w-full break-words">
                      {clip.words.map((word) => (
                        <WordSpan
                          key={word.id}
                          word={word}
                          isDeleted={deletedWordIds.has(word.id)}
                          isSelected={allSelectedIds.has(word.id)}
                          onClick={handleWordClick}
                          onDoubleClick={handleWordDoubleClick}
                          onSeek={onSeek}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </ScrollArea>
        {hasWords && !following && (
          <Button
            size="sm"
            onClick={follow}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 h-7 gap-1.5 rounded-full text-xs shadow-lg"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            Follow video
          </Button>
        )}
      </div>
    </aside>
  );
}
