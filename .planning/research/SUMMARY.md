# Project Research Summary

**Project:** Text-Based Video Editor (Descript Alternative)
**Domain:** Local-first desktop video editing with transcript-driven workflow
**Researched:** 2025-01-27
**Confidence:** HIGH

## Executive Summary

Text-based video editing has moved from experimental to mainstream. Adobe Premiere Pro 2025 and DaVinci Resolve 20 both now feature transcript-based editing, validating the "text as source of truth" paradigm. Research reveals clear table stakes: word-level transcript editing, one-click filler word removal, timeline synchronization, and autosave are non-negotiable. The competitive landscape shows all major players use cloud-based transcription with opaque project formats—creating differentiation opportunities for local-first architecture and transparent JSON-based projects.

The recommended approach builds on the existing Phase 1 foundation (Tauri 2 + Rust + Whisper ML) by adding a **custom word-level transcript editor** using Zustand with zundo for undo/redo. Critically, research identifies five catastrophic pitfalls that ship-killing products encounter: timestamp drift from floating-point timebase errors, project file corruption from non-atomic writes, undo/redo memory leaks from storing state snapshots instead of patches, timeline regeneration performance collapse from O(n²) algorithms, and asset path breaking when project folders move. Prevention strategies are well-documented: use integer nanosecond timestamps, atomic temp-file-write-rename pattern, Immer patches for undo, incremental timeline updates, and relative asset paths copied into project folders.

The research suggests a **five-phase roadmap** starting with transcript editor foundation, then undo/redo system, project persistence with atomic writes, enhanced export, and finally autosave with crash recovery. This order follows the feature dependency graph: transcript editing enables derived timeline segments, which enable undo/redo, which enables persistence. Major risk areas needing deeper phase-specific research include timestamp drift handling for multi-cut scenarios, FFmpeg segment filtering for export, and undo stack serialization for cross-session persistence.

## Key Findings

### Recommended Stack

Build on existing Zustand state management with **zundo** (temporal middleware) for undo/redo. Research recommends custom `<div contentEditable>` with span-wrapped words rather than heavy rich text frameworks (Slate, Lexical, Tiptap) which are overkill for plain transcript editing. Use **@tauri-apps/plugin-store** for JSON project persistence with atomic writes, and **usehooks-ts** for autosave debouncing. For large projects (1hr+), consider **zustand-travel** with Mutative for 10x better performance than Immer.

**Core technologies:**
- **Zustand + zundo**: State management with diff-based undo/redo — lightweight, minimal boilerplate, proven pattern
- **Custom contentEditable editor**: Word-level spans with metadata — avoids rich text framework complexity, better performance for thousands of words
- **Tauri Store plugin**: Official JSON persistence — auto-save support, atomic writes, no size limits
- **Immer (optional)**: Immutable state updates with patches — enables patch-based undo, complex nested updates

### Expected Features

**Must have (table stakes):**
- Word-level transcript editing — delete text removes corresponding video (core value prop)
- Playback synchronization — click-to-seek, word highlighting during playback (user expectation)
- Basic undo/redo — Cmd+Z support for transcript edits (usability requirement)
- Project save/load — file-based persistence (data protection)
- Video export — 1080p H.264 minimum (output requirement)
- Autosave — prevent data loss (trust requirement)
- Filler word removal — one-click detection (already implemented)

**Should have (competitive):**
- Persistent undo across sessions — reopen project, undo yesterday's edits (differentiator: competitors are session-only)
- Crash recovery validation — detect corruption, offer repair (Adobe users report corrupted projects)
- Transparent project format — JSON = human-readable, git-friendly (competitors use opaque binary)
- Local-first architecture — no cloud dependency (Descript requires cloud for some features)

**Defer (v2+):**
- Multiple speakers — speaker diarization (complexity increase)
- Search and replace — bulk text edits (power user feature)
- AI voice cloning — ethical concerns, robotic output (anti-feature)
- Real-time collaboration — massive complexity, requires cloud (use file-sharing instead)

### Architecture Approach

Research validates a **text-as-source-of-truth** pattern where transcript is canonical state and timeline segments are derived via pure functions. The recommended architecture adds a **TranscriptEditor** component with word spans, **EditHistoryProvider** using Immer patches, **ProjectManagerService** in Rust for atomic file I/O, and **AutoSaveManager** for debounced persistence. Critical pattern: never store both transcript and timeline as editable state—derive timeline on-demand to prevent desync. All Tauri commands must follow async pattern with progress events (no blocking operations).

**Major components:**
1. **TranscriptEditor** — Word-level text editing with click-to-delete spans and timestamp metadata
2. **EditHistoryManager** — Centralized undo/redo using Immer patches (not state snapshots)
3. **TimelineSegmentGenerator** — Pure function deriving video segments from transcript deletions
4. **ProjectManagerService** — Rust-side atomic JSON writes with temp file + rename pattern
5. **AutoSaveManager** — Debounced autosave coordination with crash recovery detection

### Critical Pitfalls

**Top 5 ship-killing pitfalls:**

1. **Transcript-video desync from timestamp drift** — Use integer nanosecond timebase, store original source timestamps separately, validate sync on export. Floating-point seconds accumulate errors across multiple edits.

2. **Project file corruption from partial writes** — Atomic write pattern: write to `.tmp`, `fsync()`, then `rename()` over target. Never write directly to project file.

3. **Undo/redo memory leaks and state desync** — Use command pattern with reversible operations (not full state snapshots), cap undo stack at 100-500 operations, store inverse operations.

4. **Timeline regeneration performance collapse** — O(n²) algorithms make editing sluggish. Use incremental updates, off-main-thread calculation, debounce regeneration to 100-300ms, target <100ms for typical projects.

5. **Asset path breaking on project move** — Copy assets into project folder on import, use relative paths, validate assets on open. Never store absolute paths.

## Implications for Roadmap

Based on combined research, suggested phase structure:

### Phase 2: Text-Based Transcript Editor Foundation

**Rationale:** This is the core value prop and foundational dependency for all other features. Must be built before undo/redo (needs edits to undo) and persistence (needs transcript state). Research confirms word-level editing is table stakes—missing this = incomplete product.

**Delivers:** Custom contentEditable transcript editor with word spans, click-to-delete functionality, `isDeleted` flag on `TranscriptionWord`, and `deriveSegments()` pure function for timeline generation.

**Addresses:** Word-level transcript editing (table stakes), timeline synchronization (table stakes)

**Avoids:** Timeline regeneration performance collapse by implementing incremental updates and debouncing from day one

**Implementation notes:**
- Use `<div contentEditable={false}>` with span-wrapped words (not rich text framework)
- Store timestamps as nanoseconds (not floating-point seconds)
- Implement `computeTimeline()` as pure function for testability
- Virtualize rendering if transcript exceeds 5,000 words

### Phase 3: Undo/Redo System with Edit History

**Rationale:** Depends on Phase 2 (needs transcript edits to undo). Research shows session-only undo is universal gap in competitors—persistent undo across sessions is a differentiator. Must come before persistence (needs to serialize undo stack).

**Delivers:** EditHistoryProvider context using Immer patches, UndoRedoBar component, command pattern for reversible operations, undo stack size limiting (100-500 operations).

**Uses:** Zustand + zundo (or zustand-travel for performance), Immer patches

**Implements:** Architecture Pattern 2 (Immer Patches for Undo/Redo)

**Avoids:** Undo/redo memory leaks by storing inverse operations, not state snapshots. State desync by including state hash validation.

**Implementation notes:**
- Use `produceWithPatches()` from Immer to capture all changes
- Store past (patches) and future (inversePatches) stacks
- Cap stack size to prevent memory explosion
- Document which operations are undoable vs. not

### Phase 4: Project Persistence with Atomic Writes

**Rationale:** Depends on Phase 3 (needs to persist undo stack). Research shows project file corruption is catastrophic—users abandon tools after one data loss incident. Atomic writes must be in first implementation, not added later.

**Delivers:** Rust ProjectManager service with atomic writes, Tauri commands (`save_project`, `load_project`, `get_recent_projects`), frontend ProjectStorage wrapper, file menu integration, JSON project format.

**Uses:** @tauri-apps/plugin-store, Rust tempfile crate for atomic operations

**Implements:** Architecture Pattern 4 (Atomic Project File Writes)

**Avoids:** Project file corruption by using temp-file-write-rename pattern. Asset path breaking by copying assets into project folder and using relative paths.

**Implementation notes:**
- Write to `.videoproj.tmp`, `fsync()`, then atomic rename
- Copy source videos into `project/assets/` on import
- Store paths relative to project root
- Include file integrity checksum (SHA-256)
- Validate JSON before replacing target file

**Project file structure:**
```
MyProject.videoproj/
├── project.json          # Metadata, clip list, export settings
├── transcript.json       # Word-level transcription data
├── edits.json           # Command log (undo/redo source of truth)
├── autosave/            # Auto-saved versions
└── assets/              # Copied video files
```

### Phase 5: Enhanced Export with Segment Removal

**Rationale:** Depends on Phase 2 (derived segments) and Phase 4 (save export settings). Export is the final output—without it, users can't use their edited videos. Research shows export must handle removed segments from transcript edits.

**Delivers:** Segment-aware FFmpeg commands, export progress UI with time estimates, export settings dialog (resolution, codec, quality), sync validation on export.

**Uses:** FFmpeg with segment filter complex, existing `stitch_videos` command

**Implements:** Async Tauri command with progress events (non-blocking)

**Avoids:** Blocking export command (use thread + events), transcript-video desync in export (validate timestamps)

**Implementation notes:**
- Spawn thread in Rust, emit `export-progress` events
- Filter by time ranges from derived segments
- Validate sync: assert `endTime - startTime == expectedDuration ± 1 frame`
- Support 1080p (minimum), 2K, 4K presets

### Phase 6: Autosave with Crash Recovery

**Rationale:** Depends on Phase 4 (persistence infrastructure). Research shows autosave is table stakes—users expect it since 2010s. Crash recovery is critical for trust (Adobe users report corruption issues).

**Delivers:** Debounced autosave trigger (2-5 second delay), backup file rotation (keep last N autosaves), crash detection on startup, recovery prompt dialog.

**Uses:** usehooks-ts `useDebounceCallback`, Rust atomic writes

**Implements:** Architecture Pattern 4 (atomic writes) for autosave files

**Avoids:** Auto-save vs manual save conflicts by tracking save-in-progress flag. Missing recovery by checking for autosave files on startup.

**Implementation notes:**
- Debounce 2-5 seconds after edit stops
- Track save-in-progress flag to prevent concurrent writes
- On manual save: cancel pending autosave, execute immediately
- Keep 3-5 rolling autosave snapshots
- On startup: check for autosave files, prompt user

### Phase Ordering Rationale

**Why this order:**
- Follows feature dependency graph from FEATURES.md: Transcript Editor → Undo/Redo → Persistence → Export → Autosave
- Each phase builds on previous: can't undo edits that don't exist, can't persist undo stack that isn't implemented
- Addresses highest-risk pitfalls early: timestamp drift in Phase 2, corruption in Phase 4

**Why this grouping:**
- Phase 2: Core text editing (independent, can parallel with existing timeline)
- Phase 3: State management layer (enables persistence)
- Phase 4: Data layer (foundation for autosave)
- Phase 5: Output layer (depends on derived segments from Phase 2)
- Phase 6: Safety net (depends on persistence from Phase 4)

**How this avoids pitfalls:**
- Phase 2: Integer nanosecond timestamps prevent drift
- Phase 3: Patch-based undo prevents memory leaks
- Phase 4: Atomic writes prevent corruption
- Phase 5: Export validation prevents desync in output
- Phase 6: Autosave + recovery prevent data loss

### Research Flags

**Phases likely needing deeper research during planning:**

- **Phase 3 (Undo/Redo)**: Complex state management with Immer patches—need to research exact patterns for cross-session persistence and undo stack serialization. Multiple approaches exist (patches vs. command pattern vs. hybrid).

- **Phase 5 (Export)**: FFmpeg segment filtering for removed transcript sections is technically complex. Need to research exact FFmpeg command syntax for time-range filtering and keyframe alignment to prevent re-encoding entire video.

- **Phase 2 (Transcript Editor)**: Large transcript performance (15,000+ words) needs virtualization strategy research. React-window vs. react-virtuoso vs. custom Canvas rendering—need to benchmark.

**Phases with standard patterns (skip research-phase):**

- **Phase 4 (Persistence)**: Atomic file writes and JSON storage are well-documented patterns. Tauri Store plugin has official docs. Rust tempfile crate is standard.

- **Phase 6 (Autosave)**: Debouncing and crash recovery are standard patterns. Autosave implementation is straightforward given Phase 4 infrastructure.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Official docs for zundo, Tauri Store, Immer. Multiple verified sources on contentEditable pattern. |
| Features | HIGH | Major players (Adobe, DaVinci) validate text-based editing. Product reviews confirm table stakes. |
| Architecture | HIGH | Patterns from official Immer docs, Adobe/Premiere architecture articles. Academic papers on text-based editing. |
| Pitfalls | MEDIUM-HIGH | Official docs for atomic writes. Community reports on corruption/desync. Some inference on prevention strategies. |

**Overall confidence:** HIGH

All critical recommendations backed by official documentation or verified community sources. Stack choices proven in production. Architecture patterns validated by academic research and industry implementations. Pitfall prevention strategies grounded in documented best practices.

### Gaps to Address

**Uncertain areas requiring validation during implementation:**

- **Timestamp drift handling**: Research shows drift accumulation is critical, but exact compensation strategy needs implementation validation. Plan to test with 50+ word deletions on 20+ minute videos and measure sync accuracy.

- **Undo stack serialization**: zundo/zustand-travel support patches in-memory, but cross-session persistence needs custom implementation. Plan to prototype `edits.json` format and test replay correctness.

- **Large transcript performance**: Research indicates 5,000+ words requires virtualization, but exact performance threshold depends on DOM complexity. Plan to benchmark with 10k and 15k word transcripts to determine break point.

- **Export segment filtering**: FFmpeg command syntax for segment removal not specified in research. Plan to test `filter_complex` with time ranges and measure re-encoding performance.

**How to handle:**
- Create spike tasks during Phase 2-3 planning for timestamp drift and undo serialization
- Benchmark large transcript rendering in Phase 2 before committing to virtualization approach
- Prototype export commands early in Phase 5 to validate technical feasibility

## Sources

### Primary (HIGH confidence)
- **zundo (charkour/zundo)** — Temporal middleware API, Zustand v5 compatibility, TypeScript examples
- **Immer (immerjs.github.io)** — enablePatches for undo/redo, produceWithPatches API, patch documentation
- **Tauri Store Plugin (v2.tauri.app)** — Official key-value storage API, autoSave configuration, permissions
- **Adobe Premiere Pro - Recover projects after a crash** — Official Adobe crash recovery documentation, autosave best practices
- **Adobe Premiere Pro - Text-Based Editing** — Official docs confirming transcript-driven editing workflow
- **Apple Core App Behaviors - Document-based apps** — Official Apple guidelines for auto-save and atomic writes
- **Blackmagic DaVinci Resolve 20 - Press Release** — Official announcement of transcript tracks feature

### Secondary (MEDIUM confidence)
- **zustand-travel (mutativejs/zustand-travel)** — Mutative-powered undo/redo, JSON Patch storage, performance benchmarks
- **Travels (mutativejs/travels)** — Core undo/redo library, framework-agnostic patterns, persistence guide
- **Descript Official Site** — Industry reference for text-based editing, feature set
- **How to avoid conflict between AutoSave and Manual Save (StackOverflow)** — Save coordination patterns
- **Atomic File Writes on Windows** — Detailed implementation of atomic writes (11-step algorithm)
- **Avoiding corrupting JSON during save (StackOverflow)** — Atomic write pattern for JSON
- **BBC React Transcript Editor** — Reference implementation for transcript editing
- **Autosave design pattern (ui-patterns.com)** — UX patterns for autosave functionality
- **Super Editor - Undo/Redo Design Thoughts** — Undo/redo implementation patterns

### Tertiary (LOW confidence)
- **Adobe Community - Premiere Pro 2025 project file corrupted** — User reports of 2025 corruption issues (signals, not patterns)
- **Reddit - Descript honest review** — User feedback on performance issues (anecdotal)
- **Reddit - Premiere Pro 2025 slow text panel** — Transcript panel performance issues (anecdotal)
- **A Conflict-Free Replicated JSON Datatype (arXiv)** — CRDT approach for JSON (academic, may be overkill)

---
*Research completed: 2025-01-27*
*Ready for roadmap: yes*
