# Feature Research: Text-Based Video Editor

**Domain:** Text-based video editing (Descript alternative)
**Researched:** 2025-01-27
**Confidence:** MEDIUM

---

## Executive Summary

Text-based video editing has matured significantly since Descript pioneered the approach. The market now includes traditional editors adding text features (Adobe Premiere Pro, DaVinci Resolve 20) and dedicated text-first tools. Research indicates clear table stakes expectations around word-level transcript editing, filler word removal, and timeline synchronization. Differentiation opportunities exist in local-first architecture, undo/redo depth, and project portability.

Key finding: **The paradigm shift from timeline-to-text is now validated by major players** — Adobe's 2025 Premiere Pro text-based editing and DaVinci Resolve 20's transcript tracks prove this is mainstream, not experimental.

---

## Table Stakes (Users Expect These)

Features users assume exist. Missing these = product feels incomplete.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Word-level transcript editing** | Delete words from transcript removes corresponding video | MEDIUM | Core value prop; must work bidirectionally |
| **One-click filler word removal** | "um", "uh", "like" detection/removal is standard | LOW | Already implemented in backend via `detect_fillers_async` |
| **Silence detection & trimming** | Remove awkward pauses automatically | LOW | Already implemented via `analyze_audio_async` |
| **Timeline synchronization** | Clicking transcript seeks video; playback highlights words | MEDIUM | Critical for UX confidence |
| **Transcript export (SRT/VTT)** | Content creators need captions | LOW | WebVTT is W3C standard |
| **Autosave** | Expectation since 2010s; data loss is unforgivable | MEDIUM | Requires atomic writes, recovery detection |
| **Basic undo/redo** | Cmd+Z/Cmd+Shift+Z expectation | MEDIUM | Must cover transcript edits |
| **Project save/load** | File-based persistence | MEDIUM | JSON format is standard |
| **Video export** | 1080p minimum; 4K expected for "modern" tools | HIGH | FFmpeg integration is complex |
| **Progress indicators** | Long operations need feedback | LOW | Already have event system |

### Table Stakes Detail

**Word-level transcript editing:**
- User highlights text, presses delete → video segment removed
- Must show visual indication of what will be cut (strikethrough, gray)
- Descript-style: "delete a paragraph and that entire section disappears from your video"
- Premiere Pro 2025 confirms: "delete video sections on the timeline via the transcript"

**Timeline synchronization:**
- Word-level highlighting during playback
- Click-to-seek on any word
- Video scrubber updates transcript position
- Split view (transcript left, timeline right) is standard

**Autosave patterns (from industry research):**
- Premiere Pro: Reduces intervals between autosaves to prevent loss
- Shotcut: Autosave folder for manual recovery after crash
- Common pattern: Auto-save every N minutes OR after N edits
- Must recover automatically on next launch

---

## Differentiators (Competitive Advantage)

Features that set product apart. Not required, but valued.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Local-first architecture** | No cloud dependency, privacy, offline work | MEDIUM | Descript requires cloud for some features |
| **Persistent undo across sessions** | Reopen project, undo yesterday's edits | HIGH | Requires edit log serialization |
| **Transparent project format** | JSON = human-readable, git-friendly | LOW | Descript uses opaque binary |
| **No subscription** | One-time purchase vs Descript's $24-65/mo | N/A (Business) | Major user pain point |
| **Unlimited transcription** | No per-minute charges | LOW | Descript caps on free/hobbyist tiers |
| **Edit history visualization** | See all changes, branch/merge | HIGH | Time-travel debugging for video |
| **Crash recovery validation** | Detect corruption, offer repair | MEDIUM | Adobe users report corrupted projects |
| **Asset non-destruction** | Never modify original media | LOW | Copy into project folder |

### Differentiation Detail

**Persistent undo across sessions:**
- Most editors: Undo stack cleared on app close
- Our approach: Serialize edit commands to `edits.json`
- Reopen = replay command log to restore state
- Enables "time travel" to any project state

**Transparent project format:**
- `.project/` folder with `project.json`, `transcript.json`, `timeline.json`, `edits.json`
- User can inspect, diff, even edit manually
- Version control friendly (git track project folder)
- Descript alternative: "No AI Credits, No Media Minutes" pricing is key differentiator cited by competitors

**Local-first value:**
- Descript: Cloud-dependent for some AI features
- Our tool: Everything runs on-device
- Privacy guarantee: no audio leaves machine
- Works offline (no internet required after initial model download)

---

## Anti-Features (Commonly Requested, Often Problematic)

Features that seem good but create problems.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| **AI voice cloning (Overdub)** | Fix mistakes without re-recording | Robotic output, ethical concerns, high complexity | Accept mistakes or re-record |
| **Real-time collaboration** | "Google Docs for video" | Massive complexity, conflict resolution, requires cloud | Share project files via git/drive |
| **Cloud sync/backup** | Work across devices | Privacy concern, subscription costs, requires infrastructure | User-controlled cloud storage |
| **Auto-editing AI** | "Make my video better" | Black box, unpredictable results, loss of control | Explicit tools, manual approval |
| **Social publishing integration** | One-click to YouTube | API maintenance, platform lock-in, scope creep | Export file, user uploads |
| **Mobile companion app** | Review on phone | Platform complexity, degraded UX, dev effort | Desktop-only, web player for review |
| **Advanced visual effects** | "Professional" features | Scope explosion, competes with Resolve/Premiere | Focus on cut-based editing |

### Anti-Feature Detail

**AI voice cloning (Overdub):**
- Descript's feature: Users report "robotic output that often sounds unnatural"
- Success rate: ~70% for corrections, worse for longer passages
- Ethical issues: Deepfake concerns, consent requirements
- **Recommendation:** Skip. Preserve authentic voice; re-record if needed.

**Real-time collaboration:**
- Descript has this; it's a major feature but also major complexity
- Requires: Websockets, conflict resolution, operational infrastructure
- **Alternative:** "Share project folder" works like Figma/linear — use existing tools

**Cloud sync:**
- Privacy concern: User's audio/video on someone else's servers
- Subscription model required to cover costs
- **Alternative:** User places project folder in Dropbox/iCloud/Drive if they want sync

---

## Feature Dependencies

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           FEATURE DEPENDENCY GRAPH                          │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌──────────────────┐                                                       │
│  │  Video Import    │  (already implemented)                               │
│  │  + Metadata      │                                                       │
│  └────────┬─────────┘                                                       │
│           │                                                                 │
│           ▼                                                                 │
│  ┌──────────────────┐                                                       │
│  │  Whisper         │  (already implemented)                               │
│  │  Transcription   │                                                       │
│  └────────┬─────────┘                                                       │
│           │                                                                 │
│           ▼                                                                 │
│  ┌──────────────────┐     ┌──────────────────┐                              │
│  │  Transcript      │────▶│  Timeline        │                              │
│  │  Editor          │     │  Synchronization │                              │
│  └────────┬─────────┘     └──────────────────┘                              │
│           │                                                                 │
│           ▼                                                                 │
│  ┌──────────────────┐                                                       │
│  │  Edit Logging    │                                                       │
│  │  (Command Log)   │                                                       │
│  └────────┬─────────┘                                                       │
│           │                                                                 │
│           ▼                                                                 │
│  ┌──────────────────┐     ┌──────────────────┐                              │
│  │  Undo/Redo       │────▶│  Autosave        │                              │
│  │  System          │     │  + Persistence   │                              │
│  └────────┬─────────┘     └────────┬─────────┘                              │
│           │                       │                                         │
│           ▼                       ▼                                         │
│  ┌──────────────────┐     ┌──────────────────┐                              │
│  │  Crash Recovery  │◀────│  Project         │                              │
│  │  + Validation    │     │  Save/Load       │                              │
│  └──────────────────┘     └────────┬─────────┘                              │
│                                   │                                         │
│                                   ▼                                         │
│                          ┌──────────────────┐                               │
│                          │  Video Export    │                               │
│                          │  + Rendering     │                               │
│                          └──────────────────┘                               │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘

Enhancement relationships (optional):

┌──────────────────┐         enhances         ┌──────────────────┐
│  Filler Word     │─────────────────────────▶│  Transcript      │
│  Detection       │                         │  Editor          │
└──────────────────┘                         └──────────────────┘

┌──────────────────┐         enables          ┌──────────────────┐
│  Edit History    │─────────────────────────▶│  A/B Testing     │
│  Visualization   │                         │  Variants        │
└──────────────────┘         (future)          └──────────────────┘
```

### Critical Dependencies

1. **Transcript Editor requires:**
   - Word-level transcription (already have)
   - Timestamp-to-video mapping (already have via `TranscriptionWord`)

2. **Undo/Redo requires:**
   - Edit logging (command pattern)
   - Immutable state updates (already using immutable patterns)

3. **Autosave requires:**
   - Project persistence format
   - Atomic write operations

4. **Crash Recovery requires:**
   - Autosave implementation
   - Validation system

5. **Export requires:**
   - Timeline regeneration from transcript edits
   - FFmpeg integration (already have via `stitch_videos`)

---

## MVP Definition

### Launch With (v1)

Minimum viable product — what's needed to validate the concept.

- [ ] **Transcript editor with word deletion** — Core value prop; delete text removes video
- [ ] **Playback synchronization** — Transcript highlights during playback, click-to-seek
- [ ] **Basic project persistence** — Save/load projects, manual save
- [ ] **Simple undo/redo** — Session-only, command pattern
- [ ] **Video export** — 1080p H.264 output
- [ ] **Autosave** — Every 2 minutes or after 10 edits

**Rationale:** These features deliver the core "text as source of truth" experience. Without export, users can't use the output. Without autosave, data loss kills trust.

### Add After Validation (v1.x)

Features to add once core is working.

- [ ] **Persistent undo** — Survives app restart
- [ ] **Crash recovery** — Auto-detect and offer recovery
- [ ] **SRT/VTT export** — Caption workflow
- [ ] **Multiple export presets** — 2K, 4K, different codecs
- [ ] **Edit history visualization** — See all changes

**Trigger:** Users validate core workflow and request these specific features.

### Future Consideration (v2+)

Features to defer until product-market fit is established.

- [ ] **Multiple speakers** — Speaker diarization
- [ ] **Search and replace** — Text-based bulk edits
- [ ] **Marker system** — Chapter markers, notes
- [ ] **Keyboard shortcuts** — Power user workflow
- [ ] **Plugin system** — Extensibility

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Transcript editor (word deletion) | HIGH | MEDIUM | P1 |
| Playback synchronization | HIGH | MEDIUM | P1 |
| Project persistence | HIGH | MEDIUM | P1 |
| Basic undo/redo | HIGH | MEDIUM | P1 |
| Video export (1080p) | HIGH | HIGH | P1 |
| Autosave | HIGH | MEDIUM | P1 |
| Filler word removal | HIGH | LOW | P1 (mostly done) |
| Silence detection | MEDIUM | LOW | P1 (done) |
| Crash recovery | MEDIUM | MEDIUM | P2 |
| Persistent undo | MEDIUM | HIGH | P2 |
| SRT/VTT export | MEDIUM | LOW | P2 |
| Edit history visualization | LOW | HIGH | P3 |
| Multiple export presets | LOW | MEDIUM | P3 |
| Speaker diarization | LOW | HIGH | P3 |
| Search and replace | LOW | MEDIUM | P3 |

**Priority key:**
- P1: Must have for launch (v1)
- P2: Should have, add when possible (v1.x)
- P3: Nice to have, future consideration (v2+)

---

## Competitor Feature Analysis

| Feature | Descript | Premiere Pro 2025 | DaVinci Resolve 20 | Our Approach |
|---------|----------|-------------------|-------------------|--------------|
| **Word-level editing** | Full (core feature) | Full via Text-Based Editing | Full via transcript tracks | Same (local Whisper) |
| **Transcription** | Cloud + local | Cloud-only | Cloud-only | Local-only (Whisper) |
| **Filler removal** | One-click, AI credits | Manual selection | Manual | One-click, local ML |
| **Undo/Redo** | Session-only | Session-only | Session-only | Persistent (differentiator) |
| **Project format** | Proprietary binary | Proprietary | Proprietary | JSON (transparent) |
| **Collaboration** | Real-time cloud | Frame.io (separate) | Frame.io (separate) | File-based (share folder) |
| **Pricing** | $24-65/month subscription | $23/month subscription | $295 one-time | One-time (TBD) |
| **Cloud required** | Partial (some features) | Yes (transcription) | Yes (transcription) | No (local-only) |

### Key Competitive Insights

1. **Big players validated text-based editing** — Premiere Pro and DaVinci both added it in 2024-2025
2. **All competitors use cloud for transcription** — Local-only is our differentiator
3. **Session-only undo is universal** — Persistent undo is a white-space opportunity
4. **Opaque project formats** — JSON transparency appeals to technical users

---

## Architecture Implications

### Undo/Redo: Command Pattern

```typescript
interface EditCommand {
  id: string;
  timestamp: number;
  type: 'delete_words' | 'restore_words' | 'edit_text';
  clipId: string;
  wordIds: string[];
  previousState?: EditCommand;  // For redo
}

// Commands stored in edits.json
// On load: replay commands to build current state
// Undo: pop from stack, apply inverse
```

### Project File Structure

```
MyProject.project/
├── project.json          # Metadata, clip list, export settings
├── transcript.json       # Word-level transcription data
├── timeline.json         # Current timeline state (regenerable)
├── edits.json           # Command log (undo/redo source of truth)
├── autosave/            # Auto-saved versions
│   ├── project-20250127-143022.json
│   └── project-20250127-144815.json
└── assets/              # Copied video files
    ├── clip1.mp4
    └── clip2.mp4
```

### Autosave Strategy

- Save to `autosave/` folder with timestamp
- Keep last 10 autosaves (configurable)
- On app launch: detect crash by comparing timestamps
- Prompt: "Recover from autosave?"

---

## UX Patterns for Transcript Editor

### Layout: Split View Standard

```
+--------------------------+--------------------------+
|                          |                          |
|      Transcript          |       Video Preview      |
|      (70% width)         |       (30% width)        |
|                          |                          |
|  [Word 1] [Word 2] ...   |  [Video playback here]   |
|                          |                          |
+--------------------------+--------------------------+
|                    Timeline Canvas                     |
|  [==== active ====][-- cut --][==== active ====]      |
+-------------------------------------------------------+
```

### Interaction Patterns

1. **Delete text:**
   - Highlight words → press Delete/backspace
   - Visual: strikethrough shows pending deletion
   - Confirmation: "Remove 2.3s from video?" (configurable)

2. **Playback:**
   - Current word highlighted in transcript
   - Auto-scroll transcript during playback
   - Click word → seek to that timestamp

3. **Undo:**
   - Cmd+Z undoes last edit
   - Visual: edited text flashes back, then restores

4. **Multiple selection:**
   - Shift+click for range
   - Cmd+click for non-contiguous
   - Context menu: "Delete selection"

---

## Open Questions (Requiring Phase-Specific Research)

1. **Timeline regeneration performance:**
   - Need to benchmark full project rebuild from command log
   - Target: under 100ms for typical 30-minute project
   - **Flag:** May need optimization phase

2. **Export rendering:**
   - FFmpeg `stitch_videos` command exists but not tested
   - Need to validate memory usage for long projects
   - **Flag:** Technical risk for 1-hour+ projects

3. **Undo stack limits:**
   - How many commands before performance degrades?
   - Should we snapshot periodically?
   - **Flag:** Need performance testing

---

## Sources

| Source | Type | Confidence | Notes |
|--------|------|------------|-------|
| [Descript Review 2025 - Blog Recode](https://blogrecode.com/descript-review-guide-to-text-based-video-editing/) | Product review | HIGH | 14 months usage data, detailed feature analysis |
| [Top 5 Text-Based Video Editing Tools 2025 - OpenClip](https://openclip.app/blog/best-text-based-video-editing-tools) | Market survey | MEDIUM | Lists competitors, feature comparison |
| [Descript Alternatives 2025 - Jamie AI](https://www.meetjamie.ai/blog/descript-alternatives) | Competitive analysis | MEDIUM | Pricing model comparison |
| [Adobe Premiere Pro - Delete via transcript](https://community.adobe.com/t5/premiere-pro-discussions/how-to-delete-video-sections-on-the-timeline-via-the-transcript/m-p/15477596) | Official forum | HIGH | Confirms text-based deletion |
| [Recover projects after a crash - Adobe](https://helpx.adobe.com/premiere/desktop/troubleshooting/crash-issues/recover-projects-after-a-crash.html) | Official docs | HIGH | Autosave best practices |
| [Design Pattern for Undo Engine - StackOverflow](https://stackoverflow.com/questions/49755/design-pattern-for-undo-engine) | Technical discussion | HIGH | Command pattern recommendation |
| [ChunkyEdit: Text-first video editing - ACM CHI 2024](https://dl.acm.org/doi/10.1145/3613904.3642667) | Academic paper | HIGH | UX patterns for text-based editing |
| [ExpressEdit: Video Editing with Natural Language - arXiv 2024](https://arxiv.org/html/2403.17693v1) | Academic paper | MEDIUM | Multimodal editing research |
| [Blackmagic DaVinci Resolve 20 - Press Release](https://www.blackmagicdesign.com/media/release/20250404-02) | Official announcement | HIGH | Transcript tracks feature |
| [WebVTT - W3C Standard](https://www.w3.org/TR/webvtt1/) | Technical standard | HIGH | Caption export format |

---

## Research Notes

### Confidence Assessment

| Area | Confidence | Reason |
|------|------------|--------|
| Table stakes features | HIGH | Multiple sources agree; major players confirm |
| Differentiation opportunities | MEDIUM | Some competitive gaps identified; need user validation |
| Anti-features | MEDIUM | Based on user reviews; some speculation |
| Architecture patterns | HIGH | Standard software engineering patterns |
| UX patterns | MEDIUM | Academic research + tool analysis; limited user testing data |

### What Might Be Missing

1. **User interviews:** No direct user research; inferring from reviews
2. **Technical benchmarks:** Haven't tested our Whisper implementation for word-level accuracy
3. **Export performance:** FFmpeg stitching not yet tested at scale
4. **Undo stack limits:** No data on command log performance for large projects

### Recommended Next Steps

1. **Validate assumptions:** Create prototype transcript editor, test with 3-5 users
2. **Benchmark transcription:** Measure Whisper word-level accuracy on typical content
3. **Test export:** Validate `stitch_videos` performance on 30+ minute projects
4. **Research phase:** Deep dive into undo/redo implementation patterns before Phase 2

---

*Feature research for: Text-Based Video Editor (Descript Alternative)*
*Researched: 2025-01-27*
*Confidence: MEDIUM*
