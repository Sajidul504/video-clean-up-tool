# Technical Specification

## Project: A desktop descript alternative

## Architecture

The application follows a desktop-native architecture built on Tauri 1.x, leveraging a Rust backend for system-level operations and a web-based frontend for the user interface. The architecture consists of four primary layers: (1) Presentation Layer - a web-based UI built with HTML/CSS/JavaScript that renders the video timeline editor, playback controls, and export settings; (2) Application Layer - Tauri's IPC bridge that facilitates secure communication between the frontend and Rust backend; (3) Business Logic Layer - Rust-based services handling video processing, ML inference for filler word and silence detection, timeline management, and video encoding/export; (4) Data Layer - local file system storage for video files, project metadata, and ML model weights. The ML pipeline uses pre-trained speech recognition models for English filler word detection (um, uh, like, etc.) and audio analysis for silence detection. Video segments are marked as 'grayed out' (soft delete) rather than immediately removed, maintaining a non-destructive editing workflow. The timeline editor provides frame-accurate playback and visual representation of detected segments with toggle capabilities. Export functionality leverages FFmpeg (bundled with the application) for video re-encoding at user-selected resolutions (1080p, 2K, 4K) while maintaining the original codec (H.264 for MP4).

## Tech Stack Rationale

Tauri 1.x was selected as the desktop framework because it provides a lightweight, secure, and performant alternative to Electron by using the operating system's native webview instead of bundling Chromium. This results in significantly smaller application bundles (under 10MB compared to 100MB+ for Electron) and lower memory consumption, which is critical for video editing applications that already require substantial system resources. Tauri's Rust backend offers memory safety, zero-cost abstractions, and excellent performance for computationally intensive tasks like video processing and ML inference, while its IPC mechanism provides secure communication between the frontend and backend without exposing system APIs directly to the web context. The framework's built-in support for system tray, file dialogs, and native menus simplifies desktop integration, and its cross-platform capabilities align perfectly with the requirement to support macOS (M1+) and Windows (10/11). Jest v29.7.0 was chosen as the testing framework due to its zero-configuration philosophy, comprehensive feature set, and excellent developer experience. Jest's built-in mocking capabilities, snapshot testing, and code coverage reporting make it ideal for testing both the frontend JavaScript/TypeScript code and the application logic. Its parallel test execution and intelligent test watching significantly speed up the development feedback loop. The combination of Tauri and Jest creates a robust foundation where Tauri handles the desktop runtime and native capabilities while Jest ensures code quality through comprehensive testing. This stack avoids unnecessary complexity by focusing on two well-maintained, production-ready technologies that complement each other: Tauri for the application runtime and Jest for quality assurance. The absence of heavy frontend frameworks keeps the application lean and allows for direct manipulation of the DOM for the timeline editor, which requires fine-grained control over rendering performance when displaying potentially thousands of video segments in a single timeline.

## Data Models

### Project

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | string (UUID) | — | Unique project identifier |
| name | string | — | Project name |
| created_at | timestamp | — | Project creation timestamp |
| updated_at | timestamp | — | Last modification timestamp |
| video_clips | VideoClip[] | — | Array of video clips in the project |
| total_duration | number | — | Total duration in seconds after stitching |
| export_settings | ExportSettings | — | Default export configuration |

### VideoClip

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | string (UUID) | — | Unique clip identifier |
| file_path | string | — | Absolute path to the video file |
| file_name | string | — | Original filename |
| file_size | number | — | File size in bytes |
| duration | number | — | Duration in seconds |
| resolution | string | — | Video resolution (e.g., '1920x1080') |
| fps | number | — | Frames per second |
| codec | string | — | Video codec (H.264) |
| order | number | — | Position in the project sequence |
| segments | Segment[] | — | Array of detected segments |
| processing_status | string | — | Status: pending, processing, completed, error |
| error_message | string? | — | Error message if processing failed |

### Segment

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| id | string (UUID) | — | Unique segment identifier |
| clip_id | string (UUID) | — | Parent clip identifier |
| start_time | number | — | Start time in seconds |
| end_time | number | — | End time in seconds |
| duration | number | — | Segment duration in seconds |
| type | string | — | Type: filler_word or silence |
| content | string? | — | Detected filler word text (null for silence) |
| confidence | number | — | ML confidence score (0-1) |
| is_active | boolean | — | Whether segment is included in export (false = grayed out) |
| manually_edited | boolean | — | Whether user manually toggled this segment |

### ExportSettings

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| resolution | string | — | Target resolution: 1080p, 2k, 4k |
| quality | string | — | Encoding quality: low, medium, high |
| format | string | — | Output format (MP4) |
| codec | string | — | Video codec (H.264) |
| bitrate | number? | — | Target bitrate in kbps (optional) |
| output_path | string | — | Export destination path |

### MLConfig

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| filler_words | string[] | — | List of filler words to detect (um, uh, like, etc.) |
| silence_threshold | number | — | Minimum silence duration in seconds (0.5) |
| silence_db_threshold | number | — | Audio level threshold for silence detection in dB |
| model_path | string | — | Path to the ML model weights |
| language | string | — | Language code (en for English) |

### TimelineState

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| current_time | number | — | Current playback position in seconds |
| is_playing | boolean | — | Playback state |
| zoom_level | number | — | Timeline zoom factor (1.0 = default) |
| scroll_position | number | — | Horizontal scroll position in pixels |
| selected_segments | string[] | — | Array of selected segment IDs |
| playback_speed | number | — | Playback speed multiplier (0.5, 1.0, 1.5, 2.0) |

## API Endpoints

### COMMAND import_video

Import a video file into the project. Opens file dialog, validates MP4 format, extracts metadata, and adds to project.

### COMMAND process_video

Process a video clip to detect filler words and silences using ML models. Returns array of detected segments.

### COMMAND toggle_segment

Toggle a segment's active state (include/exclude from export). Updates is_active flag.

### COMMAND get_video_frame

Extract a specific frame from a video at given timestamp for timeline thumbnail generation.

### COMMAND export_video

Export the edited video with specified settings. Processes all clips, removes inactive segments, stitches clips, and encodes to target resolution.

### COMMAND save_project

Save current project state to disk as JSON file with all clips, segments, and settings.

### COMMAND load_project

Load a previously saved project from disk. Validates file paths and restores project state.

### COMMAND get_audio_waveform

Generate audio waveform data for timeline visualization. Returns array of amplitude values.

### COMMAND reorder_clips

Update the order of video clips in the project sequence.

### COMMAND remove_clip

Remove a video clip from the project.

### EVENT processing_progress

Event emitted during video processing with progress percentage (0-100).

### EVENT export_progress

Event emitted during video export with progress percentage and current stage.

### EVENT error

Event emitted when an error occurs during processing or export.

## Components

### MainWindow

Root application window component that manages the overall layout and routing between import, editor, and export views.

### VideoImporter

Component for importing video files. Provides drag-and-drop interface and file dialog for selecting MP4 files. Displays file metadata and validation status.

### TimelineEditor

Main timeline editor component with canvas-based rendering for high performance. Displays video clips, segments, waveforms, and playback controls. Handles zoom, scroll, and segment selection.

### VideoPlayer

HTML5 video player with custom controls. Handles playback, seeking, and frame-accurate positioning. Syncs with timeline position.

### WaveformRenderer

Canvas-based component that renders audio waveform visualization on the timeline. Uses Web Audio API for efficient rendering.

### SegmentRenderer

Renders detected segments (filler words and silences) on the timeline. Handles visual states (active, grayed out, selected) and user interactions (click to toggle).

### TimelineControls

Playback controls including play/pause, seek bar, zoom controls, and playback speed selector.

### SegmentList

Side panel displaying all detected segments in a list view. Allows filtering by type, sorting, and bulk operations.

### ExportDialog

Modal dialog for configuring export settings (resolution, quality, output path) and initiating export process. Shows progress bar during export.

### ProjectManager

Manages project state, including clips, segments, and settings. Handles save/load operations and state synchronization.

### MLProcessor

Rust backend service that runs ML inference for filler word and silence detection. Manages model loading, audio extraction, and segment generation.

### VideoProcessor

Rust backend service that handles video encoding, decoding, frame extraction, and clip stitching using FFmpeg.

### ProgressTracker

Component that displays progress bars and status messages for long-running operations (processing, export).

### ClipManager

Component for managing the list of imported clips. Displays thumbnails, metadata, and allows reordering and removal.

### SettingsPanel

Configuration panel for adjusting ML detection parameters (silence threshold, filler words list) and application preferences.

## TypeScript Interfaces

### Project

**File:** `src/types/project.ts`

```typescript
/**
 * Represents a video editing project containing multiple clips and export settings
 */
export interface Project {
  /** Unique project identifier */
  id: string;
  /** Project name */
  name: string;
  /** Project creation timestamp */
  createdAt: Date;
  /** Last modification timestamp */
  updatedAt: Date;
  /** Array of video clips in the project */
  videoClips: VideoClip[];
  /** Total duration in seconds after stitching all clips */
  totalDuration: number;
  /** Default export configuration */
  exportSettings: ExportSettings;
}
```

### VideoClip

**File:** `src/types/video-clip.ts`

```typescript
/**
 * Represents a single video clip in the project
 */
export interface VideoClip {
  /** Unique clip identifier */
  id: string;
  /** Absolute path to the video file */
  filePath: string;
  /** Original filename */
  fileName: string;
  /** File size in bytes */
  fileSize: number;
  /** Duration in seconds */
  duration: number;
  /** Video resolution (e.g., '1920x1080') */
  resolution: string;
  /** Frames per second */
  fps: number;
  /** Video codec (H.264 for MP4) */
  codec: string;
  /** Position in the project sequence (0-indexed) */
  order: number;
  /** Array of detected segments (filler words and silences) */
  segments: Segment[];
  /** Processing status */
  processingStatus: 'pending' | 'processing' | 'completed' | 'error';
  /** Error message if processing failed */
  errorMessage?: string;
}
```

### Segment

**File:** `src/types/segment.ts`

```typescript
/**
 * Represents a detected segment (filler word or silence) in a video clip
 */
export interface Segment {
  /** Unique segment identifier */
  id: string;
  /** Parent clip identifier */
  clipId: string;
  /** Start time in seconds */
  startTime: number;
  /** End time in seconds */
  endTime: number;
  /** Segment duration in seconds */
  duration: number;
  /** Type of segment */
  type: 'filler_word' | 'silence';
  /** Detected filler word text (null for silence) */
  content?: string;
  /** ML confidence score (0-1) */
  confidence: number;
  /** Whether segment is included in export (false = grayed out/excluded) */
  isActive: boolean;
  /** Whether user manually toggled this segment */
  manuallyEdited: boolean;
}
```

### ExportSettings

**File:** `src/types/export-settings.ts`

```typescript
/**
 * Configuration for video export
 */
export interface ExportSettings {
  /** Target resolution */
  resolution: '1080p' | '2k' | '4k';
  /** Encoding quality preset */
  quality: 'low' | 'medium' | 'high';
  /** Output format (currently only MP4 supported) */
  format: 'mp4';
  /** Video codec */
  codec: 'h264';
  /** Target bitrate in kbps (optional, auto-calculated if not specified) */
  bitrate?: number;
  /** Export destination path */
  outputPath: string;
}
```

### MLConfig

**File:** `src/types/ml-config.ts`

```typescript
/**
 * Configuration for machine learning detection
 */
export interface MLConfig {
  /** List of filler words to detect */
  fillerWords: string[];
  /** Minimum silence duration in seconds to detect */
  silenceThreshold: number;
  /** Audio level threshold for silence detection in dB */
  silenceDbThreshold: number;
  /** Path to the ML model weights */
  modelPath: string;
  /** Language code (currently only 'en' supported) */
  language: 'en';
}
```

### TimelineState

**File:** `src/types/timeline-state.ts`

```typescript
/**
 * Represents the current state of the timeline editor
 */
export interface TimelineState {
  /** Current playback position in seconds */
  currentTime: number;
  /** Whether video is currently playing */
  isPlaying: boolean;
  /** Timeline zoom factor (1.0 = default, 2.0 = 2x zoom) */
  zoomLevel: number;
  /** Horizontal scroll position in pixels */
  scrollPosition: number;
  /** Array of selected segment IDs */
  selectedSegments: string[];
  /** Playback speed multiplier */
  playbackSpeed: 0.5 | 1.0 | 1.5 | 2.0;
}
```

### ProcessingProgress

**File:** `src/types/processing-progress.ts`

```typescript
/**
 * Progress information for video processing operations
 */
export interface ProcessingProgress {
  /** Clip being processed */
  clipId: string;
  /** Current processing stage */
  stage: 'extracting_audio' | 'detecting_filler_words' | 'detecting_silences' | 'generating_segments' | 'completed';
  /** Progress percentage (0-100) */
  progress: number;
  /** Optional status message */
  message?: string;
}
```

### ExportProgress

**File:** `src/types/export-progress.ts`

```typescript
/**
 * Progress information for video export operations
 */
export interface ExportProgress {
  /** Current export stage */
  stage: 'preparing' | 'stitching' | 'encoding' | 'finalizing' | 'completed';
  /** Progress percentage (0-100) */
  progress: number;
  /** Current frame being processed */
  currentFrame?: number;
  /** Total frames to process */
  totalFrames?: number;
  /** Estimated time remaining in seconds */
  estimatedTimeRemaining?: number;
  /** Optional status message */
  message?: string;
}
```

### VideoMetadata

**File:** `src/types/video-metadata.ts`

```typescript
/**
 * Metadata extracted from a video file
 */
export interface VideoMetadata {
  /** Video duration in seconds */
  duration: number;
  /** Video resolution (e.g., '1920x1080') */
  resolution: string;
  /** Width in pixels */
  width: number;
  /** Height in pixels */
  height: number;
  /** Frames per second */
  fps: number;
  /** Video codec */
  codec: string;
  /** Audio codec */
  audioCodec: string;
  /** Audio sample rate in Hz */
  sampleRate: number;
  /** Number of audio channels */
  audioChannels: number;
  /** Total bitrate in kbps */
  bitrate: number;
}
```

### WaveformData

**File:** `src/types/waveform-data.ts`

```typescript
/**
 * Audio waveform data for timeline visualization
 */
export interface WaveformData {
  /** Clip identifier */
  clipId: string;
  /** Array of amplitude values normalized to 0-1 range */
  amplitudes: number[];
  /** Number of samples per second */
  samplesPerSecond: number;
  /** Total duration in seconds */
  duration: number;
}
```

### TauriCommand

**File:** `src/types/tauri-commands.ts`

```typescript
/**
 * Type definitions for Tauri command invocations
 */
export interface TauriCommands {
  import_video: () => Promise<VideoClip>;
  process_video: (clipId: string) => Promise<Segment[]>;
  toggle_segment: (segmentId: string) => Promise<void>;
  get_video_frame: (clipId: string, timestamp: number) => Promise<string>;
  export_video: (projectId: string, settings: ExportSettings) => Promise<string>;
  save_project: (project: Project) => Promise<void>;
  load_project: (filePath: string) => Promise<Project>;
  get_audio_waveform: (clipId: string) => Promise<WaveformData>;
  reorder_clips: (projectId: string, clipIds: string[]) => Promise<void>;
  remove_clip: (clipId: string) => Promise<void>;
}
```

### AppError

**File:** `src/types/error.ts`

```typescript
/**
 * Application error types
 */
export interface AppError {
  /** Error code for programmatic handling */
  code: 'IMPORT_ERROR' | 'PROCESSING_ERROR' | 'EXPORT_ERROR' | 'FILE_NOT_FOUND' | 'INVALID_FORMAT' | 'ML_ERROR' | 'UNKNOWN_ERROR';
  /** Human-readable error message */
  message: string;
  /** Optional additional details */
  details?: string;
  /** Timestamp when error occurred */
  timestamp: Date;
}
```

## Security

[
  "All file system operations are restricted to user-selected directories through Tauri's secure file dialog API, preventing unauthorized file access",
  "Tauri's IPC mechanism uses a whitelist approach where only explicitly defined commands can be invoked from the frontend, preventing arbitrary code execution",
  "Video files are processed locally without any network transmission, ensuring user privacy and data security",
  "ML models are bundled with the application and loaded from verified paths to prevent model poisoning attacks",
  "No user authentication or cloud storage means no risk of credential theft or data breaches from external services",
  "Content Security Policy (CSP) is enforced to prevent XSS attacks in the webview context",
  "All Tauri commands validate input parameters and file paths to prevent path traversal and injection attacks",
  "FFmpeg operations are sandboxed and executed with minimal privileges to prevent system compromise",
  "Application updates (if implemented) should use Tauri's built-in updater with signature verification",
  "Temporary files created during processing are stored in OS-specific temp directories with appropriate permissions and cleaned up after use"
]

## Testing

The testing strategy employs Jest v29.7.0 for comprehensive frontend and integration testing. Unit tests cover all JavaScript/TypeScript modules including state management (ProjectManager), UI components (TimelineEditor, VideoPlayer, SegmentRenderer), utility functions (time formatting, segment calculations), and Tauri command wrappers. Jest's mocking capabilities are used to mock Tauri IPC calls, allowing frontend logic to be tested in isolation without requiring the Rust backend. Component tests verify UI behavior using JSDOM to simulate DOM interactions, testing timeline rendering, segment toggling, playback controls, and export dialog functionality. Integration tests validate the complete workflow from video import through processing to export by mocking Tauri commands with realistic response data. Jest's snapshot testing is used for UI components to detect unintended visual regressions. For the Rust backend, cargo test is used to write unit tests for video processing functions, ML inference pipeline, segment detection algorithms, and FFmpeg wrapper utilities. Integration tests on the Rust side verify end-to-end workflows like video import, processing, and export using sample video files. Performance tests measure processing speed for various video lengths and ensure the application meets performance targets (e.g., processing 15 minutes of video in under 2 minutes on minimum spec hardware). The test suite includes edge cases such as corrupted video files, extremely long silences, videos with no detectable filler words, and concurrent processing operations. Code coverage targets are set at 80% for frontend code and 70% for backend code. Continuous integration runs the full test suite on every commit, with separate jobs for frontend tests (Jest), backend tests (cargo test), and end-to-end tests. Manual testing protocols cover platform-specific behaviors (file dialogs, window management), video playback accuracy, timeline responsiveness with large projects, and export quality verification. Accessibility testing ensures keyboard navigation works for all timeline operations. Performance profiling is conducted using browser DevTools for frontend performance and cargo flamegraph for Rust backend bottlenecks.

## Deployment

The application is distributed as native desktop installers for macOS and Windows. For macOS (M1+), the build process uses Tauri's bundler to create a .dmg installer with Apple Silicon native binaries, ensuring optimal performance on ARM architecture. The bundle includes the Rust backend compiled for aarch64-apple-darwin, the webview-based frontend, FFmpeg binaries compiled for ARM, and ML model weights. Code signing with an Apple Developer certificate is required for distribution outside the Mac App Store to avoid Gatekeeper warnings. For Windows (10/11), Tauri's bundler creates an .msi installer with x64 binaries, including the Rust backend compiled for x86_64-pc-windows-msvc, FFmpeg Windows binaries, and ML models. The installer should be signed with a code signing certificate to prevent Windows SmartScreen warnings. Both platforms bundle all dependencies (FFmpeg, ML models) within the application package to ensure a self-contained installation with no external dependencies. The build process is automated using GitHub Actions or similar CI/CD pipelines: (1) checkout code, (2) install Rust toolchain and Node.js, (3) install dependencies, (4) run tests, (5) build Tauri application for target platform, (6) sign binaries, (7) create installer packages, (8) upload artifacts. Application size is optimized by using release builds with LTO (Link Time Optimization) and stripping debug symbols. Updates can be distributed through Tauri's built-in updater mechanism, which checks for new versions on launch and downloads/installs updates with signature verification. The initial release should be distributed through the project website with clear system requirements (macOS 11+ with M1/M2/M3 chip, Windows 10/11 64-bit, 8GB RAM minimum, 16GB recommended, 2GB free disk space).

