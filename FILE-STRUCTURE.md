# File/Folder Structure

## Project: A desktop descript alternative

> This document provides AI coding tools (Windsurf, Cursor, Claude) with comprehensive knowledge about the project structure.

## Directory Tree

```
descript-alternative/
├── src/
│   ├── components/
│   │   ├── MainWindow.tsx
│   │   ├── VideoImporter.tsx
│   │   ├── TimelineEditor.tsx
│   │   ├── VideoPlayer.tsx
│   │   ├── WaveformRenderer.tsx
│   │   ├── SegmentRenderer.tsx
│   │   ├── TimelineControls.tsx
│   │   ├── SegmentList.tsx
│   │   ├── ExportDialog.tsx
│   │   ├── ProjectManager.tsx
│   │   ├── ProgressTracker.tsx
│   │   ├── ClipManager.tsx
│   │   └── SettingsPanel.tsx
│   ├── models/
│   │   ├── Project.ts
│   │   ├── VideoClip.ts
│   │   ├── Segment.ts
│   │   ├── ExportSettings.ts
│   │   ├── MLConfig.ts
│   │   └── TimelineState.ts
│   ├── services/
│   │   ├── video-processor.ts
│   │   ├── ml-processor.ts
│   │   ├── storage.ts
│   │   └── export-service.ts
│   ├── hooks/
│   │   ├── useTimeline.ts
│   │   ├── useVideoPlayer.ts
│   │   ├── useSegments.ts
│   │   └── useKeyboardShortcuts.ts
│   ├── utils/
│   │   ├── ffmpeg-helpers.ts
│   │   ├── time-formatter.ts
│   │   ├── canvas-helpers.ts
│   │   └── file-validators.ts
│   ├── store/
│   │   ├── project-store.ts
│   │   ├── timeline-store.ts
│   │   └── settings-store.ts
│   ├── types/
│   │   ├── index.ts
│   │   ├── video.types.ts
│   │   ├── segment.types.ts
│   │   └── timeline.types.ts
│   ├── styles/
│   │   ├── globals.css
│   │   ├── timeline.css
│   │   └── components.css
│   ├── App.tsx
│   ├── main.tsx
│   └── vite-env.d.ts
├── src-tauri/
│   ├── src/
│   │   ├── commands/
│   │   │   ├── mod.rs
│   │   │   ├── video.rs
│   │   │   ├── ml.rs
│   │   │   ├── export.rs
│   │   │   └── project.rs
│   │   ├── services/
│   │   │   ├── mod.rs
│   │   │   ├── ml_processor.rs
│   │   │   ├── video_processor.rs
│   │   │   ├── silence_detector.rs
│   │   │   ├── filler_detector.rs
│   │   │   └── video_stitcher.rs
│   │   ├── models/
│   │   │   ├── mod.rs
│   │   │   ├── project.rs
│   │   │   ├── segment.rs
│   │   │   └── clip.rs
│   │   ├── utils/
│   │   │   ├── mod.rs
│   │   │   ├── ffmpeg.rs
│   │   │   └── audio_extractor.rs
│   │   ├── main.rs
│   │   └── lib.rs
│   ├── models/
│   │   ├── filler-words-en.onnx
│   │   └── silence-detection.onnx
│   ├── icons/
│   │   ├── 32x32.png
│   │   ├── 128x128.png
│   │   ├── icon.icns
│   │   └── icon.ico
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   └── build.rs
├── tests/
│   ├── unit/
│   │   ├── models/
│   │   │   ├── Project.test.ts
│   │   │   ├── VideoClip.test.ts
│   │   │   └── Segment.test.ts
│   │   ├── services/
│   │   │   ├── video-processor.test.ts
│   │   │   └── ml-processor.test.ts
│   │   └── utils/
│   │       ├── time-formatter.test.ts
│   │       └── file-validators.test.ts
│   ├── integration/
│   │   ├── timeline-editor.test.tsx
│   │   ├── video-import.test.tsx
│   │   └── export-flow.test.tsx
│   ├── e2e/
│   │   ├── full-workflow.test.ts
│   │   └── multi-video-stitch.test.ts
│   └── setup.ts
├── public/
│   └── assets/
│       └── placeholder-thumbnail.png
├── .vscode/
│   └── settings.json
├── .github/
│   └── workflows/
│       ├── build.yml
│       └── test.yml
├── docs/
│   ├── architecture.md
│   ├── ml-models.md
│   └── user-guide.md
├── scripts/
│   ├── download-models.js
│   └── setup-ffmpeg.js
├── package.json
├── tsconfig.json
├── tsconfig.node.json
├── vite.config.ts
├── jest.config.js
├── .gitignore
├── .env.example
├── README.md
└── LICENSE
```

## Naming Conventions

- **Files:** kebab-case for utilities and services, PascalCase for components (e.g., VideoPlayer.tsx, video-processor.ts)
- **Folders:** kebab-case for all directories (e.g., src-tauri, key-directories)
- **Components:** PascalCase for React components and their files (e.g., TimelineEditor.tsx)
- **Tests:** Same name as file under test with .test.ts or .test.tsx suffix (e.g., Project.test.ts)

## Key Directories

### `/src/components`

React components for UI elements and features

**Example files:**
- `MainWindow.tsx`
- `TimelineEditor.tsx`
- `VideoPlayer.tsx`
- `SegmentRenderer.tsx`

### `/src/models`

TypeScript data models and interfaces for core entities

**Example files:**
- `Project.ts`
- `VideoClip.ts`
- `Segment.ts`
- `ExportSettings.ts`

### `/src/services`

Business logic and Tauri command invocations for video processing and ML

**Example files:**
- `video-processor.ts`
- `ml-processor.ts`
- `export-service.ts`

### `/src/hooks`

Custom React hooks for state management and side effects

**Example files:**
- `useTimeline.ts`
- `useVideoPlayer.ts`
- `useKeyboardShortcuts.ts`

### `/src/store`

Global state management stores using Zustand or similar

**Example files:**
- `project-store.ts`
- `timeline-store.ts`
- `settings-store.ts`

### `/src-tauri/src/commands`

Tauri command handlers exposed to frontend via IPC

**Example files:**
- `video.rs`
- `ml.rs`
- `export.rs`
- `project.rs`

### `/src-tauri/src/services`

Rust backend services for ML inference, video processing, and FFmpeg operations

**Example files:**
- `ml_processor.rs`
- `video_processor.rs`
- `silence_detector.rs`
- `filler_detector.rs`

### `/src-tauri/models`

ONNX ML models for filler word and silence detection

**Example files:**
- `filler-words-en.onnx`
- `silence-detection.onnx`

### `/tests/unit`

Unit tests for models, services, and utilities using Jest

**Example files:**
- `Project.test.ts`
- `video-processor.test.ts`
- `time-formatter.test.ts`

### `/tests/integration`

Integration tests for component interactions and workflows

**Example files:**
- `timeline-editor.test.tsx`
- `video-import.test.tsx`

### `/tests/e2e`

End-to-end tests for complete user workflows

**Example files:**
- `full-workflow.test.ts`
- `multi-video-stitch.test.ts`

## Key Files

### `/package.json`

NPM package configuration with dependencies, scripts, and metadata

**Template:**
```
Include react, react-dom, @tauri-apps/api, vite, typescript, jest, @testing-library/react
```

### `/tsconfig.json`

TypeScript compiler configuration for frontend code

**Template:**
```
Set target to ES2020, include src directory, enable strict mode, configure path aliases
```

### `/vite.config.ts`

Vite bundler configuration for development and build

**Template:**
```
Configure React plugin, define aliases, set build output directory
```

### `/jest.config.js`

Jest testing framework configuration

**Template:**
```
Set testEnvironment to jsdom, configure moduleNameMapper for aliases, setupFilesAfterEnv
```

### `/src-tauri/tauri.conf.json`

Tauri application configuration including build, bundle, and window settings

**Template:**
```
Define app name, version, build commands, window dimensions, permissions, allowlist
```

### `/src-tauri/Cargo.toml`

Rust project manifest with dependencies for Tauri, FFmpeg bindings, ML inference

**Template:**
```
Include tauri, serde, tokio, ffmpeg-next, onnxruntime, serde_json
```

### `/src-tauri/src/main.rs`

Tauri application entry point that initializes app and registers commands

**Template:**
```
Use tauri::Builder, register all command modules, run app
```

### `/src/App.tsx`

Root React component that sets up routing and global providers

**Template:**
```
Import MainWindow, setup context providers, handle app initialization
```

### `/src/components/TimelineEditor.tsx`

Main timeline editor component with canvas rendering and segment management

**Template:**
```
Use canvas for waveform/segments, handle mouse events, integrate VideoPlayer and SegmentRenderer
```

### `/src/services/video-processor.ts`

Frontend service that invokes Tauri commands for video operations

**Template:**
```
Import @tauri-apps/api/tauri, define async functions for import, stitch, export
```

### `/src-tauri/src/services/ml_processor.rs`

Rust service for loading ONNX models and running ML inference

**Template:**
```
Use onnxruntime crate, load models from resources, process audio buffers, return segments
```

### `/src-tauri/src/services/video_processor.rs`

Rust service for FFmpeg operations: decoding, encoding, frame extraction, stitching

**Template:**
```
Use ffmpeg-next crate, handle MP4 input/output, support 1080p/2K/4K encoding
```

### `/.env.example`

Example environment variables for local development

**Template:**
```
Define VITE_APP_NAME, ML_MODEL_PATH, FFMPEG_PATH
```

### `/README.md`

Project documentation with setup instructions, features, and usage

**Template:**
```
Include project description, tech stack, installation steps, development commands
```

## Organization Patterns

- Feature-based organization: Components, services, and models are grouped by feature domain (video, timeline, export)
- Separation of concerns: Frontend (src/) and backend (src-tauri/) are clearly separated with IPC communication
- Layered architecture: Components use hooks, hooks use services, services invoke Tauri commands, commands use Rust services
- Colocation of tests: Test files mirror the structure of source files in a separate tests/ directory
- Shared types: TypeScript types in src/types/ are mirrored by Rust structs in src-tauri/src/models/ with serde serialization
- Service layer abstraction: All Tauri command invocations are wrapped in TypeScript service functions for easier testing and mocking

## Import Aliases

| Alias | Path |
|-------|------|
| `@/` | `src/` |
| `@hooks/` | `src/hooks/` |
| `@store/` | `src/store/` |
| `@types/` | `src/types/` |
| `@utils/` | `src/utils/` |
| `@models/` | `src/models/` |
| `@services/` | `src/services/` |
| `@components/` | `src/components/` |

## Environment Files

### `.env.example`

**Variables:**
- `VITE_APP_NAME`
- `VITE_APP_VERSION`
- `ML_MODEL_PATH`
- `FFMPEG_PATH`
- `MAX_VIDEO_DURATION_MINUTES`
- `SILENCE_THRESHOLD_SECONDS`

