# Roadmap: Local-First Text-Based Video Editor

## Overview

Build a Descript-style video editor where editing text edits video. The journey starts with the core transcript editor (the defining feature), adds timeline synchronization for visual feedback, implements undo/redo for safe editing, establishes project persistence with crash recovery, and completes with export to deliver the final edited video. Each phase builds on the previous: transcript edits drive timeline updates, undo protects those edits, persistence saves them, and export renders the result.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (0.5, 2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 0.5: Whisper Transcription** - Real speech-to-text with word-level timestamps [INSERTED]
- [x] **Phase 1: Transcript Editor** - Word-level text editing that drives video timeline
- [x] **Phase 2: Timeline Sync & Preview** - Visual playback synchronization and cut visualization
- [x] **Phase 3: Undo/Redo** - Edit history with cross-session persistence
- [x] **Phase 4: Project Persistence** - File-based storage with crash recovery
- [ ] **Phase 5: Export** - Render final video with transcript cuts applied

## Phase Details

### Phase 0.5: Whisper Transcription

**Goal**: Generate real speech-to-text transcriptions with word-level timestamps using Whisper

**Depends on**: Nothing

**Requirements**: TRAN-10, TRAN-11, TRAN-12

**Success Criteria** (what must be TRUE):
1. Whisper model can be downloaded automatically (tiny/base/small models)
2. Imported video is transcribed with actual speech recognition
3. Word-level timestamps are accurate for seeking
4. Transcription progress is shown to user during processing
5. User can select Whisper model size (tiny/base/small/medium/large)

**Plans**: 3 plans

Plans:
- [ ] 005-01: Enable whisper-rs dependency and implement model download
- [ ] 005-02: Implement real Whisper transcription with word-level timestamps
- [ ] 005-03: Update settings UI for model selection and download progress

**INSERTED:** 2026-01-27 - Replaces placeholder transcription with real Whisper

### Phase 1: Transcript Editor

**Goal**: Users can edit the transcript to remove video segments (text as source of truth)

**Depends on**: Nothing (validated transcription exists)

**Requirements**: TRAN-01, TRAN-02, TRAN-03, TRAN-04, TRAN-05

**Success Criteria** (what must be TRUE):
1. User can delete individual words from transcript and those video segments are marked for removal
2. User can delete entire paragraphs/sentences to remove larger video sections
3. User can switch between word-level editing mode and paragraph-level editing mode
4. Deleted words show visual indication (strikethrough or gray) but remain recoverable
5. User can select multiple words and delete them in a single action

**Plans**: 3 plans

**Completed:** 2026-01-27

Plans:
- [x] 01-01-PLAN.md — Implement Zustand store with temporal middleware for state management
- [x] 01-02-PLAN.md — Create word-level transcript editor with span-wrapped words and click-to-delete
- [x] 01-03-PLAN.md — Add paragraph mode, multi-word selection, and mode toggle

### Phase 2: Timeline Sync & Preview

**Goal**: Video playback and timeline visualize transcript edits in real-time

**Depends on**: Phase 1 (transcript edits produce timeline changes)

**Requirements**: TIME-01, TIME-02, TIME-03, TIME-04, TIME-05, EXPT-05

**Success Criteria** (what must be TRUE):
1. Clicking any word in transcript seeks video player to that timestamp
2. Video playback highlights current word in transcript during playback
3. Timeline canvas visually distinguishes cut segments from active video
4. Edits in transcript immediately reflect on timeline (bidirectional sync)
5. User can play edited video in preview mode to see cuts before exporting

**Plans**: 12 plans (4 original + 8 gap closure)

**Completed:** 2026-01-27

Plans:
- [x] 02-01: Implement click-to-seek from transcript to video player
- [x] 02-02: Add word highlighting sync during video playback
- [x] 02-03: Update timeline canvas to visualize cut segments from transcript state
- [x] 02-04: Implement preview mode that plays video respecting transcript cuts
- [x] 02-03-PLAN.md — Fix video playback blocking (canplaythrough, readyState checks)
- [x] 02-04-PLAN.md — Fix scrubber position when clicking transcript words (original-to-effective conversion)
- [x] 02-05-PLAN.md — Fix tiny timeline segments visualization (minimum 4px width, hover expansion)
- [x] 02-06-PLAN.md — Relax readyState check and add retry mechanism for video playback
- [x] 02-07-PLAN.md — Enhance timeline segment hover expansion with larger width and immediate feedback
- [x] 02-08-PLAN.md — Fix video playback race condition (playIntentRef, event listener timing)
- [x] 02-09-PLAN.md — Fix convertToEffectiveTime for within-segment timestamps
- [x] 02-10-PLAN.md — Add inverse segment generation for active content visualization

### Phase 3: Undo/Redo

**Goal**: Users can reverse and restore any transcript edit

**Depends on**: Phase 1 (edits to undo), Phase 2 (more edit types to handle)

**Requirements**: UNDO-01, UNDO-02, UNDO-03

**Success Criteria** (what must be TRUE):
1. User can press Cmd+Z to undo the last transcript edit
2. User can press Cmd+Shift+Z to redo previously undone edits
3. Undo/redo history persists across app restarts (reopening project restores undo stack)

**Plans**: 5 plans in 3 waves

**Completed:** 2026-01-27

Plans:
- [x] 03-01-PLAN.md — Install Tauri store plugin and create persistence utilities
- [x] 03-02-PLAN.md — Create reactive temporal hook and global keyboard shortcuts
- [x] 03-03-PLAN.md — Configure partialize to exclude transient state from history
- [x] 03-04-PLAN.md — Integrate keyboard shortcuts in App.tsx
- [x] 03-05-PLAN.md — Integrate persistence in App.tsx (load on mount, save on change)

### Phase 4: Project Persistence

**Goal**: Users can save, load, and recover projects with all edits intact

**Depends on**: Phase 3 (undo stack must be serialized)

**Requirements**: PERS-01, PERS-02, PERS-03, PERS-04, PERS-05, PERS-06, RECV-01, RECV-02

**Success Criteria** (what must be TRUE):
1. User can save project to file via menu or keyboard shortcut
2. User can open existing project and resume exactly where they left off
3. Project files use JSON format with atomic writes (no corruption on crash)
4. User can create new project with name and description
5. Recent projects list shows previously opened projects for quick access
6. App detects crash on startup and offers recovered project version

**Plans**: 5 plans in 3 waves

**Completed:** 2026-01-27

Plans:
- [x] 04-01-PLAN.md — Atomic project file save/load with Rust service
- [x] 04-02-PLAN.md — Recent projects list with Tauri store
- [x] 04-03-PLAN.md — New project dialog and File menu integration
- [x] 04-04-PLAN.md — Crash recovery with lock file pattern
- [x] 04-05-PLAN.md — Autosave with change detection

### Phase 5: Export

**Goal**: Users can render the final edited video with all transcript cuts applied

**Depends on**: Phase 2 (derived timeline segments), Phase 4 (export settings persistence)

**Requirements**: EXPT-01, EXPT-02, EXPT-03, EXPT-04

**Success Criteria** (what must be TRUE):
1. User can render final video with all cut segments removed
2. User can select export preset (1080p, 2K, 4K) before rendering
3. Export shows real-time progress indicator with time estimate
4. User can cancel export while in progress

**Plans**: 4 plans in 3 waves

Plans:
- [ ] 05-01-PLAN.md — Implement FFmpeg segment extraction and concatenation for export
- [ ] 05-02-PLAN.md — Create export settings dialog with resolution/quality presets
- [ ] 05-03-PLAN.md — Build export progress modal with real-time updates and cancellation
- [ ] 05-04-PLAN.md — Add comprehensive error handling with user-friendly messages

**Wave Structure:**
- Wave 1: 05-01 (Rust backend export service)
- Wave 2: 05-02, 05-03 (Settings UI + Progress modal - parallel with 05-01, 05-03 builds on 05-02)
- Wave 3: 05-04 (Error handling - depends on 05-03 completion to avoid merge conflicts)

## Progress

**Execution Order:**
Phases execute in numeric order: 0.5 -> 1 -> 2 -> 3 -> 4 -> 5

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 0.5. Whisper Transcription | 3/3 | Complete | 2026-01-27 |
| 1. Transcript Editor | 3/3 | Complete | 2026-01-27 |
| 2. Timeline Sync & Preview | 12/12 | Complete | 2026-01-27 |
| 3. Undo/Redo | 5/5 | Complete | 2026-01-27 |
| 4. Project Persistence | 5/5 | Complete | 2026-01-27 |
| 5. Export | 0/4 | Not started | - |
