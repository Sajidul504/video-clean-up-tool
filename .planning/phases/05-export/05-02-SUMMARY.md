---
phase: 05-export
plan: 02
subsystem: ui
tags: [react, tauri, export, dialog, file-picker]

# Dependency graph
requires:
  - phase: 04-project-persistence
    provides: transcript store with deletedWordIds tracking, project file structure
provides:
  - Export settings UI component with resolution/quality selection
  - Export hook with segment generation from transcript state
  - Progress tracking and cancellation support for export operations
affects: [05-03, 05-04]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Native file dialog integration via @tauri-apps/plugin-dialog
    - Segment generation from transcript state (inverse of deleted words)
    - Progress tracking via Tauri events (export-progress, export-complete, export-error, export-cancelled)
    - Resolution-to-tuple conversion for Rust backend compatibility

key-files:
  created:
    - src/components/ExportSettingsDialog.tsx
    - src/hooks/useExport.ts
  modified:
    - src/components/TopBar.tsx
    - src/App.tsx

key-decisions:
  - "Resolution presets map to width/height tuples for Rust backend (1080p=1920x1080, 2K=2560x1440, 4K=3840x2160)"
  - "Quality presets use bitrate values (low=2500, medium=5000, high=8000 kbps)"
  - "File size estimation formula: (bitrate * resolutionMultiplier * duration) / 8 = MB"
  - "Segment gap threshold of 0.5s merges consecutive active words into single export segment"
  - "Temporary progress Badge in TopBar (replaced by ExportProgressModal in 05-03)"

patterns-established:
  - "Dialog pattern: controlled open/onOpenChange with onStartExport callback"
  - "Native file save: save() from @tauri-apps/plugin-dialog with filters"
  - "Export hook: segment generation, progress listeners, error handling, cancellation"
  - "Progress indication: temporary Badge during export, full modal in next plan"

# Metrics
duration: 3min
completed: 2026-01-28
---

# Phase 05-Plan 02: Export Settings UI Summary

**Export settings dialog with resolution/quality presets, native file picker integration, and segment generation from transcript state**

## Performance

- **Duration:** 3 min
- **Started:** 2026-01-28T17:22:00Z
- **Completed:** 2026-01-28T17:25:05Z
- **Tasks:** 3
- **Files modified:** 4

## Accomplishments

- Created ExportSettingsDialog component with visual preset selection (1080p/2K/4K resolution, Low/Medium/High quality)
- Implemented useExport hook with segment generation from active transcript words
- Integrated export dialog into TopBar with progress indicator Badge
- Added native file save dialog via Tauri plugin

## Task Commits

Each task was committed atomically:

1. **Task 1: Create ExportSettingsDialog component** - `d36f511` (feat)
2. **Task 2: Create useExport hook** - `443f7d3` (feat)
3. **Task 3: Add export button to TopBar and integrate dialog** - `beaf847` (fix, includes prior work)

_Note: Task 3 integration was completed in a prior plan (05-01) commit. This plan verified the integration._

## Files Created/Modified

- `src/components/ExportSettingsDialog.tsx` - Export settings dialog with resolution/quality selection and file size estimation
- `src/hooks/useExport.ts` - Export hook with segment generation, progress tracking, and cancellation
- `src/components/TopBar.tsx` - Added export button, progress Badge, and dialog integration
- `src/App.tsx` - Passed export props (videoPath, transcriptWords, deletedWordIds, duration, resolution) to TopBar

## Decisions Made

### Resolution Presets
- **1080p (FHD):** 1920x1080, fast encoding
- **2K (QHD):** 2560x1440, balanced quality
- **4K (UHD):** 3840x2160, best quality

### Quality Presets (bitrate in kbps)
- **Low:** 2500 kbps (smallest file size)
- **Medium:** 5000 kbps (balanced)
- **High:** 8000 kbps (best quality)

### File Size Estimation Formula
```
sizeMb = (bitrate * resolutionMultiplier * duration) / 8 / 1024
```
Where:
- bitrate is in kilobits/second (kbps)
- resolutionMultiplier is 1.0 for 1080p, 1.2 for 2K, 1.5 for 4K
- Division by 8 converts bits to bytes
- Division by 1024 converts KB to MB

### Segment Generation
- Active words (not in deletedWordIds) are sorted by startTime
- Consecutive words within 0.5s gap are merged into single segment
- Each segment has video_path, start_time, end_time, duration

### Progress Events
- `export-progress` - Progress updates with stage, percentage, ETA
- `export-complete` - Export finished successfully
- `export-error` - Export failed with error message
- `export-cancelled` - User cancelled export

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None - all tasks completed without issues.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

### Ready for 05-03 (Export Progress Modal):
- useExport hook provides progress state for modal consumption
- ExportSettingsDialog passes settings to startExport callback
- Progress Badge is temporary - full modal replaces it in 05-03

### Ready for 05-04 (Full Export Integration):
- Segment generation from transcript state complete
- Resolution/quality settings structure defined
- Event listeners for progress tracking established

### Notes for Next Phase:
- The temporary progress Badge in TopBar (line 217-235) will be replaced by ExportProgressModal
- Modal should show detailed progress with stage, percentage, ETA, and cancel button
- Modal should be accessible from TopBar during export operations

---
*Phase: 05-export*
*Plan: 02*
*Completed: 2026-01-28*
