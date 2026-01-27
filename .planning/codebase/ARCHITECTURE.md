# Architecture

**Analysis Date:** 2026-01-27

## Pattern Overview

**Overall:** Ultra-low-latency Tauri 2 desktop application

**Key Characteristics:**
- Four-layer architecture with strict separation of concerns
- Event-driven progress updates for long-running operations
- Canvas-based timeline rendering for performance
- Async commands with immediate returns (< 5ms)
- Background thread processing for heavy operations

## Layers

**Presentation Layer** (`src/`):
- Purpose: React 19 + TypeScript UI components
- Location: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/`
- Contains: React components, hooks, utilities, types
- Depends on: Tauri API, custom hooks
- Used by: End users through desktop interface

**IPC Bridge** (Tauri Commands):
- Purpose: Secure communication between frontend and backend
- Location: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src-tauri/src/commands/`
- Contains: Registered Tauri commands for video/audio processing
- Depends on: Rust services, Tauri framework
- Used by: Frontend hooks for communication

**Business Logic** (`src-tauri/src/services/`):
- Purpose: Video/audio processing and ML model management
- Location: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src-tauri/src/services/`
- Contains: Rust services for video processing, audio analysis, filler detection
- Depends on: FFmpeg, ML models, Tokio async runtime
- Used by: Commands layer for heavy computations

**Data Layer**:
- Purpose: Local file operations and ML model storage
- Location: File system, `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src-tauri/src/models/`
- Contains: FFmpeg, ML models, project data
- Depends on: Local filesystem
- Used by: Services layer for data access

## Data Flow

**Video Analysis Flow:**

1. User imports video → `getVideoMetadata` command → validates MP4, extracts metadata
2. User triggers analysis → `analyzeVideoFull` command → spawns background thread
3. Thread emits `analysis-progress` events → UI updates in real-time
4. ML detection runs (silence + filler words) → emits `analysis-complete` with `TimelineSegment[]`
5. Timeline renders segments using Canvas for performance (can handle thousands of segments)
6. User toggles segments → updates `isActive` flag (non-destructive)
7. Export → `stitchVideos` removes inactive segments, encodes to target resolution

**State Management:**
- Local state within components for UI interactions
- Event-driven updates from Rust backend
- No global state management for performance
- Immutable data flow through props and callbacks

## Key Abstractions

**Tauri Commands (IPC):**
- Purpose: Secure frontend-to-Rust communication
- Examples: `[src-tauri/src/commands/mod.rs]`
- Pattern: Asynchronous commands with immediate returns

**Custom Frontend Hooks:**
- `useTauriCommand<T>` - For fast commands (< 5ms)
- `useTauriMutation<T>` - For mutations (save, delete, update)
- `useTauriEvent` - Listen to Rust-emitted events
- `useTauriLoad` - Initial data loading on mount
- `useAnalysis` - Orchestrates the full analysis workflow

**Models:**
- `Project` - Container for video clips and export settings
- `VideoClip` - Single video file with metadata and detected segments
- `Segment` - Detected filler word or silence (grayed out when `isActive: false`)
- `TimelineState` - Playback position, zoom level, selected segments

## Entry Points

**Frontend:**
- Location: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/main.tsx`
- Triggers: Application startup
- Responsibilities: React app initialization, theme provider

**Backend:**
- Location: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src-tauri/src/lib.rs`
- Triggers: Tauri application startup
- Responsibilities: Register commands, setup plugins, background initialization

**Main Application:**
- Location: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/App.tsx`
- Triggers: User interactions, data loading
- Responsibilities: Overall app layout, component orchestration

## Error Handling

**Strategy:** Layered error handling with event propagation

**Patterns:**
- Commands return `Result<T, String>` for immediate failures
- Background threads emit error events for async failures
- Frontend hooks manage error state and display
- UI components show toast notifications for user feedback

## Cross-Cutting Concerns

**Logging:** Console logging in frontend, structured logging in Rust services
**Validation:** File validators, input sanitizers, type guards
**Authentication:** Not applicable (desktop app)

---

*Architecture analysis: 2026-01-27*