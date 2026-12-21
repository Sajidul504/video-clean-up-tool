# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

```bash
# Development
npm run tauri:dev          # Run Tauri in dev mode (frontend + Rust backend with hot reload)

# Building
npm run build              # Build frontend for production
npm run tauri:build        # Build full Tauri application for distribution
npm run tauri:installer    # Windows installer for other PCs: FFmpeg included, any AVX2 processor

# Testing
npm run test               # Run Jest tests once
npm run test:watch         # Run tests in watch mode
npm run test:coverage      # Generate coverage report

# Type checking
npm run lint               # Run TypeScript type checking (tsc --noEmit)

# Rust backend tests
cd src-tauri && cargo test          # Run Rust unit tests
cd src-tauri && cargo clippy        # Rust linter
```

### Graphics card support

Whisper runs on the graphics card through Vulkan when the crate is built with the `gpu` feature. `src-tauri/tauri.windows.conf.json` turns it on for `npm run tauri:dev` and `npm run tauri:build` on Windows. Plain `cargo test` builds without it. `services/gpu.rs` chooses the card and falls back to the processor. It also asks the driver for a low priority, so the screen and other programs go first while Whisper runs; that needs the patched whisper.cpp in `src-tauri/vendor/` (see its README). Before Large or Medium runs on battery, the app warns and lets the person switch to Small (`src/hooks/useBatteryWarning.ts`).

Building with it needs the [Vulkan SDK](https://vulkan.lunarg.com/) 1.4.335 (`VULKAN_SDK`; 1.4.370 refuses the shaders of whisper.cpp 1.8.3), and on Windows a short build path: its nested CMake project goes over the 260 character limit otherwise. Set `target-dir`, `CMAKE_GENERATOR = 'Ninja'` and `CMAKE_PROGRAM_PATH` in `src-tauri/.cargo/config.toml`.

**Running a single test:** Append the test name pattern: `npm test -- --testNamePattern="useTauriCommand"`

## Architecture Overview

This is a **Tauri 2 desktop application** for video editing with ML-powered filler word removal. The architecture follows a strict **ultra-low-latency pattern** designed for sub-100ms window rendering and non-blocking video processing.

### Four-Layer Architecture

1. **Presentation Layer** (`src/`) - React 19 + TypeScript UI with canvas-based timeline rendering
2. **IPC Bridge** - Tauri commands for secure frontend-to-Rust communication
3. **Business Logic** (`src-tauri/src/services/`) - Rust services for video/audio processing
4. **Data Layer** - Local file system, FFmpeg bundled statically

### Critical Performance Pattern

**All Tauri commands must return immediately (< 5ms expected).** Long-running operations spawn background threads and emit progress events:

```rust
// ✅ CORRECT - Async pattern with events
#[tauri::command]
pub fn analyze_video_full(video_path: String, clip_id: String, app: AppHandle) {
    thread::spawn(move || {
        // Heavy work here...
        let _ = app.emit("analysis-complete", result);
    });
    Ok(())  // Returns immediately
}
```

Frontend uses `useTauriEvent` or `useTauriMutation` hooks to listen for events. Never poll in React.

### Tauri Commands (Rust Backend)

Commands are registered in `src-tauri/src/lib.rs` and defined in `src-tauri/src/commands/mod.rs`:

| Command | Purpose | Pattern |
|---------|---------|---------|
| `get_video_metadata` | Extract video info | Sync (fast) |
| `extract_frame` | Single thumbnail | Sync (fast) |
| `generate_waveform_async` | Audio waveform for the timeline | Async + `waveform-ready` event |
| `stitch_videos` | Combine clips | Async + progress events |
| `analyze_video_full` | Full ML analysis | Async + progress events |
| `detect_fillers_async` | Filler word detection | Async + completion event |
| `analyze_audio_async` | Silence detection | Async + completion event |

**Events emitted**: `analysis-progress`, `analysis-complete`, `analysis-error`, `filler-detection-complete`, `export-progress`, `app-ready`

### Frontend Hooks (`src/hooks/`)

- `useTauriCommand<T>` - For fast commands (< 5ms), returns data directly
- `useTauriMutation<T>` - For mutations (save, delete, update)
- `useTauriEvent` - Listen to Rust-emitted events
- `useTauriLoad` - Initial data loading on mount
- `useAnalysis` - Orchestrates the full analysis workflow

**Never use `useTauriCommand` for operations that take more than ~50ms** - the frontend will freeze.

### Module Path Aliases

Jest and TypeScript use these path aliases (configured in `jest.config.js` and `tsconfig.json`):

```ts
import { VideoClip } from "@models";        // src/models/
import { Segment } from "@types";           // src/types/
import { toastr } from "@utils/toastr";     // src/utils/
import { useTauriCommand } from "@hooks";   // src/hooks/
```

## Data Flow

1. User imports video → `import_video` command → validates MP4, extracts metadata
   - The editor works on a 360p copy (`stitch_videos`, 30 fps). The menu on the player switches what is shown to the original quality (`src/hooks/usePlaybackSource.ts`): one H.264 original plays directly, several get a copy at their own size and frame rate. Exports cut the originals.
   - Next to the time, the frame rate of playback has a light that turns red when the computer cannot keep up (`src/components/FrameRateMeter.tsx`).
2. User triggers analysis → `analyze_video_full` spawns thread → emits `analysis-progress` events
3. ML detection runs (silence + filler words; of a silence only the part over the set length) → emits `analysis-complete` with `TimelineSegment[]`
4. Timeline draws the ruler and waveform on a canvas (`src/utils/timeline-drawing.ts`), only for the visible part. Pressing it moves the playhead; the video stays paused or goes on playing as it was (`src/hooks/useScrub.ts`)
   - During playback nothing is drawn again for each new time. The player gives the time to `src/utils/playback-clock.ts`; the playhead, the times and the spoken word follow it from there. App's `currentTime` changes only when the video jumps, pauses or stops, and Pause stops the video before any drawing.
5. User toggles segments → updates `isActive` flag (non-destructive)
   - Cuts the user adds, moves or resizes on the timeline are `timelineEdits` in the transcript store. There they share undo/redo, and they are saved in the project file. Detected segments keep their original times; `applyAdjustments` puts the new ones on top.
   - `src/utils/filler-groups.ts` groups fillers by kind ("um, uh", "like", ...). A kind can be switched off as a whole, and that choice is kept for later analyses.
   - `src/utils/segment-colors.ts` has the one colour of each type of removal
6. Export → `stitch_videos` removes inactive segments, encodes to target resolution

## Key Types

- `Project` - Container for video clips and export settings
- `VideoClip` - Single video file with metadata and detected segments
- `Segment` - Detected filler word or silence (grayed out when `isActive: false`)
- `TimelineState` - Playback position, zoom level, selected segments
- `ExportSettings` - Resolution (1080p/2K/4K), quality, codec

## Constraints

- MP4 format only (H.264 codec)
- English language only for filler detection
- Max 15 minutes per video, 1 hour total project
- macOS M1+ and Windows 10/11 only

## Dependencies

**Frontend**: React 19.2, Tauri API 2.9, Vite 7.3
**Backend**: Tauri 2, FFmpeg (statically linked via `ffmpeg-next`), Tokio async runtime
**ML**: Pre-trained models (bundled, no external calls)

## Phase Status

**Phase 1 complete**: Project structure, Tauri shell, type definitions, ultra-low-latency hooks
**Next phase**: Phase 2 - Video Processing & Playback Engine
