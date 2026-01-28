# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2025-01-27)

**Core value:** Text is the source of truth — delete a word from the transcript, and that video segment disappears
**Current focus:** Phase 5 - Export COMPLETE

## Current Position

Phase: 5 of 5 (Export) - COMPLETE
Plan: 4 of 4
Status: Complete
Last activity: 2026-01-28 — Completed 05-04 (Error Handling)

Progress: [██████████] 100%

## Performance Metrics

**Velocity:**
- Total plans completed: 38
- Average duration: 2.5min
- Total execution time: 1.5 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 1. Transcript Editor | 3/3 | 15min | 5min |
| 2. Timeline Sync & Preview | 12/12 | 24min | 2min |
| 3. Undo/Redo | 5/5 | 7min | 1.4min |
| 4. Project Persistence | 5/5 | 12min | 2.4min |
| 5. Export | 4/4 | 16min | 4min |

**Recent Trend:**
- Last 3 plans: 05-02 (3min), 05-03 (5min), 05-04 (8min)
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

**From 03-04 (Keyboard Shortcuts Integration):**
- Call useKeyboardShortcuts() in App component for global keyboard handler registration
- Regex-based platform detection: /mac|iphone|ipad|ipod/i.test(navigator.platform)
- Use zustand useStore directly (not 'zustand/traditional') to avoid peer dependency warnings
- Browser default undo prevented with e.preventDefault() before undo/redo operations

**From 03-05 (Persistence Integration):**
- Full transcript state persisted: words, deletedWordIds, paragraphs, editMode, selectedWordIds, pastStates, futureStates
- 1-second debounce on saves to minimize disk writes while maintaining responsiveness
- Store permissions must be declared in capabilities file: store:allow-load, store:allow-save, store:allow-set, etc.
- Load errors logged but non-blocking to prevent app startup failure

**From 04-01 (Rust Backend for Project Persistence):**
- Atomic write pattern ensures project files never corrupted on crash (temp file + sync + rename)
- ProjectFile type uses .vep extension with format version "1.0" for future migrations
- Set<string> serialized to string[] for JSON compatibility
- Tauri commands use async pattern for consistency with existing IPC commands

**From 04-02 (Recent Projects List):**
- Tauri store load() requires `{ defaults: {} }` option for TypeScript compatibility
- Manual `await store.save()` calls instead of autoSave option (follows existing pattern)
- Recent projects stored in app-data.json (shared file with transcript undo history)
- 10-entry limit with automatic oldest removal when adding new projects
- Deduplication: existing project moved to top instead of creating duplicate entry

**From 04-03 (Project Management UI):**
- Tauri dialog plugin provides native file pickers (better UX than browser dialogs)
- Combined File menu with Settings in single dropdown (reduced UI clutter)
- Recent Projects submenu shows up to 10 entries with hover activation
- Project serialization includes full temporal history for undo/redo persistence
- useTemporalStore hook provides reactive access to undo/redo state

**From 04-04 (Crash Recovery):**
- 5-minute stale threshold for lock file validity (prevents false positives on quick restarts)
- Lock file stored in platform-specific app data directory (via dirs crate)
- Autosave file consistently named `autosave.vep` in app data for crash recovery
- Session lock created immediately in Tauri setup handler before UI rendering
- Amber/warning color scheme for crash recovery dialog to indicate caution

**From 04-05 (Autosave):**
- 60-second autosave interval balances responsiveness with disk wear
- Hash-based change detection (JSON.stringify) avoids unnecessary disk writes
- 10-second cooldown after manual save prevents autosave overwriting user's explicit save
- Autosave only triggers for projects with actual content (clips or transcribed video)
- useRef pattern solves dependency cycle between useAnalysis and useProjectAutosave
- Autosave triggered automatically after transcription and analysis completion

**From 05-01 (Video Export Backend):**
- ExportSegment type defined in models/mod.rs for IPC serialization (video_path, start_time, end_time, duration)
- FFmpeg concat demuxer with inpoint/outpoint for precise segment extraction without re-encoding
- Cancellation via global AtomicBool flag shared between command and service modules
- Progress events use existing ExportProgress type with stage, progress, ETA fields
- Event names: export-progress, export-complete, export-cancelled, export-error

**From 05-02 (Export Settings UI):**
- Resolution presets map to width/height tuples for Rust backend (1080p=1920x1080, 2K=2560x1440, 4K=3840x2160)
- Quality presets use bitrate values (low=2500, medium=5000, high=8000 kbps)
- File size estimation formula: (bitrate * resolutionMultiplier * duration) / 8 = MB
- Segment gap threshold of 0.5s merges consecutive active words into single export segment
- Native file save dialog via @tauri-apps/plugin-dialog save() function

**From 05-03 (Export Progress Modal):**
- Modal prevents closing during export via handleClose guard function
- Completion state persists until user manually closes (auto-reset on close)
- Output path captured from export-complete event payload (output_path, duration, file_size)
- Progress Badge removed from TopBar in favor of full modal experience
- "Open in Folder" action uses Tauri dialog plugin with directory path

**From 05-04 (Error Handling):**
- ExportError interface with code, message, details, recoverable fields
- Error classification function converts technical errors to user-friendly messages
- ExportErrorCode type: NO_ACTIVE_CONTENT, INVALID_OUTPUT_PATH, FFMPEG_ERROR, DISK_FULL, PERMISSION_DENIED, UNKNOWN_ERROR
- Error stored as serialized JSON string in state, deserialized for external consumption
- Pre-export validation function checks video path, output path, and active content
- All errors except FFMPEG_ERROR are recoverable

### Pending Todos

None yet.

### Blockers/Concerns

None yet.

## Session Continuity

Last session: 2026-01-28
Stopped at: Phase 05 (Export) complete - all 4 plans finished
Resume file: None
