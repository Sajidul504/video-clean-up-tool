# Technology Stack

**Analysis Date:** 2026-01-27

## Languages

**Primary:**
- TypeScript 5.9.3 - Frontend React application
- Rust 2021 - Tauri backend services

**Secondary:**
- JavaScript (ES2020) - React component code
- None detected for external integrations

## Runtime

**Environment:**
- Tauri 2 - Cross-platform desktop application runtime
- Node.js (project type: module)

**Package Manager:**
- npm 8.x.x (based on package.json)
- Cargo - Rust dependency management

**Lockfile:**
- package.json (npm)
- Cargo.lock (Rust)

## Frameworks

**Core:**
- React 19.2.4 - UI framework with TypeScript
- Tauri 2 - Desktop application framework with Rust backend
- Vite 7.3.1 - Build tool and development server

**Testing:**
- Jest 30.2.0 - Frontend unit testing framework
- Jest Environments:
  - jsdom 30.2.0 - DOM testing
  - @testing-library/react 16.3.2 - React component testing
  - @testing-library/user-event 14.6.1 - User simulation

**Build/Dev:**
- TypeScript 5.9.3 - Type checking and compilation
- Tauri CLI 2.9.6 - Build and development tools
- Cargo Clippy - Rust linter

## Key Dependencies

**Critical:**
- @tauri-apps/api 2.9.1 - Tauri API for frontend/backend communication
- @tauri-apps/plugin-dialog 2.6.0 - File dialog integration
- ffmpeg-next 7.0.0 - Static FFmpeg libraries for video/audio processing

**Infrastructure:**
- tauri-plugin-opener 2 - Opening files/URLs
- tauri-plugin-global-shortcut 2 - Global keyboard shortcuts
- tauri-plugin-dialog 2 - Native file dialogs
- reqwest 0.12.0 - HTTP client for model downloads

**UI/UX:**
- tailwindcss 4.1.18 - Utility-first CSS framework
- postcss 8.5.6 - CSS transformation tool
- autoprefixer 10.4.23 - CSS vendor prefixing
- class-variance-authority 0.7.1 - Component variant management
- clsx 2.1.1 - Conditional class names
- lucide-react 0.563.0 - Icon library
- sonner 2.0.7 - Toast notifications

## Configuration

**Environment:**
- Path aliases defined in tsconfig.json for module resolution
- Environment variables prefixed with "VITE_" or "TAURI_" are available
- No external environment file configurations detected

**Build:**
- Tauri build configuration in src-tauri/Tauri.toml
- Vite configuration with React plugin and path aliases
- PostCSS configuration for Tailwind CSS
- TypeScript strict mode enabled
- Tailwind CSS v4 configuration with JIT compilation

## Platform Requirements

**Development:**
- Node.js 18+ (inferred from package.json dependencies)
- Rust 1.71+ (edition 2021)
- FFmpeg (bundled statically via ffmpeg-next)

**Production:**
- macOS M1+ and Windows 10/11 only (per constraints)
- No external service dependencies
- Standalone application with bundled dependencies

---

*Stack analysis: 2026-01-27*