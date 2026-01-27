# External Integrations

**Analysis Date:** 2026-01-27

## APIs & External Services

**Machine Learning Models:**
- Whisper Speech-to-Text Models - Downloaded from HuggingFace
  - SDK/Client: Built-in Rust implementation (no external API)
  - Source: https://huggingface.co/ggerganov/whisper.cpp/resolve/main
  - Models available: Tiny (74MB), Base (142MB), Small (466MB), Medium (1.5GB), Large (2.9GB)
  - Protocol: Direct HTTP downloads via reqwest client

## Data Storage

**Databases:**
- No external database detected
- Local file system only for project storage

**File Storage:**
- Local filesystem only
- No cloud storage integration

**Caching:**
- Local disk cache for downloaded Whisper models
- In-memory caching for video processing operations
- No external caching service

## Authentication & Identity

**Auth Provider:**
- None detected - Local application only
- No user accounts or authentication required

## Monitoring & Observability

**Error Tracking:**
- None detected - Built-in console logging
- Rust tracing framework for backend logs
- No external error tracking service

**Logs:**
- Rust tracing with tracing-subscriber for backend
- Console logging for development
- No centralized logging service

## CI/CD & Deployment

**Hosting:**
- Tauri desktop application - local only
- No web hosting or cloud deployment

**CI Pipeline:**
- None detected in codebase
- Manual build process via Tauri CLI

## Environment Configuration

**Required env vars:**
- None detected - no external service credentials
- All operations use local resources

**Secrets location:**
- Not applicable - no external services
- Model downloads require no authentication

## Webhooks & Callbacks

**Incoming:**
- None detected - desktop application only

**Outgoing:**
- HTTP requests to HuggingFace for model downloads only
- No periodic API calls or data synchronization

---

*Integration audit: 2026-01-27*