# Requirements: Local-First Text-Based Video Editor

**Defined:** 2025-01-27
**Core Value:** Text is the source of truth — edit transcript, edit video

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Transcript Editing

- [x] **TRAN-01**: User can delete individual words from transcript to remove corresponding video segments
- [x] **TRAN-02**: User can delete paragraphs/segments to remove larger chunks of video
- [x] **TRAN-03**: User can switch between word-level and paragraph-level editing modes
- [x] **TRAN-04**: User can see visual indication of deleted words (strikethrough/gray)
- [x] **TRAN-05**: Transcript editor supports multi-word selection and batch deletion

### Project Persistence

- [x] **PERS-01**: User can manually save project to file
- [x] **PERS-02**: User can load existing project from file
- [x] **PERS-03**: Project files use JSON format with atomic writes (prevents corruption)
- [x] **PERS-04**: User can create new project
- [x] **PERS-05**: User can name and describe project
- [x] **PERS-06**: Recent projects list shows recently opened projects

### Timeline Features

- [x] **TIME-01**: Clicking any word in transcript seeks video to that timestamp
- [x] **TIME-02**: Video playback highlights current word in transcript
- [x] **TIME-03**: Timeline canvas visualizes cut segments (removed video shown distinctly)
- [x] **TIME-04**: Transcript edits reflect on timeline (bidirectional sync)
- [x] **TIME-05**: Timeline regenerates deterministically from transcript state

### Undo/Redo

- [x] **UNDO-01**: User can undo edits via Cmd+Z (session stack)
- [x] **UNDO-02**: User can redo undone edits via Cmd+Shift+Z
- [x] **UNDO-03**: Undo/redo state persists across app restarts (persistent command log)

### Export

- [ ] **EXPT-01**: User can render final video with transcript cuts applied
- [ ] **EXPT-02**: User can select export preset (1080p, 2K, 4K)
- [ ] **EXPT-03**: Export shows progress indicator with time estimate
- [ ] **EXPT-04**: Export can be cancelled by user
- [x] **EXPT-05**: User can preview edits in video player before export

### Crash Recovery

- [x] **RECV-01**: App detects crash on startup and offers recovered project
- [x] **RECV-02**: Recovery files stored in persistent location (not temp)

### Video Import (Already Validated)

- ✓ **IMP-01**: User can import MP4 video files into project
- ✓ **IMP-02**: Video metadata extracted (duration, fps, resolution)
- ✓ **IMP-03**: Original video files never modified

### Transcription (Already Validated)

- ✓ **TRAN-10**: Whisper transcription generates word-level timestamps
- ✓ **TRAN-11**: Transcription progress shown during processing
- ✓ **TRAN-12**: Multiple Whisper models available (tiny, base, small, medium, large)

### ML Detection (Already Validated)

- ✓ **ML-01**: Filler word detection identifies um/uh/like
- ✓ **ML-02**: Silence detection identifies quiet sections by dB threshold
- ✓ **ML-03**: User can adjust detection sensitivity

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Advanced Features

- **TRAN-20**: Multiple speaker detection (diarization)
- **TRAN-21**: Search and replace in transcript
- **EXPT-20**: SRT/VTT caption export
- **EXPT-21**: Custom export codecs and bitrates

### Enhanced Undo

- **UNDO-20**: Visual edit history timeline (branch/merge states)
- **UNDO-21**: Named savepoints/landmarks

### Collaboration

- **COLL-01**: Share project file for review
- **COLL-02**: Lock project while shared

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| AI voice cloning (Overdub) | Ethical concerns, robotic output, high complexity — preserve authentic voice |
| Real-time collaboration | Massive complexity, requires cloud — use file sharing instead |
| Cloud sync/backup | Privacy concern, subscription costs — user-controlled cloud storage |
| Social publishing integration | API maintenance, platform lock-in — export file, user uploads |
| Mobile companion app | Platform complexity, degraded UX — desktop-only |
| Advanced visual effects | Scope explosion — focus on cut-based editing |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| TRAN-01 | Phase 1 | Complete |
| TRAN-02 | Phase 1 | Complete |
| TRAN-03 | Phase 1 | Complete |
| TRAN-04 | Phase 1 | Complete |
| TRAN-05 | Phase 1 | Complete |
| PERS-01 | Phase 4 | Complete |
| PERS-02 | Phase 4 | Complete |
| PERS-03 | Phase 4 | Complete |
| PERS-04 | Phase 4 | Complete |
| PERS-05 | Phase 4 | Complete |
| PERS-06 | Phase 4 | Complete |
| TIME-01 | Phase 2 | Complete |
| TIME-02 | Phase 2 | Complete |
| TIME-03 | Phase 2 | Complete |
| TIME-04 | Phase 2 | Complete |
| TIME-05 | Phase 2 | Complete |
| UNDO-01 | Phase 3 | Complete |
| UNDO-02 | Phase 3 | Complete |
| UNDO-03 | Phase 3 | Complete |
| EXPT-01 | Phase 5 | Pending |
| EXPT-02 | Phase 5 | Pending |
| EXPT-03 | Phase 5 | Pending |
| EXPT-04 | Phase 5 | Pending |
| EXPT-05 | Phase 2 | Complete |
| RECV-01 | Phase 4 | Complete |
| RECV-02 | Phase 4 | Complete |

**Coverage:**
- v1 requirements: 23 new + 12 validated = 35 total
- Mapped to phases: 35
- Unmapped: 0 ✓

---
*Requirements defined: 2025-01-27*
*Last updated: 2026-01-27 - Phase 4 (PERS-01 through PERS-06, RECV-01, RECV-02, UNDO-01 through UNDO-03) complete*
