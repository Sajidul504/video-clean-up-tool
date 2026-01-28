# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2025-01-27)

**Core value:** Text is the source of truth — delete a word from the transcript, and that video segment disappears
**Current focus:** Phase 3 - Undo/Redo

## Current Position

Phase: 3 of 5 (Undo/Redo)
Plan: 3 of 5 in current phase
Status: In progress
Last activity: 2026-01-28 — Completed 03-03 (Transient State Exclusion)

Progress: [████░░░░░░] 36%

## Performance Metrics

**Velocity:**
- Total plans completed: 21
- Average duration: 2min
- Total execution time: 0.7 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 1. Transcript Editor | 3/3 | 15min | 5min |
| 2. Timeline Sync & Preview | 12/12 | 24min | 2min |
| 3. Undo/Redo | 3/5 | 4min | 1.3min |

**Recent Trend:**
- Last 5 plans: 02-12 (verifier), 03-01 (2min), 03-03 (1min)
- Trend: Consistent

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

**From 01-01 (Transcript Store):**
- Set serialization via spread operator for immutable Zustand updates
- Temporal middleware configured with 50-state undo/redo limit
- Relative import paths for type dependencies (TypeScript @types limitation)
- Non-destructive deletion architecture: words array never mutated, only Set tracks deletions

**From 01-02 (Word-Level Editor):**
- Extracted clip ID from word ID using split("-")[0] pattern for grouping
- Used data attributes (word-id, start-time, end-time) for testing and debugging
- Conditional hover effects disabled for deleted words for better UX
- Component pattern: WordSpan (pure presentational) + TranscriptEditor (smart container)

**From 01-03 (Paragraph-Level Editing):**
- Used window.getSelection() API for drag selection (browser-native, no libraries)
- Mode toggle in component header (not settings) for quick access during editing
- Keyboard shortcuts (Delete/Backspace) for batch deletion workflow
- Paragraph deletion marks all words as deleted (non-destructive pattern)

**From 02-03 (Video Playback Fix):**
- Use canplaythrough event instead of canplay for better buffer assurance
- Check video.readyState >= HAVE_FUTURE_DATA before calling play()
- Verify video.buffered.length > 0 to ensure buffered data exists
- Reset isLoading state when videoSrc changes via dedicated useEffect

**From 02-04 (Scrubber Position Fix):**
- Word timestamps exist in original video timeline but scrubber uses effective timeline
- Created convertToEffectiveTime helper to subtract removed segment durations
- Separate handleTranscriptSeek for explicit transcript-originated seeks
- Detect original timestamps by comparing to effectiveDuration

**From 02-05 (Tiny Segments Fix):**
- Set minimum 4px width for all timeline segments for visibility
- Add 20px hover expansion for better click targets on small segments
- Conditional label display only on segments >= 30px width
- Track hoveredSegmentId state for smooth hover interactions

**From 02-07 (Enhanced Hover Expansion):**
- Increased hover expansion from 20px to 48px for obvious visibility
- Removed transition-all to make width change immediate (no animation delay)
- Added brightness-125/saturate-110 filters for additional hover feedback
- Added subtle vertical scale (scaleY 1.15) for depth perception

**From 02-08 (Video Playback Race Condition Fix):**
- Use playIntentRef pattern to track user intent independently from isPlaying prop state
- Event-driven retry: loadedmetadata and canplay handlers attempt play when video becomes ready
- Removed isPlaying from video events useEffect dependency to prevent listener detach/reattach cycle
- Sync playIntentRef in both togglePlayPause (user action) and sync useEffect (prop changes)

**From 02-09 (Within-Segment Timestamp Fix):**
- Fixed convertToEffectiveTime to compute offsetBeforeThisSegment for proper conversion
- When timestamp falls within a removed segment, iterate all prior segments to compute correct offset
- Added development-only console logging for debugging timeline conversions

**From 02-10 (Inverse Segment Generation):**
- Active content segments computed as inverse of deleted segments (not from ML)
- 'content' segment type added for active regions with isActive: true by definition
- Empty label for content segments to keep timeline visualization clean

**From 03-01 (Store Plugin Installation):**
- Used @tauri-apps/plugin-store instead of localStorage for desktop app reliability
- Set serialization via Array.from (save) and new Set (load) for deletedWordIds
- Helper functions setToArray/arrayToSet for type-safe conversions
- Tauri store load() requires defaults object in options
- Early return from loadUndoHistory if no saved history exists (no-op)

**From 03-03 (Transient State Exclusion):**
- Used Zundo partialize option to exclude selectedWordIds and editMode from undo/redo history
- PartialTranscriptState type using Omit<TranscriptStore, "selectedWordIds" | "editMode"> for type safety
- Destructuring pattern { selectedWordIds, editMode, ...rest } for clean state filtering
- Only persistent state (deletedWordIds, words, paragraphs) tracked in temporal history

### Pending Todos

None yet.

### Blockers/Concerns

None yet.

## Session Continuity

Last session: 2026-01-28
Stopped at: Completed 03-03 (Transient State Exclusion), added partialize option to temporal middleware
Resume file: None
