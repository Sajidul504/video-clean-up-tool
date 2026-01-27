# Architecture Research

**Domain:** Text-Based Video Editor (Desktop)
**Researched:** 2026-01-27
**Confidence:** HIGH

## Standard Architecture

### System Overview

```
┌─────────────────────────────────────────────────────────────────────────────────────┐
│                           PRESENTATION LAYER (React 19)                             │
├─────────────────────────────────────────────────────────────────────────────────────┤
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐   │
│  │ TranscriptEdit │  │ TimelineCanvas │  │  VideoPlayer   │  │ UndoRedoBar    │   │
│  │    (NEW)       │  │   (existing)   │  │  (existing)    │  │    (NEW)       │   │
│  └────────┬───────┘  └────────┬───────┘  └────────┬───────┘  └────────┬───────┘   │
│           │                   │                   │                   │             │
│           └───────────────────┴───────────────────┴───────────────────┘-------------│
│                                        │                                            │
│                              ┌─────────▼─────────┐                                  │
│                              │   EditHistory     │                                  │
│                              │   (Immer Patches) │                                  │
│                              └─────────┬─────────┘                                  │
├────────────────────────────────────────┼────────────────────────────────────────────┤
│                                   IPC BRIDGE (Tauri Commands)                       │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐   │
│  │ save_project   │  │ load_project   │  │export_video    │  │ auto_save      │   │
│  │    (NEW)       │  │    (NEW)       │  │  (enhance)     │  │    (NEW)       │   │
│  └────────┬───────┘  └────────┬───────┘  └────────┬───────┘  └────────┬───────┘   │
│           │                   │                   │                   │             │
├───────────┴───────────────────┴───────────────────┴───────────────────┴─────────────┤
│                           BUSINESS LOGIC (Rust Services)                              │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐   │
│  │ProjectManager  │  │VideoExporter   │  │Transcription   │  │SegmentRemover  │   │
│  │    (NEW)       │  │ (enhance)      │  │   (existing)   │  │    (NEW)       │   │
│  └────────────────┘  └────────────────┘  └────────────────┘  └────────────────┘   │
├─────────────────────────────────────────────────────────────────────────────────────┤
│                              DATA LAYER (File System)                                │
│  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐                         │
│  │ .videoproj     │  │ .videoproj.bak │  │ source_videos/ │                         │
│  │   (JSON)       │  │   (autosave)   │  │   (referenced) │                         │
│  └────────────────┘  └────────────────┘  └────────────────┘                         │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Typical Implementation |
|-----------|----------------|------------------------|
| **TranscriptEditor** | Word-level text editing with word deletion | ContentEditable div with word spans, click-to-delete |
| **EditHistoryManager** | Centralized undo/redo using Immer patches | Context provider with patches stack |
| **TimelineSegmentGenerator** | Derive video segments from word deletions | Pure function: `transcript -> segments[]` |
| **ProjectManagerService** | Rust-side project file I/O | Atomic JSON writes with backup rotation |
| **VideoExporterService** | Export with removed segments | FFmpeg with segment filter complex |
| **AutoSaveManager** | Debounced autosave coordination | Frontend throttle + Rust atomic write |

## Recommended Project Structure

```
src/
├── components/
│   ├── transcript/                    # NEW: Text-based editing
│   │   ├── TranscriptEditor.tsx       # Main editor with word spans
│   │   ├── WordSpan.tsx               # Individual word with delete handler
│   │   ├── TextEditorActions.tsx      # Toolbar (undo/redo/cut/copy)
│   │   └── index.ts
│   └── undo/
│       ├── UndoRedoBar.tsx            # NEW: Undo/redo controls
│       ├── EditHistoryProvider.tsx    # NEW: Context for history state
│       └── index.ts
├── hooks/
│   ├── useEditHistory.ts              # NEW: Immer patches history
│   ├── useTranscriptEditor.ts         # NEW: Word editing logic
│   ├── useProjectPersistence.ts       # NEW: Save/load autosave
│   └── useVideoExport.ts              # NEW: Export with segments
├── services/
│   ├── project-storage.ts             # NEW: Frontend project I/O wrapper
│   └── transcript-editor.ts            # NEW: Word-to-segment conversion
├── stores/                            # NEW: State management
│   ├── editStore.ts                   # Edit history state
│   └── projectStore.ts                # Active project state
└── types/
    ├── edit-history.ts                # NEW: Patch, command types
    └── project-file.ts                # NEW: On-disk project schema

src-tauri/src/services/
├── project_manager.rs                 # NEW: Project file CRUD
├── video_exporter.rs                  # ENHANCE: Segment-aware export
└── autosave.rs                        # NEW: Autosave coordination
```

### Structure Rationale

- **components/transcript/**: Isolates text editing concerns from existing timeline. Word spans enable click-to-delete while keeping transcript readable.
- **hooks/useEditHistory.ts**: Centralizes Immer patch management. Single source of truth for undo/redo stack across all edit types (transcript, timeline, settings).
- **stores/**: Separates stateful logic from UI components. Enables persistence without coupling to React lifecycle.
- **src-tauri/src/services/project_manager.rs**: Rust handles file I/O for reliability. Atomic writes prevent corruption on crashes.
- **src-tauri/src/services/video_exporter.rs**: Export needs segment-aware FFmpeg commands. This extends existing `video_stitcher.rs` with time-range filtering.

## Architectural Patterns

### Pattern 1: Text-as-Source-of-Truth

**What:** Transcript is the canonical state. Timeline segments are derived, not stored independently. Word deletions automatically regenerate timeline.

**When to use:** Core editing workflow. All user edits flow through transcript first.

**Trade-offs:**
- **Pro:** Single source of truth, no sync issues between text and timeline
- **Pro:** Natural user mental model (edit text, edit video)
- **Con:** Transcript required for all edits (can't just drag timeline)
- **Con:** Large transcripts (10k+ words) need efficient update strategies

**Example:**
```typescript
// Derive segments from transcript word deletions
function deriveSegments(
  transcript: TranscriptionWord[],
  originalSegments: Segment[]
): Segment[] {
  const deletedWordIds = new Set(
    transcript.filter(w => w.isDeleted).map(w => w.id)
  );

  // Mark segments as inactive if they overlap deleted words
  return originalSegments.map(segment => {
    const hasDeletedWords = transcript.some(word =>
      !word.isDeleted &&
      word.startTime >= segment.startTime &&
      word.endTime <= segment.endTime &&
      deletedWordIds.has(word.id)
    );
    return { ...segment, isActive: !hasDeletedWords };
  });
}
```

### Pattern 2: Immer Patches for Undo/Redo

**What:** Use Immer's `produceWithPatches` to capture all state changes. Maintain past (patches) and future (inversePatches) stacks.

**When to use:** All mutable operations. Project state, transcript edits, settings changes.

**Trade-offs:**
- **Pro:** Zero boilerplate undo/redo for all state changes
- **Pro:** Patches are serializable (can persist to disk)
- **Pro:** Time-travel debugging support
- **Con:** Patch stack grows with edits (need periodic checkpointing)
- **Con:** Requires all state to be immutable-friendly

**Example:**
```typescript
import { produceWithPatches, enablePatches, applyPatches } from 'immer';

enablePatches(); // Once at app startup

interface EditHistory {
  past: Patch[][];     // Stack of completed edits
  present: ProjectState;
  future: Patch[][];   // Stack of undone edits
}

function applyEdit(
  history: EditHistory,
  recipe: (draft: ProjectState) => void
): EditHistory {
  const [nextState, patches, inversePatches] = produceWithPatches(
    history.present,
    recipe
  );

  return {
    past: [...history.past, patches],
    present: nextState,
    future: [], // Clear redo stack on new edit
  };
}

function undo(history: EditHistory): EditHistory {
  if (history.past.length === 0) return history;

  const previousPatches = history.past[history.past.length - 1];
  const previousState = applyPatches(history.present, previousPatches);

  return {
    past: history.past.slice(0, -1),
    present: previousState,
    future: [previousPatches, ...history.future],
  };
}
```

### Pattern 3: Deterministic Timeline Regeneration

**What:** Timeline is a pure function of transcript. No need to store timeline edits separately.

**When to use:** After any transcript edit, timeline update, or segment toggle.

**Trade-offs:**
- **Pro:** Predictable timeline from any state
- **Pro:** Easy to test (pure functions)
- **Con:** Re-computation cost on each render (mitigate with memoization)

**Example:**
```typescript
// Pure function: transcript + base timeline -> display timeline
function computeTimeline(
  transcript: TranscriptionWord[],
  baseSegments: Segment[],
  manualToggles: Record<string, boolean>
): TimelineSegment[] {
  // Start with detected segments (ML output)
  let segments = [...baseSegments];

  // Apply manual toggles (user overrides)
  segments = segments.map(s => ({
    ...s,
    isActive: manualToggles[s.id] ?? s.isActive,
  }));

  // Apply transcript deletions (text edits remove video)
  const deletedRanges = getDeletedWordRanges(transcript);
  segments = segments.filter(s =>
    !deletedRanges.some(range =>
      rangesOverlap(s.startTime, s.endTime, range.start, range.end)
    )
  );

  return mergeAdjacentSegments(segments);
}
```

### Pattern 4: Atomic Project File Writes

**What:** Write to temp file, then atomic rename. Never corrupt the user's project.

**When to use:** All project saves (manual and autosave).

**Trade-offs:**
- **Pro:** Safe against crashes/power loss
- **Pro:** Can implement backup rotation
- **Con:** Uses 2x disk space during write
- **Con:** Requires careful temp file cleanup

**Example (Rust):**
```rust
use std::fs;
use std::path::Path;

pub fn save_project_atomic(project_path: &Path, data: &str) -> Result<(), String> {
    let temp_path = project_path.with_extension("tmp");

    // Write to temp file
    fs::write(&temp_path, data)
        .map_err(|e| format!("Failed to write temp file: {}", e))?;

    // Atomic rename
    fs::rename(&temp_path, project_path)
        .map_err(|e| format!("Failed to rename: {}", e))?;

    Ok(())
}
```

## Data Flow

### Transcript Edit Flow

```
[User clicks word to delete]
    ↓
[TranscriptEditor] → dispatch(deleteWord(wordId))
    ↓
[EditHistoryStore] → produceWithPatches(state, draft => {
    draft.transcript.words.find(w => w.id === wordId).isDeleted = true
})
    ↓
[DeriveSegments] → computeTimeline(state.transcript, state.baseSegments)
    ↓
[Timeline Canvas] → re-render with new segments
    ↓
[Video Export] → uses derived segments for FFmpeg time ranges
```

### Project Save Flow

```
[User edits OR autosave trigger]
    ↓
[EditHistoryStore] → serialize state to JSON
    ↓
[ProjectPersistence] → Tauri command: save_project(projectJson)
    ↓
[Rust ProjectManager] → save_project_atomic(path, json)
    ├─→ Write to .videoproj.tmp
    └─→ Atomic rename to .videoproj
    ↓
[Emit event] → project-saved → UI shows "Saved" indicator
```

### Undo/Redo Flow

```
[User presses Ctrl+Z]
    ↓
[UndoRedoBar] → dispatch(undo())
    ↓
[EditHistoryStore] → applyPatches(present, past.pop())
    ↓
[All subscribers] → Timeline, Transcript, Player update
    ↓
[Re-derive timeline] → computeTimeline() with new state
```

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| 10-minute video, 1k words | Baseline architecture. No optimization needed. |
| 1-hour video, 10k words | - Virtualize transcript rendering (react-window)<br>- Chunk undo history (checkpoint every 100 edits)<br>- Lazy waveform generation |
| 10-hour project, 100k words | - Store transcript in SQLite instead of memory<br>- Incremental timeline rendering<br>- Background transcription with progress UI |
| Multi-gigabyte source files | - Reference videos by path, don't embed<br>- Generate low-res proxies for editing<br>- Source file validation on project load |

### Scaling Priorities

1. **First bottleneck: Transcript rendering**
   - At ~5k words, DOM manipulation slows down.
   - Solution: Virtual scrolling (react-window or similar)
   - Timeline handles segments efficiently with Canvas already

2. **Second bottleneck: Undo/redo stack**
   - Every edit adds patches. Memory grows linearly.
   - Solution: Checkpoint every N edits, store base state + patches since
   - Serialize to disk for projects >1000 edits

3. **Third bottleneck: Export time**
   - FFmpeg must re-encode with removed segments.
   - Solution: Smart cutting (use keyframes when possible), stream copy for untouched segments

## Anti-Patterns

### Anti-Pattern 1: Dual Source of Truth

**What people do:** Store both transcript words AND timeline segments as editable state. Sync changes between them.

**Why it's wrong:** Eventually they diverge. User deletes word in transcript but timeline still shows segment. Which is correct?

**Do this instead:** Transcript is source of truth. Timeline is derived. Compute segments on-demand from transcript state.

### Anti-Pattern 2: Blocking Export Command

**What people do:** Tauri `export_video` command blocks until FFmpeg finishes. UI freezes.

**Why it's wrong:** Export can take minutes. User thinks app crashed.

**Do this instead:** Spawn thread in Rust, emit progress events. Frontend shows progress bar.

```rust
// ❌ WRONG - Blocking
#[tauri::command]
pub fn export_video(project: Project) -> Result<(), String> {
    video_exporter::export(&project)?;  // Blocks!
    Ok(())
}

// ✅ CORRECT - Async with events
#[tauri::command]
pub fn export_video_async(project: Project, app: AppHandle) -> Result<(), String> {
    thread::spawn(move || {
        match video_exporter::export_with_progress(&project, |p| {
            let _ = app.emit("export-progress", p);
        }) {
            Ok(_) => let _ = app.emit("export-complete", output_path),
            Err(e) => let _ = app.emit("export-error", e),
        }
    });
    Ok(())
}
```

### Anti-Pattern 3: In-Progress Autosave

**What people do:** Write project file directly on every keystroke. If app crashes mid-write, file is corrupted.

**Why it's wrong:** User loses work. Corrupted file may not be recoverable.

**Do this instead:** Atomic writes + debounce. Write to `.videoproj.tmp`, then rename. Only rename when complete.

```typescript
// ❌ WRONG - Write on every change
useEffect(() => {
  saveProject(state);  // Runs on every render!
}, [state]);

// ✅ CORRECT - Debounced atomic save
const debouncedSave = useMemo(
  () => debounce((state) => {
    invoke('save_project_atomic', { projectJson: JSON.stringify(state) });
  }, 2000),
  []
);

useEffect(() => {
  debouncedSave(state);
}, [state, debouncedSave]);
```

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| Whisper (ML) | Async Tauri command + events | Already implemented. Emits `transcription-complete` |
| FFmpeg | Rust ffmpeg-next crate | Bundled statically. Use for waveform, export, frame extraction |
| File System | Tauri FS plugin + Rust std::fs | Use Rust for atomic writes, FS plugin for file dialogs |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| Transcript Editor ↔ Timeline | Derived state (computeTimeline) | Unidirectional: Transcript changes → Timeline updates |
| Edit History ↔ All Components | Context + subscription pattern | Components subscribe to state, dispatch actions |
| Frontend ↔ Rust Project I/O | Tauri commands (sync) + events (async) | Save/load can be sync (fast JSON). Export is async (slow). |
| Video Player ↔ Timeline | Shared currentTime state | Timeline seeks player, player updates timeline position |

## Build Order Implications

### Phase 1: Text Editor Foundation
1. **TranscriptEditor component** - Word spans with click-to-delete
2. **TranscriptWord type** - Add `isDeleted: boolean` flag
3. **Derive segments function** - `transcript → segments` conversion

**Dependencies:** None. Can build parallel to existing timeline.

### Phase 2: Undo/Redo System
1. **EditHistoryProvider context** - Immer patches stack
2. **UndoRedoBar component** - UI controls
3. **Wrap all state updates** - Replace `setState` with `produceWithPatches`

**Dependencies:** Requires Phase 1 (need edits to undo). Must hook into existing App.tsx state.

### Phase 3: Project Persistence
1. **Rust ProjectManager service** - Atomic file I/O
2. **Tauri commands** - `save_project`, `load_project`, `get_recent_projects`
3. **Frontend ProjectStorage wrapper** - Type-safe invoke layer
4. **File menu integration** - New/Open/Save/Save As

**Dependencies:** Requires undo/redo system (persist history stack too).

### Phase 4: Enhanced Export
1. **Segment-aware FFmpeg commands** - Filter by time ranges
2. **Export progress UI** - Progress bar, time estimate
3. **Export settings dialog** - Resolution, codec, quality

**Dependencies:** Requires derived segments (Phase 1) and project persistence (save export settings).

### Phase 5: Autosave
1. **Debounced autosave trigger** - 2-5 second delay
2. **Backup file rotation** - Keep last N autosaves
3. **Recovery prompt on startup** - Detect crash, offer restore

**Dependencies:** Requires project persistence (Phase 3).

## Sources

### Architecture & Patterns
- [Immer Patches Documentation](https://immerjs.github.io/immer/patches) - HIGH confidence, official docs for undo/redo with patches
- [Undo, Redo, and the Command Pattern (esveo.com, 2025)](https://www.esveo.com/en/blog/undo-redo-and-the-command-pattern/) - MEDIUM confidence, command pattern overview
- [You Don't Know Undo/Redo (dev.to, 2024)](https://dev.to/isaachagoel/you-dont-know-undoredo-4hol) - MEDIUM confidence, deep dive on undo systems

### Text-Based Video Editing
- [Descript Official Site](https://www.descript.com/) - HIGH confidence, industry reference for text-based editing
- [Descript Video Editing Features](https://www.descript.com/video-editing) - HIGH confidence, transcript-as-editor workflow
- [How to Edit Video in a Text Editor With Descript](https://photography.tutsplus.com/tutorials/how-to-edit-video-transcripts-descript--cms-36630) - MEDIUM confidence, workflow description
- [Adobe Premiere Text-Based Editing](https://helpx.adobe.com/premiere/desktop/edit-projects/edit-video-using-text-based-editing/overview-of-text-based-editing.html) - HIGH confidence, industry standard approach

### Atomic File Operations
- [Transactionally Writing Files in Node.js (StackOverflow)](https://stackoverflow.com/questions/17047994/transactionally-writing-files-in-node-js) - HIGH confidence, atomic write pattern discussion
- [fast-write-atomic (GitHub)](https://github.com/mcollina/fast-write-atomic) - HIGH confidence, reference implementation
- [write-file-atomic (npm)](https://www.npmjs.com/package/write-file-atomic) - HIGH confidence, established library pattern

---
*Architecture research for: Text-Based Video Editor (Desktop Application)*
*Researched: 2026-01-27*
