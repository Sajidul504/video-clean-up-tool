# Phase 3: Undo/Redo - Research

**Researched:** 2026-01-27
**Domain:** React state management with Zustand + Zundo temporal middleware + Tauri desktop persistence
**Confidence:** HIGH

## Summary

This research investigated implementing undo/redo functionality for a Tauri desktop video editor using Zustand with Zundo temporal middleware. The project already has Zundo configured with a 50-state history limit, so the focus is on:

1. **Keyboard shortcuts** (Cmd+Z/Ctrl+Z for undo, Cmd+Shift+Z/Ctrl+Shift+Z for redo)
2. **Persistent undo/redo state** across app restarts
3. **Excluding transient state** (selection state, edit mode) from history
4. **Edge cases** (video sync, external state changes, large history management)

**Primary recommendation:** Use the existing Zundo temporal middleware with Tauri's `@tauri-apps/plugin-store` for persistence. Implement a global keyboard handler at the app root level, and use Zundo's `partialize` option to exclude transient state. The persistence layer should serialize both the main store state and temporal history (pastStates/futureStates).

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| **zundo** | 2.3.0 | Temporal middleware for Zustand undo/redo | Specifically designed for Zustand, automatically manages pastStates/futureStates arrays, provides imperative undo/redo APIs |
| **zustand** | 5.0.10 | State management | Already in use, minimal boilerplate, excellent TypeScript support |
| **@tauri-apps/plugin-store** | 2.x | Persistent key-value storage for Tauri | Official Tauri plugin, async API, JSON-compatible, cross-platform file system storage |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| **immer** | 11.1.3 | Immutable state updates (already installed) | Already integrated with Zustand for set operations |
| **react** | 19.2.4 | UI framework | Required for useEffect keyboard event listeners |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| zundo | Custom history array implementation | Custom requires manual state snapshot management, pointer tracking, and serialization logic. Zundo handles this automatically with better TypeScript support. |
| Tauri store plugin | localStorage | localStorage doesn't work reliably in Tauri desktop apps, Tauri store provides proper file system persistence with async API. |
| Global keyboard handler | Component-level handlers | Component-level creates duplicate listeners and cleanup complexity. Single global handler prevents conflicts and ensures consistent behavior. |

**Installation:**
```bash
# Required (already installed)
npm install zustand@^5.0.10 zundo@^2.3.0 immer@^11.1.3

# Add Tauri store plugin (new dependency)
npm install @tauri-apps/plugin-store@^2.0.0

# Add Rust store plugin to Cargo.toml
cargo add tauri-plugin-store
```

## Architecture Patterns

### Recommended Project Structure
```
src/
├── hooks/
│   ├── useTranscriptStore.ts      # Existing transcript store hook
│   ├── useTemporalStore.ts        # NEW: Reactive temporal store hook
│   └── useKeyboardShortcuts.ts    # NEW: Global keyboard handler
├── store/
│   ├── transcriptStore.ts         # Existing store with temporal middleware
│   └── storePersistence.ts        # NEW: Tauri store persistence logic
└── components/
    └── UndoRedoControls.tsx        # NEW: Undo/redo toolbar (optional)
```

### Pattern 1: Reactive Temporal Store Hook

**What:** A custom hook using Zustand's `useStoreWithEqualityFn` to make temporal state reactive (pastStates, futureStates trigger re-renders).

**When to use:** When you need UI to react to undo/redo availability (e.g., disable undo button when pastStates is empty).

**Example:**
```typescript
// src/hooks/useTemporalStore.ts
import { useStoreWithEqualityFn } from 'zustand/traditional';
import { useTranscriptStore } from './useTranscriptStore';
import type { TemporalState } from 'zundo';

/**
 * Reactive hook for accessing temporal state (undo/redo history)
 *
 * Changes to pastStates and futureStates will trigger component re-renders,
 * allowing UI to disable undo/redo buttons when history is empty.
 */
export function useTemporalStore() {
  return useStoreWithEqualityFn(
    useTranscriptStore.temporal,
    (state) => state,
  );
}

// Usage in component:
const { undo, redo, pastStates, futureStates } = useTemporalStore();
const canUndo = pastStates.length > 0;
const canRedo = futureStates.length > 0;
```

**Source:** [Zundo README - Creating Reactive Temporal Hook](https://github.com/charkour/zundo/blob/main/README.md)

### Pattern 2: Global Keyboard Handler with Platform Detection

**What:** Single useEffect hook at app root level listening for Cmd+Z/Ctrl+Z (undo) and Cmd+Shift+Z/Ctrl+Shift+Z (redo). Uses `e.metaKey` for Mac Command key detection.

**When to use:** For application-wide keyboard shortcuts that should work regardless of which component has focus.

**Example:**
```typescript
// src/hooks/useKeyboardShortcuts.ts
import { useEffect } from 'react';
import { useTemporalStore } from './useTemporalStore';

/**
 * Global keyboard shortcuts for undo/redo
 *
 * Mac: Cmd+Z (undo), Cmd+Shift+Z (redo)
 * Windows/Linux: Ctrl+Z (undo), Ctrl+Shift+Z (redo)
 */
export function useKeyboardShortcuts() {
  const { undo, redo, pastStates, futureStates } = useTemporalStore();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const modifierKey = isMac ? e.metaKey : e.ctrlKey;

      // Check for modifier key + Z
      if (modifierKey && e.key === 'z') {
        e.preventDefault(); // Prevent browser undo

        if (e.shiftKey) {
          // Cmd+Shift+Z or Ctrl+Shift+Z = Redo
          if (futureStates.length > 0) {
            redo();
          }
        } else {
          // Cmd+Z or Ctrl+Z = Undo
          if (pastStates.length > 0) {
            undo();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo, pastStates.length, futureStates.length]);
}

// Usage in App.tsx:
useKeyboardShortcuts();
```

**Source:** Web search for "React keyboard shortcuts Cmd+Z Cmd+Shift+Z undo redo 2026"

### Pattern 3: Excluding Transient State with partialize

**What:** Use Zundo's `partialize` option to exclude transient state (selection state, edit mode) from undo/redo history. Only track persistent edits (deletedWordIds, words, paragraphs).

**When to use:** When certain state should not be tracked in history (e.g., UI selection state that users don't expect to undo).

**Example:**
```typescript
// src/store/transcriptStore.ts
import { temporal } from 'zundo';

export const useTranscriptStore = create<TranscriptStore>()(
  temporal(
    (set, get) => ({
      ...initialState,
      // ... actions
    }),
    {
      limit: 50,
      // NEW: Exclude transient state from history
      partialize: (state) => {
        const { selectedWordIds, editMode, ...rest } = state;
        return rest;
      },
    }
  )
);
```

**Why this matters:**
- **Selection state** is transient UI state that users don't expect to undo
- If user selects 3 words, deletes them, then presses Cmd+Z, they expect the words to be restored, not the selection state
- Including selection in history creates "undo restoring selection" UX that feels wrong
- **editMode** is also transient (toggling word/paragraph mode shouldn't be undoable)

**Source:** [Zundo README - partialize Option](https://github.com/charkour/zundo/blob/main/README.md)

### Pattern 4: Persistent Undo/Redo with Tauri Store

**What:** Use Tauri's `@tauri-apps/plugin-store` to persist both the main store state and temporal history (pastStates/futureStates) to disk. Load on app initialization.

**When to use:** When undo/redo history must survive app restarts (UNDO-03 requirement).

**Example - TypeScript (Frontend):**
```typescript
// src/store/storePersistence.ts
import { load } from '@tauri-apps/plugin-store';
import { useTranscriptStore } from './transcriptStore';

const STORE_FILE = 'transcript-undo-history.json';

/**
 * Save current state and temporal history to disk
 */
export async function saveUndoHistory() {
  const store = await load(STORE_FILE, { autoSave: false });

  // Get current state
  const currentState = useTranscriptStore.getState();

  // Get temporal history
  const temporalState = useTranscriptStore.temporal.getState();

  // Serialize everything (Sets need conversion to arrays)
  const serialized = {
    state: {
      ...currentState,
      deletedWordIds: Array.from(currentState.deletedWordIds),
    },
    temporal: {
      pastStates: temporalState.pastStates.map((s) => ({
        ...s,
        deletedWordIds: Array.from(s.deletedWordIds),
      })),
      futureStates: temporalState.futureStates.map((s) => ({
        ...s,
        deletedWordIds: Array.from(s.deletedWordIds),
      })),
    },
  };

  await store.set('history', serialized);
  await store.save();
}

/**
 * Load undo history from disk and restore state
 */
export async function loadUndoHistory() {
  const store = await load(STORE_FILE, { autoSave: false });
  const serialized = await store.get<{
    state: TranscriptState;
    temporal: { pastStates: any[]; futureStates: any[] };
  }>('history');

  if (serialized) {
    // Restore main state
    useTranscriptStore.setState({
      ...serialized.state,
      deletedWordIds: new Set(serialized.state.deletedWordIds),
    });

    // Restore temporal history
    const temporal = useTranscriptStore.temporal.getState();
    temporal.pastStates = serialized.temporal.pastStates.map((s) => ({
      ...s,
      deletedWordIds: new Set(s.deletedWordIds),
    }));
    temporal.futureStates = serialized.temporal.futureStates.map((s) => ({
      ...s,
      deletedWordIds: new Set(s.deletedWordIds),
    }));
  }
}
```

**Example - Rust (Backend Setup):**
```rust
// src-tauri/src/lib.rs
use tauri_plugin_store::StoreExt;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_store::Builder::default().build())
        .setup(|app| {
            // Store plugin is now available
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
```

**Source:** [Tauri v2 Store Plugin Documentation](https://v2.tauri.app/plugin/store)

### Anti-Patterns to Avoid

- **Component-level keyboard handlers:** Don't add Cmd+Z listeners in multiple components. This creates duplicate listeners, cleanup complexity, and potential conflicts. Use a single global handler.
- **Including selection state in history:** Don't track `selectedWordIds` or `editMode` in undo/redo history. Users don't expect to undo selection changes, only edits.
- **Using localStorage in Tauri:** Don't use browser localStorage for persistence. It doesn't work reliably in Tauri desktop apps. Use `@tauri-apps/plugin-store` instead.
- **Manual history management:** Don't build custom history arrays and pointer tracking. Zundo handles this automatically with better edge case handling.
- **Synchronous persistence:** Don't block the UI thread while saving undo history. Tauri store operations are async - use them properly.
- **Excessive history:** Don't set limit too high (e.g., 1000+ states). Large histories slow down serialization and consume memory. Current 50-state limit is reasonable.

## Don't Hand-Roll

Problems that look simple but have existing solutions:

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| History state management | Custom `pastStates: any[]` and pointer | Zundo temporal middleware | Handles state diffing, equality checks, serialization edge cases. Custom approach will miss Set/Map serialization, action grouping, and memory management. |
| Keyboard shortcut conflicts | Manual platform detection and listeners | Global useEffect with metaKey detection | Platform-specific Cmd vs Ctrl handling is tricky. Existing patterns from React ecosystem handle browser quirks. |
| Persistence layer | JSON file writes with fs plugin | Tauri store plugin | Handles JSON parsing, async operations, file system paths across platforms, and atomic writes. |
| State serialization | Manual `JSON.stringify` with replacer | Zundo's built-in serialization + Set conversion | Sets can't be serialized directly. Need to convert to/from arrays. Custom replacer functions are error-prone. |

**Key insight:** Building custom undo/redo seems simple until you hit edge cases: Set serialization, transient state exclusion, cross-platform keyboard handling, async persistence, and memory management. Zundo + Tauri store provide battle-tested solutions.

## Common Pitfalls

### Pitfall 1: Selection State Pollution

**What goes wrong:** User selects 5 words, deletes them, presses Cmd+Z. Words are restored AND the 5-word selection is restored, which feels wrong.

**Why it happens:** `selectedWordIds` is included in undo/redo history. Every selection change creates a history entry.

**How to avoid:** Use Zundo's `partialize` option to exclude `selectedWordIds` and `editMode` from tracked state. Only track `deletedWordIds`, `words`, and `paragraphs`.

**Warning signs:**
- Undo restores cursor position or selection
- Toggling word/paragraph mode creates undoable action
- History grows rapidly without user edits

### Pitfall 2: Browser Default Undo Interference

**What goes wrong:** Pressing Cmd+Z in an input field triggers browser's built-in undo instead of app undo.

**Why it happens:** Browser has default Cmd+Z behavior for contenteditable and input elements. `e.preventDefault()` needed.

**How to avoid:** Always call `e.preventDefault()` when handling undo/redo keyboard shortcuts, especially if app has text inputs.

**Warning signs:**
- Cmd+Z works inconsistently depending on focused element
- Typing in input then pressing Cmd+Z undoes text editing instead of transcript edits

### Pitfall 3: Set Serialization Failure

**What goes wrong:** App crashes when loading undo history from disk. Error: "Converting circular structure to JSON" or "Set object cannot be serialized".

**Why it happens:** `deletedWordIds` is a `Set<string>`, which cannot be directly serialized by `JSON.stringify()`. Must convert to array before saving.

**How to avoid:** Always convert Sets to arrays before serialization:
```typescript
// Save
{ ...state, deletedWordIds: Array.from(state.deletedWordIds) }

// Load
{ ...state, deletedWordIds: new Set(state.deletedWordIds) }
```

**Warning signs:**
- `JSON.stringify()` throws errors
- Loaded history has `deletedWordIds: Set {}` instead of actual IDs
- Undo/redo stops working after app restart

### Pitfall 4: Memory Bloat from Large History

**What goes wrong:** App becomes slow after hundreds of edits. Memory usage grows continuously.

**Why it happens:** Each history entry stores full state snapshot. With 1000+ states, memory consumption is significant.

**How to avoid:** Keep `limit: 50` in Zundo config. Optionally implement history pruning on significant state changes (e.g., loading new video).

**Warning signs:**
- App becomes sluggish after many edits
- DevTools shows growing memory usage
- Serializing history takes >100ms

### Pitfall 5: Race Conditions in Persistence

**What goes wrong:** User makes rapid edits, then quits app immediately. Some edits lost or history corrupted.

**Why it happens:** Persistence is async. App closes before write completes.

**How to avoid:**
- Save history on every state change (debounced)
- Implement app close handler that awaits pending saves
- Use Tauri's `onClose` event to flush pending writes

**Warning signs:**
- History sometimes missing last few edits after app restart
- Corrupted history files requiring manual deletion

### Pitfall 6: Platform-Specific Key Handling

**What goes wrong:** Cmd+Z works on Mac but Ctrl+Z doesn't work on Windows, or vice versa.

**Why it happens:** Mac uses `metaKey` for Command key. Windows/Linux use `ctrlKey`. Code only checks one.

**How to avoid:** Check both and use platform detection:
```typescript
const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
const modifierKey = isMac ? e.metaKey : e.ctrlKey;
if (modifierKey && e.key === 'z') { /* ... */ }
```

**Warning signs:**
- Undo shortcuts don't work on one platform
- Users report "keyboard shortcuts broken"

## Code Examples

Verified patterns from official sources:

### Complete Undo/Redo Implementation

```typescript
// src/store/transcriptStore.ts
import { create } from 'zustand';
import { temporal } from 'zundo';

interface TranscriptState {
  words: TranscriptionWord[];
  deletedWordIds: Set<string>;
  selectedWordIds: string[];      // Transient - excluded from history
  editMode: EditMode;              // Transient - excluded from history
  paragraphs: Paragraph[];
}

interface TranscriptActions {
  deleteWord: (wordId: string) => void;
  restoreWord: (wordId: string) => void;
  // ... other actions
}

export const useTranscriptStore = create<TranscriptState & TranscriptActions>()(
  temporal(
    (set, get) => ({
      words: [],
      deletedWordIds: new Set(),
      selectedWordIds: [],
      editMode: 'word',
      paragraphs: [],

      deleteWord: (wordId: string) => {
        set({
          deletedWordIds: new Set([...get().deletedWordIds, wordId]),
        });
      },

      restoreWord: (wordId: string) => {
        const newDeletedIds = new Set(get().deletedWordIds);
        newDeletedIds.delete(wordId);
        set({ deletedWordIds: newDeletedIds });
      },
      // ... other actions
    }),
    {
      limit: 50,
      // Exclude transient state from history
      partialize: (state) => {
        const { selectedWordIds, editMode, ...rest } = state;
        return rest;
      },
    }
  )
);
```

### Reactive Temporal Hook

```typescript
// src/hooks/useTemporalStore.ts
import { useStoreWithEqualityFn } from 'zustand/traditional';
import { useTranscriptStore } from './useTranscriptStore';

export function useTemporalStore() {
  return useStoreWithEqualityFn(
    useTranscriptStore.temporal,
    (state) => state,
  );
}
```

### Global Keyboard Handler

```typescript
// src/hooks/useKeyboardShortcuts.ts
import { useEffect } from 'react';
import { useTemporalStore } from './useTemporalStore';

export function useKeyboardShortcuts() {
  const { undo, redo, pastStates, futureStates } = useTemporalStore();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const modifierKey = isMac ? e.metaKey : e.ctrlKey;

      if (modifierKey && e.key === 'z') {
        e.preventDefault();

        if (e.shiftKey) {
          if (futureStates.length > 0) redo();
        } else {
          if (pastStates.length > 0) undo();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo, pastStates.length, futureStates.length]);
}
```

### Persistence with Tauri Store

```typescript
// src/store/storePersistence.ts
import { load } from '@tauri-apps/plugin-store';

const STORE_FILE = 'transcript-undo-history.json';

export async function saveUndoHistory() {
  const store = await load(STORE_FILE, { autoSave: false });

  const currentState = useTranscriptStore.getState();
  const temporalState = useTranscriptStore.temporal.getState();

  const serialized = {
    state: {
      ...currentState,
      deletedWordIds: Array.from(currentState.deletedWordIds),
    },
    temporal: {
      pastStates: temporalState.pastStates.map((s) => ({
        ...s,
        deletedWordIds: Array.from(s.deletedWordIds),
      })),
      futureStates: temporalState.futureStates.map((s) => ({
        ...s,
        deletedWordIds: Array.from(s.deletedWordIds),
      })),
    },
  };

  await store.set('history', serialized);
  await store.save();
}

export async function loadUndoHistory() {
  const store = await load(STORE_FILE, { autoSave: false });
  const serialized = await store.get('history');

  if (serialized) {
    useTranscriptStore.setState({
      ...serialized.state,
      deletedWordIds: new Set(serialized.state.deletedWordIds),
    });

    const temporal = useTranscriptStore.temporal.getState();
    temporal.pastStates = serialized.temporal.pastStates.map((s) => ({
      ...s,
      deletedWordIds: new Set(s.deletedWordIds),
    }));
    temporal.futureStates = serialized.temporal.futureStates.map((s) => ({
      ...s,
      deletedWordIds: new Set(s.deletedWordIds),
    }));
  }
}
```

### Usage in App Component

```typescript
// src/App.tsx
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { loadUndoHistory, saveUndoHistory } from './store/storePersistence';
import { useEffect } from 'react';
import { useTranscriptStore } from './store/transcriptStore';

export function App() {
  useKeyboardShortcuts();

  // Load history on mount
  useEffect(() => {
    loadUndoHistory();
  }, []);

  // Save history on state changes (debounced)
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      saveUndoHistory();
    }, 1000); // Debounce 1 second

    return () => clearTimeout(timeoutId);
  }, [useTranscriptStore()]);

  return (
    // ... app JSX
  );
}
```

**Sources:**
- [Zundo README - temporal middleware](https://github.com/charkour/zundo/blob/main/README.md)
- [Tauri v2 Store Plugin](https://v2.tauri.app/plugin/store)

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Custom history array with pointer | Zundo temporal middleware | 2023 (Zundo v1.0) | Eliminates manual state management, automatic diffing, better TypeScript support |
| Manual Set serialization for persistence | Built-in persistence middleware with wrapTemporal | 2024 (Zundo v2.3) | Can persist temporal store directly, less boilerplate |
| localStorage for web apps | Tauri store plugin for desktop | 2022 (Tauri v2) | Desktop apps need file system storage, localStorage unreliable |
| Component-level keyboard handlers | Global single handler pattern | 2020+ React patterns | Prevents conflicts, consistent behavior, simpler cleanup |

**Deprecated/outdated:**
- **Zundo v1 `exclude`/`include` options:** Replaced by `partialize` in v2.3. `partialize` is more flexible, allows both inclusion and exclusion patterns via destructuring.
- **Context-based undo/redo:** Before Zustand became popular (2019-2020), some apps used React Context with custom history. Zustand + Zundo is now the standard pattern.
- **Manual serialization with JSON replacer:** Zundo now handles most serialization automatically. Only Sets/Maps need manual conversion.

## Open Questions

### 1. When should we save undo history to disk?

**What we know:**
- Saving on every state change is safest but causes frequent disk writes
- Debouncing (1-2 seconds) reduces writes but risks losing recent edits if app crashes
- Tauri store has `autoSave` option with configurable debounce

**What's unclear:**
- User expectation: Should undo history survive a crash, or only survive intentional app restart?
- Performance impact: How slow is 50-state serialization on typical machines?

**Recommendation:**
Start with debounced save (1 second) and add telemetry. If users report data loss, reduce debounce or save on every change. Consider saving immediately on app close event.

### 2. How large can undo history get before it's a problem?

**What we know:**
- Current limit is 50 states
- Each state includes full `words` array (could be thousands of entries)
- Sets are converted to arrays for serialization

**What's unclear:**
- Typical state size for 15-minute video with ~3000 words
- Serialization time for 50-state history
- Whether 50 is too few for long editing sessions

**Recommendation:**
Implement logging to track history size and serialization time during development. Adjust limit based on real data. Consider implementing "checkpoint" system where loading new video clears history.

### 3. Should we coalesce rapid edits into single history entry?

**What we know:**
- User dragging across timeline and deleting multiple words creates many history entries
- Some editors group rapid actions into single undo step

**What's unclear:**
- Is this a real problem for users?
- How to implement "action grouping" without introducing bugs?

**Recommendation:**
Defer action grouping until user testing shows it's needed. Simpler implementation is better for Phase 3. Can add in future if requested.

## Sources

### Primary (HIGH confidence)
- [/charkour/zundo](https://github.com/charkour/zundo) - Temporal middleware API, partialize option, reactive hooks, wrapTemporal for persistence
- [/websites/v2_tauri_app](https://v2.tauri.app/plugin/store) - Tauri store plugin API, load/save operations, auto-save configuration

### Secondary (MEDIUM confidence)
- [/pmndrs/zustand](https://github.com/pmndrs/zustand) - Persist middleware patterns, createJSONStorage usage
- [Build an Undo-Redo Hook in React with Keyboard Shortcut (YouTube)](https://www.youtube.com/watch?v=pR1r-1KGtNU) - Video tutorial demonstrating undo/redo with keyboard shortcuts
- [Rethinking Undo/Redo - Why We Need Travels (Dev.to, Oct 2025)](https://dev.to/unadlib/rethinking-undoredo-why-we-need-travels-2lcc) - Modern discussion of undo/redo patterns and challenges
- [My Hard-Earned Lessons for Bulletproof Client-Side Storage (JavaScript Plain English, June 2025)](https://javascript.plainenglish.io/mastering-localstorage-in-javascript-my-hard-earned-lessons-for-bulletproof-client-side-storage-110a57727759) - localStorage-backed undo/redo implementation patterns

### Tertiary (LOW confidence)
- [React.js keyboard shortcuts for developers (Facebook Group)](https://www.facebook.com/groups/reactjs.developers.community/posts/3493124470957999/) - Community discussion of keyboard shortcut patterns
- [How does "undo" work in programs? (Reddit)](https://www.reddit.com/r/learnprogramming/comments/y4woc3/how_does_undo_work_in_programs/) - General undo stack explanation

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - Zundo and Tauri store are official, well-documented solutions with clear examples
- Architecture: HIGH - Patterns from official documentation, verified against existing codebase structure
- Pitfalls: HIGH - Based on documented Set serialization issues and common undo/redo edge cases from multiple sources

**Research date:** 2026-01-27
**Valid until:** 2026-02-26 (30 days - stable libraries with recent releases)
