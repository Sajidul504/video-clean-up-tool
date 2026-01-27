# Codebase Structure

**Analysis Date:** 2026-01-27

## Directory Layout

```
/Users/dennisrongo/Documents/GitHub/video-editor-ml/
├── src/                          # Frontend React application
│   ├── components/               # UI components
│   │   ├── ui/                   # Shadcn/ui components
│   │   ├── TopBar.tsx            # Main application toolbar
│   │   ├── VideoPlayer.tsx       # Video playback component
│   │   ├── Timeline.tsx          # Canvas-based timeline
│   │   ├── ClipsPanel.tsx        # Video clips management
│   │   ├── AIToolsPanel.tsx      # AI tools interface
│   │   └── TranscriptPanel.tsx   # Transcript viewer/editor
│   ├── hooks/                    # Custom React hooks
│   │   ├── useTauriCommand.ts    # Fast IPC commands
│   │   ├── useTauriEvent.ts      # Event listening
│   │   ├── useTauriLoad.ts       # Data loading
│   │   ├── useAnalysis.ts        # Video analysis workflow
│   │   ├── useTranscription.ts   # Speech-to-text
│   │   └── useProjectTimeline.ts # Timeline management
│   ├── models/                   # Data models (barrel export)
│   │   ├── Project.ts            # Project container
│   │   ├── VideoClip.ts         # Video clip model
│   │   ├── Segment.ts           # Timeline segment model
│   │   └── index.ts              # Barrel export
│   ├── types/                    # TypeScript type definitions
│   │   ├── project.ts            # Project types
│   │   ├── video-clip.ts         # Video clip types
│   │   ├── segment.ts            # Segment types
│   │   ├── export-settings.ts    # Export configuration
│   │   ├── video-metadata.ts     # Video metadata
│   │   └── transcript.ts         # Transcription types
│   ├── utils/                    # Utility functions (barrel export)
│   │   ├── uuid.ts               # UUID generation
│   │   ├── canvas-helpers.ts     # Canvas drawing utilities
│   │   ├── time-formatter.ts     # Time formatting
│   │   ├── file-validators.ts    # File validation
│   │   └── index.ts              # Barrel export
│   ├── services/                 # API services
│   │   ├── analysis-service.ts   # Video analysis orchestration
│   │   └── index.ts              # Barrel export
│   ├── styles/                   # CSS and styles
│   ├── contexts/                 # React contexts
│   ├── lib/                      # External library utilities
│   └── store/                    # State management (minimal)
├── src-tauri/                    # Tauri Rust backend
│   ├── src/
│   │   ├── commands/              # Tauri command handlers
│   │   │   └── mod.rs            # Command definitions
│   │   ├── services/             # Business logic services
│   │   │   ├── video_processor.rs      # Video processing
│   │   │   ├── audio_processor.rs      # Audio analysis
│   │   │   ├── filler_detector.rs      # ML filler detection
│   │   │   ├── transcription.rs       # Whisper transcription
│   │   │   ├── segment_analyzer.rs    # Segment analysis
│   │   │   ├── waveform.rs            # Waveform generation
│   │   │   ├── video_stitcher.rs      # Video concatenation
│   │   │   ├── model_manager.rs       # ML model management
│   │   │   ├── audio_extractor.rs     # Audio extraction
│   │   │   └── settings.rs           # App settings
│   │   ├── models/               # Rust data models
│   │   │   └── mod.rs            # Model definitions
│   │   ├── utils/                # Rust utilities
│   │   ├── workers/              # Background workers
│   │   ├── lib.rs                # Tauri app entry point
│   │   └── main.rs              # Rust main (minimal)
│   ├── capabilities/             # Tauri permissions
│   ├── icons/                    # Application icons
│   └── tests/                    # Rust tests
├── tests/                        # Frontend tests
│   ├── unit/                     # Unit tests
│   │   ├── utils/               # Utility tests
│   │   ├── models/              # Model tests
│   │   └── services/            # Service tests
│   ├── integration/              # Integration tests
│   └── e2e/                      # End-to-end tests
├── public/                       # Static assets
├── .planning/                    # Planning documents
├── .claude/                      # Claude configuration
├── scripts/                      # Build and deployment scripts
└── package.json                  # Project configuration
```

## Directory Purposes

**Frontend (`src/`):**
- React 19 application with TypeScript
- Component-based architecture
- Custom hooks for Tauri integration
- Type-safe communication with backend

**Backend (`src-tauri/`):**
- Rust backend using Tauri framework
- Service-oriented architecture
- Async operations with Tokio
- ML model management and execution

**Testing:**
- Jest for frontend unit tests
- Cargo for Rust backend tests
- Integration tests for E2E workflows

## Key File Locations

**Entry Points:**
- `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/main.tsx`: React app initialization
- `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/App.tsx`: Main app layout
- `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src-tauri/src/lib.rs`: Tauri command registration

**Configuration:**
- `/Users/dennisrongo/Documents/GitHub/video-editor-ml/package.json`: Dependencies and scripts
- `/Users/dennisrongo/Documents/GitHub/video-editor-ml/tsconfig.json`: TypeScript configuration
- `/Users/dennisrongo/Documents/GitHub/video-editor-ml/tailwind.config.js`: Tailwind CSS configuration

**Core Logic:**
- `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/hooks/`: Custom React hooks
- `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src-tauri/src/services/`: Rust services
- `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/types/`: TypeScript type definitions

**Testing:**
- `/Users/dennisrongo/Documents/GitHub/video-editor-ml/tests/unit/`: Frontend unit tests
- `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src-tauri/tests/`: Rust backend tests

## Naming Conventions

**Files:**
- PascalCase for components: `VideoPlayer.tsx`
- camelCase for utilities: `time-formatter.ts`
- kebab-case for CSS: `timeline.css`
- snake_case for Rust: `video_processor.rs`

**Directories:**
- lowercase with hyphens: `video-player`
- plural for groupings: `components`, `services`
- singular for modules: `hook` (not `hooks` in some cases)

## Where to Add New Code

**New Feature:**
- Primary code: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/components/`
- Tests: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/tests/unit/components/`
- Types: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/types/`

**New Backend Service:**
- Implementation: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src-tauri/src/services/`
- Command registration: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src-tauri/src/commands/mod.rs`
- Tests: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src-tauri/tests/`

**New Hook:**
- Implementation: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/hooks/`
- Types: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/types/`

**Utilities:**
- Shared helpers: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/utils/`
- Update barrel export: `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/utils/index.ts`

## Special Directories

**`src-tauri/target/`:**
- Purpose: Build artifacts and compiled Rust code
- Generated: Yes
- Committed: No (in .gitignore)

**`node_modules/`:**
- Purpose: NPM dependencies
- Generated: Yes
- Committed: No

**`.planning/`:**
- Purpose: Project planning documents
- Generated: Yes
- Committed: Yes

---

*Structure analysis: 2026-01-27*