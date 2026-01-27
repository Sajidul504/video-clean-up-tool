---
status: diagnosed
phase: 02-timeline-sync
source: 02-03-SUMMARY.md, 02-04-SUMMARY.md, 02-05-SUMMARY.md, 02-06-SUMMARY.md, 02-07-SUMMARY.md
started: 2026-01-27T19:50:00Z
updated: 2026-01-27T20:05:00Z
---

## Current Test

[testing complete]

## Tests

### 1. Video Playback from Play Button
expected: Click the play button in the video player controls. The video should start playing within 1 second. Pause and resume multiple times - each time the video should respond to the play button. Video should play as soon as current frame data is available (not wait for full buffer).
result: issue
reported: "pressing the play button doesn't play the video"
severity: blocker

### 2. Click Word to Seek (with deleted segments)
expected: Delete some words from the middle of the transcript, then click a word AFTER the deleted section. The scrubber should position correctly accounting for the removed segments. The video should seek to the correct position.
result: issue
reported: "when I click a word after a deleted word, the segment position shown in the timeline is incorrect as it is positioned before the deleted word"
severity: major

### 3. Tiny Timeline Segments Hover Expansion
expected: Delete individual words from the transcript to create small deleted segments (gray). On the timeline, these segments should be visible (at least 4 pixels wide). Hover over them - they should expand IMMEDIATELY (no animation delay) to about 48px and appear brighter/more saturated.
result: pass

### 4. Word Highlighting During Playback
expected: Play the video. The current word being spoken should be highlighted with a primary color background in the transcript panel. The highlight should sync smoothly with the audio.
result: skipped
reason: "video doesn't play - blocked by Test 1 issue"

### 5. Timeline Cut Visualization
expected: Delete some words from the transcript. On the timeline, the deleted segments should appear in a different color (gray/red) compared to active segments (primary color). The visual distinction should be obvious.
result: issue
reported: "the active segment is not shown in the timeline at all"
severity: blocker

### 6. Preview Mode Playback
expected: With some words deleted, play the video. The video should skip over deleted segments - you should see video jump from the end of one active segment to the start of the next, with deleted portions not playing.
result: skipped
reason: "video doesn't play - blocked by Test 1 issue"

## Summary

total: 6
passed: 1
issues: 3
pending: 0
skipped: 2

## Gaps

- truth: "Video plays when clicking the play button in the video player controls"
  status: failed
  reason: "User reported: pressing the play button doesn't play the video"
  severity: blocker
  test: 1
  root_cause: "Race condition: sync useEffect runs when isPlaying changes to true, but video may not be ready yet. The canplay event listener is added in a separate useEffect that also re-runs on isPlaying change. If canplay event already fired before the listener was attached, the retry never happens. Additionally, on initial load readyState is 0 until loadedmetadata event fires, but the component tries to play without verifying metadata has loaded."
  artifacts:
    - path: "src/components/VideoPlayer.tsx"
      issue: "Race condition in play attempt: sync useEffect (lines 136-166) runs when isPlaying changes to true, but video may not be ready yet. When it's not ready, it logs and skips. The canplay event listener (lines 218-225) is added in a separate useEffect (lines 203-242) that also re-runs on isPlaying change. If canplay event already fired before the listener was attached, the retry never happens."
      lines: "136-166, 203-242"
    - path: "src/components/VideoPlayer.tsx"
      issue: "Event listener dependency issue: The canplay event listener has isPlaying in its dependency array, causing it to be removed and re-added whenever isPlaying changes. This means the listener might not be active when the canplay event fires."
      lines: "218-225, 242"
    - path: "src/components/VideoPlayer.tsx"
      issue: "No explicit video load check: The component tries to play without verifying the video metadata has loaded (readyState >= 1). On initial load, readyState is 0 until loadedmetadata event fires."
      lines: "146-162"
  missing:
    - "Add a useRef to track play intent separately from isPlaying state - set playIntentRef.current = true when user clicks play, clear when paused"
    - "Add loadedmetadata event listener that attempts play if playIntentRef.current is true"
    - "Move canplay event listener outside the useEffect that depends on isPlaying, or use a ref to avoid re-attaching the listener"
    - "Add immediate play retry in loadedmetadata event handler if play was attempted before metadata loaded"
  debug_session: "agent a1758c4"

- truth: "Clicking a word after deleted segments positions scrubber correctly accounting for removed segments"
  status: failed
  reason: "User reported: when I click a word after a deleted word, the segment position shown in the timeline is incorrect as it is positioned before the deleted word"
  severity: major
  test: 2
  root_cause: "The convertToEffectiveTime function in App.tsx has incorrect logic when the clicked word's timestamp falls within a deleted segment. Line 457 returns 'seg.start - removedOffset' where seg.start is in original timeline coordinates, but it should first convert seg.start to effective time by subtracting the duration of all removed segments that come before it. The current logic assumes seg.start doesn't need conversion, which is only true for the first removed segment but fails for subsequent segments."
  artifacts:
    - path: "src/App.tsx"
      issue: "convertToEffectiveTime function incorrectly handles timestamps within removed segments by returning seg.start - removedOffset without properly converting seg.start to effective timeline first"
      lines: "449-461"
    - path: "src/components/WordSpan.tsx"
      issue: "When a word is clicked, it passes word.startTime (original timeline) to onSeek, which is correct, but the conversion logic downstream is broken"
      lines: "48-49"
  missing:
    - "Fix convertToEffectiveTime to properly handle the case when originalTime falls within a removed segment - the seg.start value itself must be converted to effective time by subtracting durations of all removed segments that come before seg.start"
    - "Add unit tests for convertToEffectiveTime covering edge cases: time before all removed segments, time within a removed segment (first and subsequent), time after all removed segments"
    - "Consider adding debug logging to track timeline conversions during seek operations"
  debug_session: "agent a15b548"

- truth: "Timeline shows both active segments and deleted segments with visual distinction"
  status: failed
  reason: "User reported: the active segment is not shown in the timeline at all"
  severity: blocker
  test: 5
  root_cause: "The timeline only renders segments where isActive=false (deleted segments). Active segments (isActive=true) are never created by the analysis service. The ML detection creates all segments with isActive: false by design, expecting users to toggle them ON. But the user expects to see BOTH active content (non-deleted areas) AND deleted segments visualized on the timeline. The current implementation only shows detected filler/silence segments, not the inverse 'active' segments between them."
  artifacts:
    - path: "src/models/Segment.ts"
      issue: "Factory functions createFillerWordSegment() and createSilenceSegment() hardcode isActive: false (line 36, 64)"
      lines: "36, 64"
    - path: "src/App.tsx"
      issue: "effectiveSegments only contains ML-detected segments (all isActive:false) + transcript cuts. No segments are created for the 'active' content between deleted segments."
      lines: "285-316"
    - path: "src/components/Timeline.tsx"
      issue: "Timeline correctly renders segments based on isActive flag (line 348-350), but receives no active segments to render"
      lines: "333-376"
  missing:
    - "Inverse segment generation: After ML detection creates deleted segments (isActive:false), the system should compute the gaps between them and create complementary 'active' segments (isActive:true) representing the content to keep"
    - "The effectiveSegments computation in App.tsx (lines 285-316) needs to add a post-processing step that identifies time ranges NOT covered by any deleted segment and creates active segments for those ranges"
    - "Segment type for active content: Should be type: 'content' or similar to distinguish from ML-detected filler/silence"
    - "Visual distinction confirmed: Timeline already has correct CSS (bg-primary/40 for active, bg-destructive/30 for inactive) - the issue is purely data, not rendering"
  debug_session: "agent af8f33d"
