---
status: testing
phase: 01-transcript-editor
source: 01-01-SUMMARY.md, 01-02-SUMMARY.md, 01-03-SUMMARY.md
started: 2026-01-27T16:30:00Z
updated: 2026-01-27T16:30:00Z
---

## Current Test

number: 1
name: Delete Word via Double-Click
expected: |
  Double-click any word in the transcript should mark it as deleted with strikethrough styling and gray color. Double-clicking the same word again should restore it (remove strikethrough).
awaiting: user response

## Tests

### 1. Delete Word via Double-Click
expected: Double-click any word in the transcript should mark it as deleted with strikethrough styling and gray color. Double-clicking the same word again should restore it (remove strikethrough).
result: pending

### 2. Select Word via Click
expected: Clicking any word should highlight it with a subtle background color (bg-primary/20) to indicate selection. Clicking again should deselect it.
result: pending

### 3. Switch Edit Modes
expected: Clicking the "Word" or "Paragraph" button in the header should toggle between editing modes. Paragraph mode shows paragraph headers with word counts; word mode shows clip-grouped words.
result: pending

### 4. Delete Paragraph
expected: In paragraph mode, clicking the delete button on a paragraph header should mark all words in that paragraph as deleted (strikethrough styling).
result: pending

### 5. Multi-Select via Drag
expected: Dragging across multiple words should select them all with highlighted background. Pressing Delete key should delete all selected words at once.
result: pending

### 6. Restore Deleted Word
expected: Double-clicking a deleted word should restore it (remove strikethrough and gray styling).
result: pending

## Summary

total: 6
passed: 0
issues: 0
pending: 6
skipped: 0

## Gaps

[none yet]
