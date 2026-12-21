<h1 align="center">Video Clean Up Tool</h1>

<p align="center">
  <strong>Desktop video editor that finds filler words and long silences in recorded lectures and cuts them out.</strong>
</p>

---

## What it does

Recorded lectures are full of "um", "uh" and long pauses. Cutting each one by hand takes hours. This tool transcribes the recording on your own computer, marks the filler words and silences, and lets you review every cut before exporting a clean video. Nothing is uploaded.

## Features

| Feature | Description |
|---------|-------------|
| **Filler Word Detection** | Finds "um", "uh", "like", "you know" and more with Whisper. Each kind can be switched off |
| **Silence Removal** | Shortens silences longer than 0.5 seconds to that length |
| **Your Own Cuts** | Draw cuts on the timeline, and drag any cut to move or resize it |
| **Non-Destructive Editing** | Switch cuts on and off. Nothing is removed until you export |
| **Transcript Editor** | Word-level transcript: click a word to jump to it, delete words to cut them |
| **Timeline** | Waveform timeline that shows every cut by type |
| **Quality Export** | Export in 1080p, 2K or 4K from the original files |
| **Local Only** | All processing happens on your computer. Videos never leave it |
| **Platforms** | Windows 10/11 and macOS on Apple Silicon |

---

## Quick Start

### Prerequisites

- **Node.js** v23+ &nbsp;&nbsp;|&nbsp;&nbsp; **Rust** (latest stable) &nbsp;&nbsp;|&nbsp;&nbsp; **FFmpeg** (in PATH)
- **macOS** 11+ (Apple Silicon) or **Windows** 10/11 (64-bit)
- **Windows only:** [Vulkan SDK](https://vulkan.lunarg.com/) 1.4.335, for speech recognition on the graphics card. [CLAUDE.md](CLAUDE.md#graphics-card-support) has the build settings

### Install & Run

```bash
git clone https://github.com/Sajidul504/video-clean-up-tool.git
cd video-clean-up-tool
npm install
npm run tauri:dev
```

### Build

```bash
npm run tauri:build
```

To give the app to other Windows PCs, use `npm run tauri:installer` instead. That installer includes FFmpeg and runs on any processor with AVX2 (most since 2013).

---

## How It Works

```
 Import Video       Analyze         Review & Edit        Export
 +-----------+    +----------+    +---------------+    +--------+
 |  MP4 file | -> | Whisper  | -> | Check cuts on | -> | Clean  |
 |           |    | (local)  |    | the timeline  |    | MP4    |
 +-----------+    +----------+    +---------------+    +--------+
```

1. **Import** your MP4 video
2. **Analyze**: the audio is transcribed and filler words and silences are marked
3. **Review**: go through the transcript and timeline, and switch cuts on or off
4. **Export**: save a video with the unwanted parts removed

---

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Desktop Shell** | Tauri 2 | Native window, system APIs, file access |
| **Frontend** | React 19 + TypeScript | UI with canvas-based timeline |
| **Styling** | Tailwind CSS 4 + shadcn/ui | Component library |
| **Backend** | Rust | Video processing, ML inference |
| **ML** | Whisper (via whisper-rs) | Speech-to-text with word-level timestamps |
| **Video** | FFmpeg CLI | Encoding, decoding, stitching |
| **State** | Zustand + Zundo | State management with undo/redo |

All Tauri commands return in under 5 ms. Heavy work (analysis, export) runs on background threads and reports progress to the interface with events.

```
Presentation (React)  <-->  IPC Bridge (Tauri)  <-->  Services (Rust)  <-->  FFmpeg / Whisper
```

---

## Project Structure

```
video-clean-up-tool/
├── src/                        # Frontend (React + TypeScript)
│   ├── components/             #   UI components
│   ├── hooks/                  #   Custom hooks (Tauri IPC, state)
│   ├── models/                 #   Domain model factories
│   ├── services/               #   Frontend business logic
│   ├── store/                  #   Zustand state management
│   ├── types/                  #   TypeScript type definitions
│   └── utils/                  #   Utility functions
├── src-tauri/                  # Backend (Rust)
│   ├── src/
│   │   ├── commands/           #   Tauri command handlers
│   │   ├── services/           #   Core services (video, audio, ML)
│   │   └── models/             #   Data models
│   ├── Cargo.toml              #   Rust dependencies
│   └── tauri.conf.json         #   Tauri configuration
└── tests/                      # Frontend tests
```

---

## Development

```bash
npm run tauri:dev             # Frontend + Tauri dev mode (hot reload)
npm run test                  # Rust backend tests
npm run test:frontend         # Jest frontend tests
npm run lint                  # TypeScript type checking
npm run lint:backend          # Rust clippy
```

---

## Constraints

- **Format:** MP4 (H.264) only
- **Language:** English filler word detection
- **Duration:** Max 15 min per video, 1 hour per project
- **Platforms:** macOS M1+ and Windows 10/11

---

## License

MIT License. See [LICENSE](LICENSE).

Based on an open-source project by Dennis Rongo, used under the MIT License.
