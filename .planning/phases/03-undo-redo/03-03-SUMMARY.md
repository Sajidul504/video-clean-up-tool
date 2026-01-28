---
phase: 03-undo-redo
plan: 03
subsystem: state-management
tags: [zundo, partialize, transient-state, zustand, undo-redo]

# Dependency graph
requires:
  - phase: 03-undo-redo
    provides: Plan 03-01 Tauri store plugin, Plan 03-02 reactive temporal hook
provides:
  - partialize configuration in Zundo temporal middleware
  - PartialTranscriptState type reflecting excluded transient state
affects: [03-undo-redo]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "partialize option to filter temporal state"
    - "Omit utility type for transient state exclusion"
    - "Type-safe partial state matching runtime behavior"

key-files:
  created: []
  modified: ["src/store/transcriptStore.ts", "src/hooks/useTemporalStore.ts"]

key-decisions:
  - "Partialize excludes selectedWordIds and editMode from undo/redo history"
  - "Created PartialTranscriptState type using Omit for type safety"
  - "Only persistent state (deletedWordIds, words, paragraphs) tracked in history"

patterns-established:
  - "Transient UI state should not create undoable actions"
  - "partialize destructuring pattern for clean state filtering"
  - "Type definitions must match partialize runtime behavior"

# Metrics
duration: 1 min
completed: 2026-01-28
---

# Phase 3 Plan 3: Transient State Exclusion from Undo/Redo Summary

**Zundo partialize configured to exclude selection and edit mode from undo history**

## Performance

- **Duration:** 1 min
- **Started:** 2026-01-28T04:23:40Z
- **Completed:** 2026-01-28T04:24:14Z
- **Tasks:** 1
- **Files modified:** 2

## Accomplishments

- Added partialize function to temporal middleware configuration in transcriptStore.ts
- Excluded selectedWordIds (selection state) from undo/redo history
- Excluded editMode (word/paragraph toggle) from undo/redo history
- Created PartialTranscriptState type in useTemporalStore.ts using Omit utility
- TypeScript compilation passes with correct temporal state types

## Task Commits

1. **Task 1: Add partialize to temporal middleware config** - `820a23f` (feat)

**Plan metadata:** (docs commit to follow)

## Files Created/Modified

- `src/store/transcriptStore.ts` - Added partialize option with selectedWordIds and editMode exclusion
- `src/hooks/useTemporalStore.ts` - Added PartialTranscriptState type matching partialize behavior

## Decisions Made

- **partialize destructuring pattern**: Used `{ selectedWordIds, editMode, ...rest }` pattern to exclude properties cleanly. This is the recommended approach from Zundo documentation for transient state filtering.
- **Type safety with Omit**: Created PartialTranscriptState = Omit<TranscriptStore, "selectedWordIds" | "editMode"> to ensure TypeScript types match runtime behavior. Without this, TemporalState<TranscriptStore> would expect excluded properties in pastStates/futureStates.
- **Transient vs persistent state**: selectedWordIds and editMode are transient UI state that users don't expect to undo. Only deletedWordIds, words, and paragraphs (the actual edit data) should be tracked in history.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Missing Critical] Added PartialTranscriptState type to match partialize behavior**

- **Found during:** Task 1 (Adding partialize option)
- **Issue:** After adding partialize to exclude selectedWordIds and editMode, TypeScript showed error: temporal state type TemporalState<TranscriptStore> expected excluded properties in pastStates
- **Fix:** Created PartialTranscriptState = Omit<TranscriptStore, "selectedWordIds" | "editMode"> type and updated useTemporalStore return type to TemporalState<PartialTranscriptState>
- **Files modified:** src/hooks/useTemporalStore.ts
- **Verification:** TypeScript compilation passes, type error resolved
- **Committed in:** 820a23f (part of task commit)

---

**Total deviations:** 1 auto-fixed (1 missing critical)
**Impact on plan:** Type fix was necessary for correctness - temporal state types must match what partialize actually returns at runtime.

## Issues Encountered

None - plan executed successfully with one necessary type fix.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- partialize configuration complete, transient state excluded from undo/redo history
- Users can now toggle selection and edit mode without creating undoable actions
- Ready for plan 03-04 (keyboard shortcuts integration) or 03-05 (persistence integration)
- The behavior change is transparent to users - they will just notice that selection changes don't appear in undo history

---
*Phase: 03-undo-redo*
*Completed: 2026-01-28*
