---
phase: 04-project-persistence
plan: 05
subsystem: autosave
tags: [autosave, change-detection, tauri, rust, react-hooks]

# Dependency graph
requires:
  - phase: 04-project-persistence
    provides: [atomic_write_json, crash_recovery, project_file_types]
provides:
  - Autosave system with 60-second interval and change detection
  - Autosave writes to autosave.vep in app data directory
  - Automatic saves after transcription and analysis completion
affects: [phase-05-export]

# Tech tracking
tech-stack:
  added: [useProjectAutosave hook]
  patterns: [change-detection-via-hash, ref-callback-pattern, manual-save-cooldown]

key-files:
  created: [src/hooks/useProjectAutosave.ts]
  modified: [src-tauri/src/commands/mod.rs, src-tauri/src/lib.rs, src/App.tsx, src/hooks/useAnalysis.ts]

key-decisions:
  - "60-second autosave interval balances responsiveness with disk wear"
  - "Hash-based change detection avoids unnecessary disk writes"
  - "10-second cooldown after manual save prevents autosave overwriting user's explicit save"
  - "Autosave only triggers for projects with actual content (clips or transcribed video)"
  - "useRef pattern solves dependency cycle between useAnalysis and useProjectAutosave"

patterns-established:
  - "Autosave hook pattern: change detection + interval + manual save cooldown"
  - "Trigger pattern: autosave after major async operations (transcription, analysis)"

# Metrics
duration: 4min
completed: 2026-01-28
---

# Phase 4 Plan 5: Autosave with Change Detection Summary

**Autosave system using hash-based change detection with 60-second interval and automatic saves after transcription/analysis**

## Performance

- **Duration:** 4 minutes
- **Started:** 2026-01-28T05:24:23Z
- **Completed:** 2026-01-28T05:28:13Z
- **Tasks:** 3
- **Files modified:** 5

## Accomplishments

- **Rust autosave command** that writes to autosave.vep in app data directory using atomic writes
- **React autosave hook** with change detection via JSON hash comparison
- **Smart autosave logic** that skips empty projects and respects manual save cooldown
- **Integration** with transcription and analysis completion events

## Task Commits

Each task was committed atomically:

1. **Task 1: Add autosave Rust command** - `e9e5f23` (feat)
2. **Task 2: Create autosave hook with change detection** - `9827f09` (feat)
3. **Task 3: Integrate autosave in App.tsx** - `bf956e1` (feat)

**Plan metadata:** (none - all commits are task commits)

## Files Created/Modified

- `src/hooks/useProjectAutosave.ts` - Autosave hook with change detection, 60s interval, manual save cooldown
- `src-tauri/src/commands/mod.rs` - Added autosave_project command
- `src-tauri/src/lib.rs` - Registered autosave_project command
- `src/App.tsx` - Integrated autosave hook, added buildProjectData, trigger after transcription/analysis
- `src/hooks/useAnalysis.ts` - Added onAnalysisComplete callback option

## Decisions Made

- **60-second interval**: Balances protecting user work with minimizing disk writes
- **Hash-based change detection**: Uses JSON.stringify() for cheap change detection without deep comparison
- **Manual save cooldown**: 10-second window prevents autosave from immediately overwriting a manual save
- **Content gating**: Only autosaves when project has clips OR transcribed video (not empty projects)
- **useRef pattern**: Solves dependency cycle where useAnalysis needs triggerAutosave but useAnalysis must be called first

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- **Dependency cycle**: useAnalysis needed to call triggerAutosave, but triggerAutosave wasn't available until after useProjectAutosave was called (which depends on useAnalysis via buildProjectData). Fixed with useRef pattern to store triggerAutosave reference for later use.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Autosave system complete and integrated
- Crash recovery (04-04) provides autosave restoration flow
- Ready for Phase 5: Export (final phase)

---
*Phase: 04-project-persistence*
*Completed: 2026-01-28*
