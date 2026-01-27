---
phase: 02-timeline-sync
plan: 08
subsystem: video-player
tags: [race-condition, video-playback, react-refs, event-handlers]

# Dependency graph
requires:
  - phase: 01-transcript-editor
    provides: transcript editing foundation
provides:
  - Race-condition-free video playback with play intent tracking
  - Event-driven play retry system (loadedmetadata, canplay events)
  - playIntentRef pattern for tracking user intent independently from prop state
affects: [02-09, future-audio-features]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "playIntentRef pattern: track user intent independently from component state"
    - "Event-driven retry: loadedmetadata/canplay handlers attempt play when ready"
    - "Stable event listeners: removed state dependencies from event useEffect"

key-files:
  created: []
  modified:
    - src/components/VideoPlayer.tsx

key-decisions:
  - "Use useRef for playIntent to persist across re-renders without triggering useEffect"
  - "Remove isPlaying from video events useEffect dependency to prevent listener detach/reattach"
  - "Sync playIntentRef in both togglePlayPause (user action) and sync useEffect (prop changes)"

patterns-established:
  - "playIntentRef pattern: ref tracks user intent, event handlers check ref to retry operations"
  - "Cooperative retry: sync useEffect logs deferrals, event handlers follow through"

# Metrics
duration: 3min
completed: 2026-01-27
---

# Phase 02: Timeline Sync & Preview - Plan 08 Summary

**Race-condition-free video playback using playIntentRef pattern to track user intent independently from isPlaying prop state**

## Performance

- **Duration:** 3 min
- **Started:** 2026-01-27T18:47:05Z
- **Completed:** 2026-01-27T18:50:00Z
- **Tasks:** 4
- **Files modified:** 1

## Accomplishments

- Fixed race condition where play button didn't start playback on initial load
- Implemented playIntentRef to track user intent independently from isPlaying prop
- Event handlers (loadedmetadata, canplay) now retry play when video becomes ready
- Removed isPlaying from video events useEffect dependency, preventing listener detach/reattach

## Task Commits

Each task was committed atomically:

1. **Task 1: Add playIntentRef to track user's play intent** - `1bae9a1` (feat)
2. **Task 2: Add loadedmetadata event handler with play retry** - `ce2ae73` (feat)
3. **Task 3: Move canplay event listener outside isPlaying-dependent useEffect** - `7ff7074` (feat)
4. **Task 4: Add play retry in sync useEffect when video becomes ready** - `a94c5cc` (feat)

## Files Created/Modified

- `src/components/VideoPlayer.tsx` - Race-condition-free video playback with play intent tracking

## Root Cause Analysis

The original implementation had a race condition:

1. **sync useEffect** (lines 136-166) ran when `isPlaying` changed to `true`, but video might not be ready
2. **canplay event listener** was added in a separate useEffect that also re-ran on `isPlaying` change
3. If `canplay` event fired before the listener was re-attached, the retry never happened
4. On initial load, `readyState` was 0 until `loadedmetadata` event fired, but component tried to play without verifying

## Solution Implemented

**playIntentRef pattern** - Track user's intent to play independently from the `isPlaying` prop:

```typescript
const playIntentRef = useRef(false);

// User clicks play button
const togglePlayPause = useCallback(() => {
  const shouldPlay = !isPlaying;
  playIntentRef.current = shouldPlay;  // Track intent
  onPlayPause(shouldPlay);
}, [isPlaying, onPlayPause]);

// Event handlers check playIntentRef
const handleLoadedMetadata = () => {
  if (playIntentRef.current && video.paused) {
    video.play();  // Retry when ready
  }
};
```

## Key Changes

1. **Added `playIntentRef`** - Persists across re-renders, doesn't trigger useEffect
2. **Separated `handleLoadedMetadata`** - Attempts play when metadata loads
3. **Updated `handleCanPlay`** - Checks `playIntentRef.current` instead of `isPlaying` prop
4. **Removed `isPlaying` from event useEffect** - Prevents listener detach/reattach cycle
5. **Sync `playIntentRef` in sync useEffect** - Keeps intent in sync with prop changes

## Decisions Made

- Use `useRef` for playIntent to persist without triggering re-renders
- Keep playIntentRef set on play failure - enables event handler retry
- Change log message from "Play skipped" to "Play deferred" to indicate retry will happen
- Remove isPlaying from video events dependency array - eliminates race condition

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None - implementation followed plan smoothly.

## Authentication Gates

None - no external services required.

## Next Phase Readiness

Video playback now starts reliably on first click. Event-driven retry system handles cases where video isn't ready immediately. No known issues or blockers.

---
*Phase: 02-timeline-sync*
*Plan: 08*
*Completed: 2026-01-27*
