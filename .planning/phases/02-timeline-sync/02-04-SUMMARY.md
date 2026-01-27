---
phase: 02-timeline-sync
plan: 04
subsystem: timeline-sync
tags: [typescript, react, transcript, timeline-conversion, seek, effective-time]

# Dependency graph
requires:
  - phase: 01-transcript-editor
    provides: transcript store with word timestamps, deleted word tracking, and word-level editing
  - phase: 02-video-playback
    provides: effective duration calculation and removed segments handling
provides:
  - Original-to-effective timeline conversion for transcript seeks
  - Accurate scrubber positioning when clicking transcript words with deleted segments
affects: [02-preview-mode, multi-clip-seek]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Separation of original timeline (transcript words) from effective timeline (playback with deletions)
    - Explicit handler distinction (handleSeek vs handleTranscriptSeek) for timeline type clarity

key-files:
  created: []
  modified:
    - src/App.tsx

key-decisions:
  - "Created separate handleTranscriptSeek handler instead of adding detection logic to handleSeek - clearer intent, avoids ambiguous timestamp detection"
  - "convertToEffectiveTime subtracts removed segment durations from original timestamps"
  - "When seeking within a deleted segment, seek to segment start (in effective time)"

patterns-established:
  - "Transcript word timestamps are in original video timeline and must be converted before use"
  - "Scrubber and VideoPlayer always operate in effective timeline"

# Metrics
duration: 1min 20sec
completed: 2026-01-27
---

# Phase 02 Plan 04: Scrubber Position Fix Summary

**Original-to-effective timeline conversion for transcript seeks with removed segment accounting**

## Performance

- **Duration:** 1 min 20 sec
- **Started:** 2026-01-27T18:00:22Z
- **Completed:** 2026-01-27T18:01:42Z
- **Tasks:** 1
- **Files modified:** 1

## Accomplishments

- Fixed scrubber position misalignment when clicking transcript words after segments are deleted
- Added `convertToEffectiveTime` helper to convert original video timeline to effective timeline
- Created `handleTranscriptSeek` for explicit handling of transcript-originated seeks

## Task Commits

Each task was committed atomically:

1. **Task 1: Add original-to-effective timeline conversion in App.handleSeek** - `a0ff505` (feat)

**Plan metadata:** (pending)

## Files Created/Modified

- `src/App.tsx` - Added convertToEffectiveTime helper and handleTranscriptSeek handler

## Decisions Made

1. **Created separate handler for transcript seeks** - Instead of adding detection logic (e.g., checking if time > effectiveDuration), created `handleTranscriptSeek` that explicitly handles original timeline timestamps. This is clearer and avoids edge cases where original timestamps could fall within effective duration range.

2. **Conversion subtracts removed segment durations** - The `convertToEffectiveTime` function iterates through removed segments and subtracts their durations from the original timestamp to get the effective timeline position.

3. **Seek within deleted segment goes to segment start** - If a user clicks a deleted word, the seek goes to the start of that deleted segment (in effective time), preventing seeking into removed content.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Scrubber positioning now works correctly with transcript clicks
- Ready for preview mode implementation (02-05) which will skip deleted segments during playback
- Multi-clip seek may need similar conversion logic when transcript words span multiple clips

---
*Phase: 02-timeline-sync*
*Plan: 04*
*Completed: 2026-01-27*
