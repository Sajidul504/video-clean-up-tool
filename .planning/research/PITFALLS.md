# Pitfalls Research

**Domain:** Text-based video editor (Descript alternative)
**Researched:** 2025-01-27
**Confidence:** MEDIUM

## Critical Pitfalls

### Pitfall 1: Transcript-Video Desync from Timestamp Drift

**What goes wrong:**
After multiple edits, the transcript no longer matches the video timeline. A user clicks a word at 2:15, but the video jumps to 2:18. Deleted words appear to still exist in the timeline, or surviving words play at wrong times. Export produces videos with silent gaps or missing content.

**Why it happens:**
- Whisper timestamps have microsecond-level imprecision
- Each cut operation can compound floating-point errors
- Frame rate rounding (29.97 vs 30 fps) creates drift
- Multiple edits accumulate timing offsets
- Word-level edits don't properly recalculate downstream timestamps

Research shows Adobe Premiere Pro 2025 had a bug where audio shifts by 1 microsecond per cut, accumulating to 1-3 frames of drift after multiple edits. Low-bitrate or compressed audio sources exacerbate timestamp drift in transcription systems.

**Consequences:**
- User deletes word at 5:30, but video still plays audio from 5:28-5:31
- Click-to-seek functionality becomes unreliable
- Export includes segments that should have been removed
- Users lose trust in the "text is source of truth" promise

**How to avoid:**
1. Store timeline as **absolute frame positions**, not floating-point seconds
2. Use **integer-based timebase** (e.g., nanoseconds or frames) throughout
3. Implement **drift compensation** on each edit operation
4. Store **original source timestamps** separately from **edited timeline positions**
5. Re-run Whisper re-alignment on edits near boundaries (optional but ideal)
6. Validate sync on export: assert `endTime - startTime == expectedDuration ± 1 frame`

**Warning signs:**
- Transcript cursor doesn't align with video playback
- Exported video has silent gaps or audio glitches
- Users report "I deleted that word but it's still there"
- Timeline duration calculations are off by seconds on long videos

**Phase to address:**
Phase 3 (Text-Based Transcript Editor) — must be solved before word-level editing ships

---

### Pitfall 2: Project File Corruption from Partial Writes

**What goes wrong:**
Application crashes during save, leaving `project.json` as a 0-byte file or containing only the opening `{`. User loses hours of work. On restart, the app fails to parse the file and shows "corrupt project" error with no recovery path.

**Why it happens:**
- Writing directly to the project file without atomic operations
- JSON serialization completes but disk flush doesn't happen before crash
- System power loss mid-write
- Filesystem doesn't guarantee write ordering
- Multiple files (project.json, transcript.json, timeline.json) written without transaction

Research confirms 2025 had increased reports of Premiere Pro projects where BOTH the main project AND all auto-save versions became corrupted simultaneously.

**Consequences:**
- Total data loss for user's session
- Loss of trust in the application
- Users abandon the tool after one corruption incident
- Negative reviews mentioning "lost my project"

**How to avoid:**
1. **Atomic write pattern**: Write to `.tmp` file, `fsync()`, then `rename()` over target
2. Ensure temp file is on **same filesystem/partition** as target (atomic rename requirement)
3. Implement **versioned saves**: keep last N versions (project.v1.json, project.v2.json)
4. Write **backup file first** before overwriting main file
5. Use **file locking** during writes to prevent concurrent access
6. Include **file integrity checksum** (SHA-256) in project structure
7. Validate JSON **before** replacing the target file

```rust
// Correct atomic write pattern:
fn save_project(path: &Path, data: &Project) -> Result<()> {
    let tmp_path = path.with_extension("json.tmp");
    let serialized = serde_json::to_string_pretty(data)?;
    fs::write(&tmp_path, serialized)?;
    fsync(&tmp_path)?;  // Critical: ensure data is on disk
    fs::rename(&tmp_path, path)?;  // Atomic on same filesystem
    Ok(())
}
```

**Warning signs:**
- Auto-save runs but files don't change timestamp
- Application crashes during save operations
- 0-byte files appearing in project directory
- JSON parse errors on valid-looking files

**Phase to address:**
Phase 4 (Project Persistence) — atomic writes must be in first implementation, not added later

---

### Pitfall 3: Undo/Redo Memory Leaks and State Desync

**What goes wrong:**
After editing for an hour, the application consumes 2+ GB of RAM. Clicking "undo" produces unexpected results—deleted words reappear but video segments don't restore. Eventually the app crashes with out-of-memory errors.

**Why it happens:**
- Command pattern stores full state snapshots instead of deltas
- Event listeners not cleaned up when undoing
- Video segment references held in undo stack prevent garbage collection
- Circular references between transcript words and video segments
- No limit on undo history size

Common undo/redo issues include state desynchronization, object destruction problems during undo operations, and memory overhead from storing state snapshots or command history.

**Consequences:**
- Application becomes sluggish after ~30 minutes of editing
- Undo produces "impossible" states (e.g., transcript shows deleted word, timeline shows it removed)
- Forced restarts lose undo history
- Users learn to save frequently and avoid undo

**How to avoid:**
1. Use **command pattern with reversible operations**, not state snapshots
2. Store **inverse operations** (e.g., `{type: "delete", wordId, startTime, endTime}`)
3. Implement **undo stack size limit** (default: 100 operations)
4. Use **weak references** for video segment data in commands
5. Include **state hash validation** on undo/redo
6. Provide **undo persistence** across sessions (optional, for recovery)
7. Document which operations are undoable vs. not

```typescript
// Correct: Store inverse operation
interface DeleteWordsCommand {
  type: "deleteWords";
  clipId: string;
  wordIds: string[];
  // Store minimal data needed to restore
  removed: Array<{id: string; word: string; startTime: number; endTime: number}>;
}

interface Undoable {
  execute(): Promise<void>;
  undo(): Promise<void>;
  canUndo(): boolean;
}
```

**Warning signs:**
- Memory usage increases monotonically during editing session
- Clicking undo after many operations produces visual glitches
- Undo stack has entries user doesn't remember making
- Performance degrades with project size, not just content

**Phase to address:**
Phase 5 (Edit Logging & Undo/Redo) — memory limits and validation are non-negotiable

---

### Pitfall 4: Timeline Regeneration Performance Collapse

**What goes wrong:**
After deleting 50 words scattered throughout a 20-minute video, timeline regeneration takes 3+ seconds. UI freezes during this time. User has to wait after each edit before continuing. The editor feels sluggish compared to traditional timeline editors.

**Why it happens:**
- Naive O(n²) algorithm: each deletion shifts all subsequent segments
- Regenerating entire waveform on every edit
- Re-calculating all clip boundaries on every change
- Running on main thread instead of worker
- No memoization or incremental updates

Research indicates Adobe Premiere Pro 2025 users reported the text/transcript panel becoming "extremely slow" specifically with transcription features.

**Consequences:**
- Editing workflow becomes tedious
- Users revert to traditional video editors
- App reputation: "great idea, too slow"
- Cannot handle long-form content (podcasts, lectures)

**How to avoid:**
1. **Incremental updates**: Only regenerate affected timeline sections
2. **Use off-main-thread architecture** for timeline calculation
3. **Lazy waveform generation**: Don't regenerate on every edit
4. **Debounce regeneration**: Wait 100-300ms after user stops typing
5. **Virtualize rendering**: Canvas-based timeline only draws visible area
6. **Cache timeline snapshots**: For rapid undo/redo
7. **Set performance budget**: Timeline regen < 100ms for typical projects

**Warning signs:**
- UI freezes after typing/deleting in transcript
- Timeline visible lag after edits
- CPU usage spikes to 100% on edit operations
- Frame rate drops during timeline scrolling

**Phase to address:**
Phase 3 (Text-Based Transcript Editor) — performance is part of acceptance criteria

---

### Pitfall 5: Asset Path Breaking on Project Move

**What goes wrong:**
User moves project folder to external drive or different location. On open, app shows "missing video" errors. Transcript loads but clips panel shows thumbnails with "file not found". Project is unusable.

**Why it happens:**
- Storing absolute file paths to source videos
- Copying project folder without assets
- User moves source video outside project structure
- Case sensitivity differences between macOS and Windows
- Drive letter changes on Windows (D: vs E:)

Research from 2025 video editor discussions indicates that asset management is a top reason for project corruption issues.

**Consequences:**
- Users create projects that become unrecoverable
- Sharing projects between machines fails
- Cloud sync (Dropbox, Google Drive) breaks references
- Users must manually relink assets on every open

**How to avoid:**
1. **Copy assets into project folder** on import (make project self-contained)
2. Use **relative paths** from project root for all assets
3. Implement **asset validation** on project open
4. Provide **asset relocation dialog** when files are missing
5. Store **file checksums** to detect when source was modified
6. Never modify original source files
7. Document the expected folder structure clearly

**Warning signs:**
- "File not found" errors in console
- Broken image thumbnails in clips panel
- Export fails with missing asset errors
- Moving project folder breaks references

**Phase to address:**
Phase 4 (Project Persistence) — asset copying must happen on import

---

## Moderate Pitfalls

### Pitfall 6: Auto-save vs Manual Save Conflicts

**What goes wrong:**
User manually saves project, but auto-save triggers simultaneously, resulting in corrupted data or lost changes. User sees "saved at 3:04 PM" notification but their last changes are missing.

**Why it happens:**
- Two write operations racing without coordination
- Auto-save overwrites manual save with older data
- Manual save overwrites auto-save with different data
- No mutex/lock around save operations

**How to avoid:**
1. Track **save-in-progress flag** to prevent concurrent saves
2. On manual save, **cancel pending auto-save** and execute immediately
3. On auto-save, **check if manual save pending**, skip if so
4. Show **last-saved timestamp** clearly in UI
5. Implement **save queue** with deduplication

**Phase to address:**
Phase 4 (Project Persistence)

---

### Pitfall 7: JSON Performance with Large Transcripts

**What goes wrong:**
A 60-minute video with 15,000 words takes 5+ seconds to save/load. JSON.stringify/parse blocks the UI. Memory usage spikes to 500MB during these operations.

**Why it happens:**
- Serializing entire project state on every save
- No streaming or incremental JSON handling
- Redundant data in JSON (duplicating video metadata per word)
- Reusing JSON serializer instances incorrectly

Research shows that 500MB JSON files can consume 2-4GB RAM during parsing.

**How to avoid:**
1. **Split project files**: project.json (metadata), transcript.json (words), timeline.json (computed state)
2. Use **streaming JSON** for large arrays (word-level transcript)
3. Implement **incremental saves**: only write changed files
4. Consider **binary format** for transcript data if JSON remains slow
5. Cache **JSON serializer options** (for Rust/TypeScript backends)

**Phase to address:**
Phase 4 (Project Persistence) — profile with 15,000+ word transcripts

---

### Pitfall 8: Non-Destructive Editing Complexity Explosion

**What goes wrong:**
After 100 edits, the edit log becomes impossible to reason about. Undoing edit #47 produces unexpected results. Timeline regeneration becomes slower as more edits accumulate.

**Why it happens:**
- Edit operations don't compose cleanly
- Later edits depend on state created by earlier edits
- No consolidation of related operations
- Edit log never compacts or simplifies

**How to avoid:**
1. **Group related operations** into single undoable action (e.g., "delete paragraph" vs 50x "delete word")
2. Implement **edit coalescing** for rapid sequential changes
3. Store edits as **operations on original state**, not cumulative deltas
4. Consider **periodic state snapshot** to truncate edit history
5. Provide **"collapse timeline"** operation to finalize edits

**Phase to address:**
Phase 5 (Edit Logging & Undo/Redo)

---

## Minor Pitfalls

### Pitfall 9: Crash Without Auto-save Recovery

**What goes wrong:**
Application crashes. User restarts, but all work since last manual save is gone. Auto-save ran 10 minutes ago but recovery file wasn't preserved.

**Why it happens:**
- Auto-save files stored in temp directory (cleaned on restart)
- No crash detection or recovery flow
- Auto-save not triggered frequently enough
- Recovery files deleted after successful open

**How to avoid:**
1. Store **recovery files in persistent location** (not temp)
2. Check for recovery files on startup, prompt user
3. Auto-save **every 2-5 minutes**, not just on explicit actions
4. Keep **3-5 recovery snapshots** rolling
5. Clear recovery files only after successful user confirmation

**Phase to address:**
Phase 4 (Project Persistence)

---

### Pitfall 10: Transcript Selection Performance at Scale

**What goes wrong:**
Double-clicking a word to select it takes 200ms. Drag-selecting 20 words freezes UI for 1-2 seconds. Scrolling through transcript with 10,000 words stutters.

**Why it happens:**
- React re-rendering entire transcript on each selection change
- No virtualization for long transcript lists
- Selection state stored at component level, not optimized
- Word-level DOM elements (10,000+ nodes)

**How to avoid:**
1. **Virtualize transcript rendering** (react-window or react-virtuoso)
2. Store **selection state in efficient data structure** (interval tree)
3. Use **Canvas-based text rendering** for display, not DOM nodes
4. Implement **selection optimization**: track ranges, not individual words
5. Profile with 15,000+ word transcripts

**Phase to address:**
Phase 3 (Text-Based Transcript Editor)

---

## Technical Debt Patterns

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| In-memory project state only | Faster development | Data loss on crash | Never - user data is sacred |
| Floating-point timestamps | Simpler math | Drift accumulation | Never - use fixed-point |
| Undo state snapshots | Easier to implement | Memory explosion | Never - use command pattern |
| Single-threaded save ops | Simpler code | UI freezes | Acceptable for MVP, must fix later |
| No edit coalescing | Ships sooner | Undo stack unusable | Acceptable for MVP, fix in Phase 5 |
| No validation on load | Faster development | Corrupt projects crash app | Never - validate early |

---

## Integration Gotchas

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Whisper transcription | Assuming word timestamps are frame-perfect | Re-align to frame boundaries, validate drift |
| FFmpeg export | Using `-ss` with floating-point seconds | Use frame-based seeks or nanoseconds |
| Tauri file system | Using non-atomic file writes | Write tmp + fsync + rename pattern |
| React state | Storing transcript as simple array | Use normalized state with entity cache |
| Canvas timeline | Redrawing on every frame | Use dirty rectangle, offscreen canvas |

---

## Performance Traps

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| O(n²) timeline regen | Edits get slower as project grows | Use incremental updates, segment tree | ~100+ edits |
| No virtualization | Transcript scrolling stutters | React-window, Canvas text | ~5,000+ words |
| Full JSON parse on save | Save takes seconds | Split files, streaming JSON | ~10,000+ words |
| Main-thread processing | UI freezes during operations | Background thread for timeline/export | Any project > 5 min |
| Undo stack unlimited | Memory grows forever | Cap at 100-500 operations | ~1 hour of editing |

---

## UX Pitfalls

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| No save indicator | User doesn't know if work is safe | Show "Saved at 3:04 PM" clearly |
| Silent auto-save | User surprised when changes appear | Show brief notification on auto-save |
| Undo without redo support | User can't recover from undo | Always implement undo/redo together |
| No recovery prompt | User doesn't know recovery exists | On startup: "Found recovered project from [time]" |
| Missing save button | User feels out of control | Keep manual save even with auto-save |

---

## "Looks Done But Isn't" Checklist

- [ ] **Transcript editor**: Often missing timestamp drift handling — verify by deleting words at 10+ minute mark and checking seek accuracy
- [ ] **Project save**: Often missing atomic writes — verify by killing process during save and checking file integrity
- [ ] **Undo/redo**: Often missing memory limits — verify by editing for 30+ minutes and checking RAM usage
- [ ] **Asset management**: Often missing file copying — verify by moving project folder and re-opening
- [ ] **Export**: Often missing sync validation — verify by checking exported video matches transcript cuts
- [ ] **Recovery**: Often missing startup recovery check — verify by crashing app and checking for recovery prompt
- [ ] **Long transcript support**: Often missing virtualization — verify by loading 60+ minute video and checking scroll performance

---

## Recovery Strategies

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Project file corruption | HIGH | Implement atomic writes first; recovery requires manual JSON repair or backup restoration |
| Timestamp drift | MEDIUM | Re-align transcript to video using word-level re-alignment or manual correction mode |
| Undo stack desync | HIGH | Store state hashes for validation; on desync, truncate undo stack to last valid state |
| Asset path breaking | MEDIUM | Implement asset relocation dialog; allow user to browse for missing files |
| Memory leak | MEDIUM | Set undo stack limit; provide "clear history" command; restart app |

---

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Timestamp drift | Phase 3 - Text-Based Transcript Editor | Delete word at 10min+, seek to verify sync, export and validate |
| Project corruption | Phase 4 - Project Persistence | Kill process during save, verify file integrity, open successfully |
| Undo/redo memory leaks | Phase 5 - Edit Logging & Undo/Redo | Edit for 30+ minutes, verify RAM < 500MB, undo works correctly |
| Timeline regen performance | Phase 3 - Text-Based Transcript Editor | Delete 50+ words, verify regen < 100ms |
| Asset path breaking | Phase 4 - Project Persistence | Move project folder, re-open, verify all assets load |
| Auto-save conflicts | Phase 4 - Project Persistence | Trigger manual + auto-save simultaneously, verify no corruption |
| JSON performance | Phase 4 - Project Persistence | Test with 15,000+ word transcript, verify load < 1s |
| Non-destructive complexity | Phase 5 - Edit Logging & Undo/Redo | Perform 100 edits, verify undo stack remains coherent |
| Crash recovery | Phase 4 - Project Persistence | Crash app, restart, verify recovery prompt appears |
| Transcript selection | Phase 3 - Text-Based Transcript Editor | Load 60-min video, verify scrolling at 60fps |

---

## Sources

### High Confidence (Official Documentation)
- [Adobe Premiere Pro - Recover projects after a crash](https://helpx.adobe.com/premiere/desktop/troubleshooting/crash-issues/recover-projects-after-a-crash.html) - Official Adobe crash recovery documentation
- [Apple Core App Behaviors - Document-based apps](https://developer.apple.com/library/archive/documentation/DataManagement/Conceptual/DocBasedAppProgrammingGuideForOSX/StandardBehaviors/StandardBehaviors.html) - Official Apple guidelines for auto-save and document handling

### Medium Confidence (Verified Articles & Discussions)
- [Atomic File Writes on Windows](https://antonymale.co.uk/windows-atomic-file-writes.html) - Detailed implementation of atomic writes (11-step algorithm)
- [How to avoid conflict between AutoSave and Manual Save](https://stackoverflow.com/questions/39507361/how-to-avoid-conflict-between-autosave-and-manual-save-functionality) - StackOverflow discussion on save conflicts
- [Avoiding corrupting JSON during save](https://stackoverflow.com/questions/64919540/avoiding-corrupting-json-during-save-to-file-in-case-of-power-outages) - Atomic write pattern for JSON
- [React Query Autosave: Preventing Data Loss & Race Conditions](https://www.pz.com.au/insights/react-query-autosave-data-integrity) - Mutation queue approach for autosave
- [Handling Large JSON in .NET](https://medium.com/@jeslurrahman/handling-large-json-in-net-strategies-to-enhance-performance-0cd5de4aa32b) - JSON performance strategies
- [JSON Parsing for Large Payloads](https://towardsdatascience.com/json-parsing-for-large-payloads-balancing-speed-memory-and-scalability/) - Memory and performance tradeoffs
- [BBC React Transcript Editor](https://github.com/bbc/react-transcript-editor/blob/master/docs/features-list.md) - Reference implementation for transcript editing
- [Autosave design pattern](https://ui-patterns.com/patterns/autosave) - UX patterns for autosave functionality
- [Super Editor - Undo/Redo Design Thoughts](https://github.com/superlistapp/super_editor/wiki/Design-Thoughts:-Undo-Redo) - Undo/redo implementation patterns

### Low Confidence (Community Reports - Use as Signals)
- [Adobe Community - Premiere Pro 2025 project file corrupted](https://community.adobe.com/t5/premiere-pro-bugs/premiere-pro-2025-project-file-corrupted-amp-autosaves-also-won-t-open/idi-c-15441213) - User reports of 2025 corruption issues
- [Reddit - Descript honest review](https://www.reddit.com/r/Descript/comments/17z5bkh/an_honest_review_of_descript_and_why_i_cancelled/) - User feedback on performance issues
- [Reddit - Premiere Pro 2025 slow text panel](https://www.reddit.com/r/editors/comments/1m24zl4/premiere_pro_2025_slow_text_panel/) - Transcript panel performance issues in 2025
- [Reddit - Sick of Premiere Pro bugs](https://www.reddit.com/r/davinciresolve/comments/1lp3ofw/sick_of-premiere_pro-bugs_is_davinci_more_stable/) - Stability comparison discussion
- [Adobe Community - Replacing clips causes timecode drift](https://community.adobe.com/t5/premiere-pro-discussions/re-replacing-multiple-selected-clips-with-same-so/td-p/14187060) - Timecode drift in multi-cut scenarios
- [Reddit - Final Cut Pro multicam sync issues](https://www.reddit.com/r/finalcutpro/comments/1p2rd9n/10_min_into_the_multicam_show_im_editing_the_2/) - Sync drift in long-form multicam

### Academic Papers
- [A Conflict-Free Replicated JSON Datatype](https://arxiv.org/pdf/1608.03960) - CRDT approach for JSON (MEDIUM confidence)

---
*Pitfalls research for: Text-based video editor (Descript alternative)*
*Researched: 2025-01-27*
