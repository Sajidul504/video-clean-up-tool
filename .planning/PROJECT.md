# Local-First Text-Based Video Editor (Descript Alternative)

## What This Is

A desktop video editor where you edit video by editing text. Inspired by Descript, the app transcribes speech using local Whisper models, displays a word-level transcript editor, and applies text edits back to the video timeline. Everything runs locally with file-based JSON storage — no cloud, no lock-in, full privacy.

Built for creators, podcasters, and educators who want fast, deterministic video editing without subscription fees or data leaving their machine.

## Core Value

**Text is the source of truth.** Delete a word from the transcript, and that video segment disappears. Edit the text, edit the video.

## Requirements

### Validated

*Existing capabilities from codebase — shipped and functional.*

- ✓ **Video import & metadata extraction** — `get_video_metadata` command validates MP4, extracts duration, fps, resolution (existing)
- ✓ **Whisper transcription integration** — `transcribe_video_async` with word-level timestamps via Whisper models (existing)
- ✓ **Silence detection** — Audio analysis with configurable dB threshold and duration detection via `analyze_audio_async` (existing)
- ✓ **Filler word detection** — ML-based detection of um/uh/like using `detect_fillers_async` (existing)
- ✓ **Waveform generation** — `generate_waveform_async` for audio visualization (existing)
- ✓ **Model management** — Download, select, delete Whisper models via `model_manager.rs` (existing)
- ✓ **Basic UI components** — VideoPlayer, Timeline, ClipsPanel, AIToolsPanel, TranscriptPanel shell (existing)
- ✓ **Ultra-low-latency architecture** — Tauri 2 + React 19, Canvas-based timeline rendering, async commands with immediate returns (existing)
- ✓ **Event-driven progress updates** — Real-time progress events for long-running operations (existing)

### Active

*Current scope — building toward v1.*

- [ ] **Text-based transcript editor** — Word-document-style editor where deleting words removes corresponding video segments; both word-level and paragraph-level editing with user control
- [ ] **Project persistence** — File-based JSON storage (project.json, transcript.json, timeline.json, edits.json) with atomic writes, autosave, and recovery
- [ ] **Edit logging & undo/redo** — Non-destructive edit log with full undo/redo support for all transcript edits
- [ ] **Timeline regeneration** — Deterministic timeline rebuild from transcript edits in under 100ms for typical projects
- [ ] **Timeline-aware playback** — Video playback respects timeline cuts, transcript syncs with playback position, click-to-seek
- [ ] **Video export/rendering** — Render final video from timeline with 1080p/2K/4K presets, progress indicator, cancellation support
- [ ] **Project integrity & recovery** — Validation on project open, corrupt JSON detection, auto-repair, human-readable error reporting
- [ ] **Asset management** — Videos copied into project assets folder, missing asset detection, no mutation of original media

### Out of Scope

*Explicit boundaries — includes reasoning to prevent re-adding.*

- **Cloud sync or backup** — Local-first by design; users own their files
- **Real-time collaboration** — Single-user desktop app
- **Advanced visual effects** — Focus on cut-based editing, not compositing or color grading
- **Social publishing** — Export to file only; integrations out of scope
- **AI rewriting or voice cloning** — Transcription only; preserve authentic voice
- **Mobile companion app** — Desktop-only experience

## Context

**Technical environment:**
- Tauri 2 desktop framework with React 19 frontend, Rust backend
- FFmpeg (statically linked via ffmpeg-next) for video/audio processing
- Whisper speech-to-text models downloaded and run locally
- File-based JSON storage in user-selected project directory

**Prior work:**
- Core infrastructure is in place: ultra-low-latency IPC bridge, Canvas timeline rendering, Whisper transcription service, silence/filler detection
- UI components exist but TranscriptPanel is a shell — text editing integration not implemented
- Export functionality exists as TODO (`stitch_videos` command exists but not wired to UI)

**Known issues to address:**
- Export marked TODO in App.tsx — needs UI integration
- Backend error logging incomplete (commented out in toastr.tsx)
- No linting/formatting setup (no ESLint/Prettier)
- Zero test coverage (no test files)
- Multiple unwrap() calls in Rust services — potential panic points

**User feedback themes:**
- Personal use with urgency — need working tool ASAP
- Preview mode acceptable before full export (can validate edits before rendering)

## Constraints

- **Tech Stack** — Tauri 2 + React 19 + TypeScript frontend, Rust 2021 backend — must maintain for consistency
- **Platform** — macOS M1+ and Windows 10/11 only — FFmpeg static linking limits targets
- **Performance** — Timeline regeneration under 100ms, playback starts within 300ms — UI responsiveness is critical
- **Privacy** — No data leaves device, no telemetry by default — core value proposition
- **Storage** — File-based JSON only — no databases, single source of truth

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Local-first architecture | User privacy, no subscription fatigue, offline capability | — Pending |
| File-based JSON storage | Transparent, inspectable, human-editable, git-friendly | — Pending |
| Both word & paragraph editing | Flexibility for different editing workflows | — Pending |
| Whisper for transcription | Local execution, no API costs, excellent accuracy | ✓ Good |
| FFmpeg static linking | No external dependencies, consistent cross-platform builds | ✓ Good |
| Tauri over Electron | Performance, smaller bundle size, Rust backend for video processing | ✓ Good |

---
*Last updated: 2025-01-27 after initialization*
