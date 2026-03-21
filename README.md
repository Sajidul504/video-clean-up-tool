<p align="center">
  <img src="https://img.shields.io/badge/CutClean-AI%20Video%20Editor-6C5CE7?style=for-the-badge&logoColor=white" alt="CutClean" />
</p>

<h1 align="center">CutClean</h1>

<p align="center">
  <strong>AI-powered desktop video editor that automatically removes filler words and silences.</strong>
</p>

<p align="center">
  <a href="#features">Features</a> &bull;
  <a href="#quick-start">Quick Start</a> &bull;
  <a href="#how-it-works">How It Works</a> &bull;
  <a href="#tech-stack">Tech Stack</a> &bull;
  <a href="#project-structure">Project Structure</a> &bull;
  <a href="#contributing">Contributing</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-blue?style=flat-square" alt="Platform" />
  <img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="License" />
  <img src="https://img.shields.io/badge/tauri-v2-orange?style=flat-square" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/react-v19-61DAFB?style=flat-square" alt="React 19" />
  <img src="https://img.shields.io/badge/rust-backend-DEA584?style=flat-square" alt="Rust" />
</p>

---

<p align="center">
  <img src="public/screenshots/image4.png" alt="CutClean - Full editing view with transcript and AI tools" width="100%" />
</p>

---

## The Problem

You just recorded a great video, but it's full of "um", "uh", "like", and awkward silences. Manually scrubbing through and cutting each one takes forever.

## The Solution

**CutClean** uses on-device ML to automatically detect and remove filler words and long silences from your videos. No cloud uploads. No subscriptions. Just clean, polished video in minutes.

---

## Features

| Feature | Description |
|---------|-------------|
| **Filler Word Detection** | Automatically detects "um", "uh", "like", "you know", and more using Whisper ML |
| **Silence Removal** | Finds and removes silences longer than 0.5 seconds |
| **Non-Destructive Editing** | Toggle segments on/off — nothing is permanently deleted until you export |
| **Transcript Editor** | Full word-level transcript with click-to-seek and word deletion |
| **Timeline View** | Canvas-based timeline with waveform visualization |
| **Quality Export** | Export in 1080p, 2K, or 4K with configurable quality settings |
| **100% Local** | All processing happens on your machine. Your videos never leave your computer |
| **Cross-Platform** | Runs natively on macOS (M1+) and Windows 10/11 |

---

## Quick Start

### Prerequisites

- **Node.js** v23+ &nbsp;&nbsp;|&nbsp;&nbsp; **Rust** (latest stable) &nbsp;&nbsp;|&nbsp;&nbsp; **FFmpeg** (in PATH)
- **macOS** 11+ (Apple Silicon) or **Windows** 10/11 (64-bit)

### Install & Run

```bash
# Clone the repo
git clone https://github.com/dennisrongo/cut-clean.git
cd cut-clean

# Install dependencies
npm install

# Launch in development mode
npm run tauri:dev
```

### Build for Production

```bash
npm run tauri:build
```

---

## How It Works

```
 Import Video       Analyze         Review & Edit        Export
 +-----------+    +----------+    +---------------+    +--------+
 |  Drop MP4 | -> | Whisper  | -> | Toggle words  | -> | Clean  |
 |  file in   |    | ML model |    | on timeline   |    | MP4    |
 +-----------+    +----------+    +---------------+    +--------+
                       |
              Runs 100% locally
              on your machine
```

1. **Import** your MP4 video
2. **Analyze** — CutClean transcribes the audio and detects filler words + silences
3. **Review** — Browse the transcript, toggle words/segments on or off
4. **Export** — Generate a clean video with all the unwanted parts removed

### Screenshots

<table>
  <tr>
    <td width="50%">
      <img src="public/screenshots/image.png" alt="Clean workspace" />
      <p align="center"><sub><b>Clean Workspace</b> — Start a new project</sub></p>
    </td>
    <td width="50%">
      <img src="public/screenshots/image2.png" alt="Video loaded" />
      <p align="center"><sub><b>Video Loaded</b> — Import and preview your video</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="public/screenshots/image3.png" alt="Transcription in progress" />
      <p align="center"><sub><b>AI Transcription</b> — On-device Whisper ML processing</sub></p>
    </td>
    <td width="50%">
      <img src="public/screenshots/image4.png" alt="Full editing view" />
      <p align="center"><sub><b>Edit & Review</b> — Transcript, video, and AI tools</sub></p>
    </td>
  </tr>
</table>

---

## Tech Stack

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Desktop Shell** | Tauri 2 | Native window, system APIs, file access |
| **Frontend** | React 19 + TypeScript | UI with canvas-based timeline |
| **Styling** | Tailwind CSS 4 + shadcn/ui | Modern, accessible component library |
| **Backend** | Rust | Video processing, ML inference |
| **ML** | Whisper (via whisper-rs) | Speech-to-text with word-level timestamps |
| **Video** | FFmpeg CLI | Encoding, decoding, stitching |
| **State** | Zustand + Zundo | State management with undo/redo |

### Architecture

CutClean follows an **ultra-low-latency pattern** — all Tauri commands return in under 5ms. Heavy operations (analysis, export) run on background threads and emit progress events to the frontend.

```
Presentation (React)  <-->  IPC Bridge (Tauri)  <-->  Services (Rust)  <-->  FFmpeg / Whisper
```

---

## Project Structure

```
cutclean/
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
└── tests/                      # Test files
```

---

## Development

```bash
# Frontend + Tauri dev mode (hot reload)
npm run tauri:dev

# Run tests
npm run test                  # Rust backend tests
npm run test:frontend         # Jest frontend tests

# Type checking
npm run lint                  # TypeScript
npm run lint:backend          # Rust clippy
```

---

## Constraints

- **Format:** MP4 (H.264) only
- **Language:** English filler word detection
- **Duration:** Max 15 min per video, 1 hour per project
- **Platforms:** macOS M1+ and Windows 10/11

---

## Contributing

Contributions are welcome! Please open an issue first to discuss what you'd like to change.

1. Fork the repo
2. Create your branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes
4. Push to the branch
5. Open a Pull Request

---

## License

MIT License. See [LICENSE](LICENSE) for details.

---

<p align="center">
  <sub>Built with Tauri, React, Rust, and Whisper ML</sub>
</p>
