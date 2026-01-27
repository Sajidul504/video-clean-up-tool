# Video Editor ML

> A desktop Descript alternative for automatic filler word and silence removal from videos.

## Project Status

**Phase 1: Project Setup & Core Infrastructure** ✅ Complete

## Overview

Video Editor ML is a desktop application that automatically detects and removes filler words (um, uh, like, etc.) and long silences (0.5+ seconds) from video clips using machine learning. It provides a non-destructive editing workflow with a timeline-based editor for reviewing AI-detected segments.

## Tech Stack

- **Desktop Framework:** Tauri 2.9.x
- **Frontend:** React 19.2.x with TypeScript 5.9.x
- **Build Tool:** Vite 7.3.x
- **Testing:** Jest 30.x with React Testing Library
- **Language:** Rust for backend, TypeScript for frontend

## Features

- 🎯 **Auto-Filler Detection** - Automatically detects common filler words using ML
- 🔇 **Silence Removal** - Detects and removes silences longer than 0.5 seconds
- 🎬 **Timeline Editor** - Non-destructive editing with gray-out recovery
- 📦 **Multi-Video Stitch** - Combine multiple clips into a single project
- 🚀 **Quality Export** - Export in 1080p, 2K, or 4K quality
- 💻 **Local Processing** - All processing happens locally on your machine

## Getting Started

### Prerequisites

- **macOS:** macOS 11+ with M1/M2/M3 chip
- **Windows:** Windows 10/11 64-bit
- **Node.js:** v23.x (or compatible version)
- **Rust:** Latest stable version

### Installation

```bash
# Install dependencies
npm install

# Run development server
npm run tauri:dev

# Build for production
npm run tauri:build
```

### Available Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start Vite dev server (frontend only) |
| `npm run build` | Build frontend for production |
| `npm run tauri:dev` | Run Tauri development mode |
| `npm run tauri:build` | Build Tauri application |
| `npm run test` | Run Jest tests |
| `npm run test:watch` | Run tests in watch mode |
| `npm run test:coverage` | Generate test coverage report |
| `npm run lint` | Run TypeScript type checking |

## Project Structure

```
video-editor-ml/
├── src/                    # Frontend source code
│   ├── components/         # React components
│   ├── hooks/              # Custom React hooks (Tauri IPC)
│   ├── models/             # Domain model factories
│   ├── services/           # Business logic services
│   ├── store/              # State management
│   ├── types/              # TypeScript type definitions
│   ├── utils/              # Utility functions
│   ├── styles/             # CSS styles
│   ├── App.tsx             # Root component
│   └── main.tsx            # Entry point
├── src-tauri/              # Rust backend
│   ├── src/
│   │   ├── commands/       # Tauri commands (IPC)
│   │   ├── services/       # Business logic services
│   │   ├── models/         # Data models
│   │   ├── utils/          # Utilities
│   │   └── lib.rs          # Library entry point
│   ├── Cargo.toml          # Rust dependencies
│   └── tauri.conf.json     # Tauri configuration
└── tests/                  # Test files
```

## Constraints

- MP4 format only (initial release)
- English language only for filler word detection
- Maximum individual video length: 15 minutes
- Maximum total project length: 1 hour
- Supports macOS M1+ and Windows 10/11

## License

MIT

---

**Phase 1 Deliverables:**
- ✅ Runnable Tauri 2 desktop application shell
- ✅ Basic project file structure
- ✅ TypeScript type definitions matching TECHNICAL-SPEC.md
- ✅ Tauri ultra-low-latency hooks and utilities
- ✅ Development environment with hot-reload

**Next Phase:** Phase 2 - Video Processing & Playback Engine
