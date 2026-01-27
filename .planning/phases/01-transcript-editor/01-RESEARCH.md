# Phase 1: Transcript Editor - Research

**Researched:** 2026-01-27
**Domain:** React text editing with word-level transcript manipulation, Zustand state management with undo/redo
**Confidence:** HIGH

## Summary

This phase implements the core transcript editing functionality where users edit text to remove video segments (text as source of truth). The research confirms that a custom span-wrapped word editor is the right approach over rich text frameworks (Slate/Lexical/Tiptap), which are designed for document editing rather than timestamped transcript manipulation.

The recommended stack uses Zustand v5 for state management with zundo middleware for undo/redo capabilities. This combination provides a lightweight, performant solution that integrates cleanly with the existing Tauri 2 + React 19 architecture. The transcript editor will use controlled rendering with span-wrapped words, enabling word-level deletion, strikethrough visualization, and multi-word selection.

Key technical challenges identified include: maintaining text/timestamp synchronization during edits, handling contentEditable edge cases with React, and ensuring non-destructive edits (words are marked deleted rather than removed from data).

**Primary recommendation:** Use Zustand v5 + zundo v2 with a custom span-wrapped word editor using controlled rendering (NOT `contentEditable`).

## Standard Stack

The established libraries/tools for this domain:

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| **zustand** | ^5.0.0 | State management | Small, fast, scalable; hooks-based API without boilerplate; excellent TypeScript support; handles React concurrency correctly |
| **zundo** | ^2.0.0 | Undo/redo middleware | Official Zustand middleware for time-travel; minimal footprint; `temporal()` wrapper adds undo/redo automatically |
| **immer** | ^10.0.0 | Immutable updates | Simplifies nested state updates; `produce()` function enables mutable-style updates while maintaining immutability |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| **sanitize-html** | ^2.12.0 | HTML sanitization | If `contentEditable` is used for any reason (not recommended for primary editing) |
| **use-editable** | Latest | ContentEditable helper | Only if implementing raw contentEditable behavior (FormidableLabs) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Zustand | Redux Toolkit, Jotai, Valtio | Zustand is lighter weight with less boilerplate; RTK requires more setup; Jotai/Valtio are atom-based (less ideal for transcript-as-document) |
| Custom span editor | Slate, Lexical, Tiptap | Rich text frameworks are designed for documents, not timestamped transcripts; heavy weight; overkill for read-only editing with deletion |
| zundo | Custom undo stack | zundo handles edge cases and provides proven patterns; custom implementation risks bugs with complex state |

**Installation:**
```bash
npm install zustand immer zundo
```

## Architecture Patterns

### Recommended Project Structure

```
src/
├── store/
│   ├── index.ts                    # Store barrel export
│   ├── transcriptStore.ts          # Zustand store with temporal middleware
│   └── slices/
│       ├── transcriptSlice.ts      # Transcript state & actions
│       ├── selectionSlice.ts       # Word selection state
│       └── editModeSlice.ts        # Word/paragraph mode toggle
├── components/
│   ├── TranscriptEditor.tsx        # Main editor component
│   ├── WordSpan.tsx                # Individual word component
│   └── SelectionManager.tsx        # Multi-word selection logic
├── hooks/
│   ├── useTranscriptStore.ts       # Typed store hooks
│   └── useWordSelection.ts         # Selection/deselection logic
└── types/
    └── transcript-edit.ts          # Extended transcript types for editing
```

### Pattern 1: Zustand Store with Zundo Temporal Middleware

**What:** Wrap Zustand store with `temporal()` middleware to automatically track state history.

**When to use:** Any state that needs undo/redo functionality (transcript edits).

**Example:**
```typescript
// Source: https://github.com/charkour/zundo/blob/main/README.md
import { create } from 'zustand';
import { temporal } from 'zundo';

interface TranscriptState {
  words: TranscriptionWord[];
  deletedWordIds: Set<string>;
  editMode: 'word' | 'paragraph';
}

interface TranscriptActions {
  deleteWord: (wordId: string) => void;
  restoreWord: (wordId: string) => void;
  setEditMode: (mode: 'word' | 'paragraph') => void;
}

type TranscriptStore = TranscriptState & TranscriptActions;

export const useTranscriptStore = create<TranscriptStore>()(
  temporal((set, get) => ({
    // Initial state
    words: [],
    deletedWordIds: new Set(),
    editMode: 'word',

    // Actions
    deleteWord: (wordId: string) => set((state) => ({
      deletedWordIds: new Set([...state.deletedWordIds, wordId])
    })),

    restoreWord: (wordId: string) => set((state) => {
      const next = new Set(state.deletedWordIds);
      next.delete(wordId);
      return { deletedWordIds: next };
    }),

    setEditMode: (mode: 'word' | 'paragraph') => set({ editMode: mode }),
  }))
);

// Access temporal functions (undo/redo/clear)
const { undo, redo, clear } = useTranscriptStore.temporal.getState();
```

### Pattern 2: Slices Pattern for Modular State

**What:** Split store into separate "slices" for different concerns, then combine.

**When to use:** Stores with multiple related state domains (transcript, selection, UI state).

**Example:**
```typescript
// Source: https://github.com/pmndrs/zustand/blob/main/docs/guides/advanced-typescript.ts
import { create, StateCreator } from 'zustand';
import { temporal } from 'zundo';

// Slice 1: Transcript data
interface TranscriptSlice {
  words: TranscriptionWord[];
  deletedWordIds: Set<string>;
  deleteWord: (id: string) => void;
  restoreWord: (id: string) => void;
}

const createTranscriptSlice: StateCreator<TranscriptStore, [], [], TranscriptSlice> = (set) => ({
  words: [],
  deletedWordIds: new Set(),
  deleteWord: (id: string) => set((state) => ({
    deletedWordIds: new Set([...state.deletedWordIds, id])
  })),
  restoreWord: (id: string) => set((state) => {
    const next = new Set(state.deletedWordIds);
    next.delete(id);
    return { deletedWordIds: next };
  }),
});

// Slice 2: Selection state
interface SelectionSlice {
  selectedWordIds: string[];
  toggleWordSelection: (id: string) => void;
  clearSelection: () => void;
}

const createSelectionSlice: StateCreator<TranscriptStore, [], [], SelectionSlice> = (set, get) => ({
  selectedWordIds: [],
  toggleWordSelection: (id: string) => set((state) => ({
    selectedWordIds: state.selectedWordIds.includes(id)
      ? state.selectedWordIds.filter(wid => wid !== id)
      : [...state.selectedWordIds, id]
  })),
  clearSelection: () => set({ selectedWordIds: [] }),
});

// Combine with temporal middleware
type TranscriptStore = TranscriptSlice & SelectionSlice;

export const useTranscriptStore = create<TranscriptStore>()(
  temporal((...a) => ({
    ...createTranscriptSlice(...a),
    ...createSelectionSlice(...a),
  }))
);
```

### Pattern 3: Controlled Span-Wrapped Word Rendering

**What:** Render each word as a separate `<span>` with click handlers for selection/deletion. Do NOT use `contentEditable`.

**When to use:** Read-only transcript editing with word-level manipulation (this phase's use case).

**Example:**
```typescript
interface WordSpanProps {
  word: TranscriptionWord;
  isDeleted: boolean;
  isSelected: boolean;
  isActive: boolean;  // Currently playing
  onClick: (word: TranscriptionWord) => void;
  onDoubleClick: (word: TranscriptionWord) => void;
}

function WordSpan({ word, isDeleted, isSelected, isActive, onClick, onDoubleClick }: WordSpanProps) {
  return (
    <span
      data-word-id={word.id}
      data-start-time={word.startTime}
      className={cn(
        "inline transition-colors cursor-pointer rounded px-0.5",
        // Deleted styling (strikethrough)
        isDeleted && "line-through text-muted-foreground opacity-50",
        // Selected styling
        isSelected && "bg-primary/20",
        // Active/playing styling
        isActive && "bg-primary/40",
        // Hover (only if not deleted)
        !isDeleted && "hover:bg-muted"
      )}
      onClick={() => onClick(word)}
      onDoubleClick={() => onDoubleClick(word)}
    >
      {word.word}
    </span>
  );
}

// In transcript editor
<div className="text-sm leading-relaxed">
  {words.map((word) => (
    <WordSpan
      key={word.id}
      word={word}
      isDeleted={deletedWordIds.has(word.id)}
      isSelected={selectedWordIds.includes(word.id)}
      isActive={activeWordId === word.id}
      onClick={handleWordClick}
      onDoubleClick={handleWordDoubleClick}
    />
  ))}
</div>
```

### Pattern 4: Multi-Word Selection with Selection API

**What:** Use browser Selection API to handle drag selection across multiple word spans.

**When to use:** Implementing batch selection/deletion of multiple words.

**Example:**
```typescript
// Source: https://javascript.info/selection-range
function useMultiWordSelection() {
  const handleMouseUp = useCallback(() => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;

    const range = selection.getRangeAt(0);
    const selectedWords: string[] = [];

    // Find all word spans within the selection
    const container = range.commonAncestorContainer;
    const spans = container.parentElement?.querySelectorAll('[data-word-id]') || [];

    spans.forEach((span) => {
      if (selection.containsNode(span, true)) {
        const wordId = span.getAttribute('data-word-id');
        if (wordId) selectedWords.push(wordId);
      }
    });

    return selectedWords;
  }, []);

  return { handleMouseUp };
}
```

### Anti-Patterns to Avoid

- **Using `contentEditable` for primary editing:** ContentEditable is designed for rich text editing, not timestamped transcript manipulation. It creates complexity with caret positioning, DOM synchronization, and HTML sanitization. Use controlled rendering with span-wrapped words instead.
- **Storing deleted words in separate array:** This creates complexity when reconstructing the transcript. Use a `deletedWordIds: Set<string>` to mark words as deleted without removing them from the source array.
- **Direct DOM manipulation:** Never manipulate the DOM directly when using React. Always use state to drive rendering.
- **Undo/redo with custom history stack:** Zundo provides a battle-tested solution. Custom implementations risk bugs with state branching, serialization, and memory leaks.
- **Rich text frameworks (Slate/Lexical/Tiptap):** These are designed for document editing with rich formatting. They're overkill for read-only transcript editing and add unnecessary complexity.

## Don't Hand-Roll

Problems that look simple but have existing solutions:

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Undo/redo state management | Custom history stack with manual state snapshots | zundo middleware | Handles edge cases (state branching, memory management), provides proven API, integrates with Zustand |
| Immutable updates for nested objects | Manual spread operators and Object.assign | immer | `produce()` simplifies complex nested updates; type-safe; reduces boilerplate |
| ContentEditable with React | Native `contentEditable` with `dangerouslySetInnerHTML` | `react-contenteditable` OR avoid entirely | Handles cursor jumping, re-render timing, input sanitization. However, for this use case, avoid contentEditable entirely. |
| HTML sanitization | Custom regex-based sanitizer | `sanitize-html` | XSS protection is hard; whitelist-based approach; battle-tested. (Only needed if using contentEditable) |

**Key insight:** Custom state management solutions inevitably hit edge cases around:
- Memory management (unbounded history growth)
- State branching (what happens after undo then new action?)
- Serialization (for persistence)
- Time-travel UI (can we jump to any point?)

## Common Pitfalls

### Pitfall 1: ContentEditable React Re-render Conflicts

**What goes wrong:** Using `contentEditable` with React causes warnings about children being managed by both React and the browser. Cursor jumps occur during re-renders.

**Why it happens:** Both React and the browser try to control the DOM state inside a `contentEditable` element. When React re-renders, it overwrites browser-managed DOM, causing cursor position issues.

**How to avoid:** Use controlled rendering with span-wrapped words instead. Each word is a separate component with click handlers. No `contentEditable` attribute needed.

**Warning signs:** Console warning "A component is `contentEditable` and contains `children` managed by React", cursor jumping when typing, state getting out of sync with display.

### Pitfall 2: Destructive Word Deletion Breaking Timeline

**What goes wrong:** When words are removed from the `words` array, the timeline breaks because timestamps no longer match the video.

**Why it happens:** The transcript is the source of truth for timeline rendering. Removing words shifts word indices and breaks time-based synchronization.

**How to avoid:** Use non-destructive deletion. Maintain a `deletedWordIds: Set<string>` that tracks which words are marked for deletion. Words remain in the array but are visually strikethrough and excluded from export.

**Warning signs:** Timeline shows wrong segments after edits, seeking to transcript position is off, "gap" errors during export.

### Pitfall 3: Undo/Redo Memory Leaks

**What goes wrong:** State history grows unbounded, causing memory issues in long editing sessions.

**Why it happens:** Each state change is stored in full. For transcripts with thousands of words, this adds up quickly.

**How to avoid:** Configure zundo's `limit` option to cap history size. Consider partial state persistence (only track `deletedWordIds`, not full transcript).

**Warning signs:** Browser memory usage grows continuously, app becomes sluggish after many edits.

### Pitfall 4: Multi-Clip Timestamp Confusion

**What goes wrong:** Word times are clip-local but displayed as project time, causing incorrect synchronization.

**Why it happens:** Multi-clip projects have time offsets (clip 2 starts at time X). Transcript words need project time adjustment.

**How to avoid:** Use existing `useProjectTimeline` hook which correctly adjusts word and segment times. Store original clip-local times, compute project times on-demand.

**Warning signs:** Wrong word highlights during playback, seeking goes to wrong position, multi clip projects show incorrect segments.

### Pitfall 5: Set Serialization Issues

**What goes wrong:** `Set<string>` for `deletedWordIds` doesn't persist/serialize correctly with Zustand persist middleware.

**Why it happens:** Sets are not JSON-serializable by default. They become empty objects `{}`.

**How to avoid:** Create a custom storage adapter or use array instead of Set. For zundo, ensure `handleSet` is configured correctly.

**Warning signs:** Deleted words reappear after page refresh, undo/redo loses track of deleted words.

## Code Examples

Verified patterns from official sources:

### Creating Temporal Store with Undo/Redo

```typescript
// Source: https://github.com/charkour/zundo/blob/main/README.md
import { create } from 'zustand';
import { temporal } from 'zundo';

interface StoreState {
  bears: number;
  increasePopulation: () => void;
  removeAllBears: () => void;
}

const useStoreWithUndo = create<StoreState>()(
  temporal((set) => ({
    bears: 0,
    increasePopulation: () => set((state) => ({ bears: state.bears + 1 })),
    removeAllBears: () => set({ bears: 0 }),
  })),
);

// Access undo/redo functions
const { undo, redo, clear } = useStoreWithUndo.temporal.getState();
```

### Reactive Temporal State Hook

```typescript
// Source: https://github.com/charkour/zundo/blob/main/README.md
import { useStoreWithEqualityFn } from 'zustand/traditional';
import type { TemporalState } from 'zundo';

function useTemporalStore(): TemporalState<MyState>;
function useTemporalStore<T>(selector: (state: TemporalState<MyState>) => T): T;

function useTemporalStore<T>(
  selector?: (state: TemporalState<MyState>) => T,
  equality?: (a: T, b: T) => boolean,
) {
  return useStoreWithEqualityFn(useStoreWithUndo.temporal, selector!, equality);
}

// Use in component
const App = () => {
  const { undo, redo, pastStates, futureStates } = useTemporalStore(
    (state) => state,
  );

  return (
    <>
      <button onClick={undo} disabled={!pastStates.length}>Undo</button>
      <button onClick={redo} disabled={!futureStates.length}>Redo</button>
    </>
  );
};
```

### Immer for Nested State Updates

```typescript
// Source: https://immerjs.github.io/immer/update-patterns
import { produce } from "immer"

const store = {
  users: new Map([
    ["17", {
      name: "Michel",
      todos: [{ title: "Get coffee", done: false }]
    }]
  ])
}

// Deep update with immer
const nextStore = produce(store, draft => {
  draft.users.get("17").todos[0].done = true
})

// Filter array with immer
const nextStore = produce(store, draft => {
  const user = draft.users.get("17")
  user.todos = user.todos.filter(todo => todo.done)
})
```

### Zustand with Multiple Middlewares

```typescript
// Source: https://zustand.docs.pmnd.rs/guides/advanced-typescript
import { create } from 'zustand'
import { devtools, persist } from 'zustand/middleware'

interface BearState {
  bears: number
  increase: (by: number) => void
}

const useBearStore = create<BearState>()(
  devtools(
    persist(
      (set) => ({
        bears: 0,
        increase: (by) => set((state) => ({ bears: state.bears + by })),
      }),
      { name: 'bearStore' },
    ),
  ),
)
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Redux with manual undo stack | Zustand + zundo middleware | 2023-2024 | Simpler API, better TypeScript support, less boilerplate |
| Manual immutable updates | Immer for nested state | 2018+ | Dramatically simpler code for complex updates |
| contentEditable native API | Controlled span rendering | Ongoing | Avoids React/contentEditable conflicts, better performance for read-only editing |

**Deprecated/outdated:**
- **Redux:** Still viable but heavier than needed for this use case. Zustand provides same capabilities with less boilerplate.
- **Manual undo/redo stacks:** Prone to bugs with state branching. Zundo provides proven solution.
- **React context for complex state:** Not designed for frequent updates or undo/redo. Use Zustand instead.

## Open Questions

1. **Paragraph-level editing implementation detail**
   - What we know: Requirement exists to delete paragraphs/segments
   - What's unclear: Should paragraphs be pre-computed from Whisper punctuation, or detected dynamically from newlines?
   - Recommendation: Pre-compute paragraph boundaries from sentence-ending punctuation (`.`, `!`, `?`) and store as metadata on words. This ensures reproducibility and matches Descript's behavior.

2. **Export pipeline integration**
   - What we know: Deleted words should be removed from final video
   - What's unclear: Should export re-transcribe modified transcript, or use timestamp-based slicing?
   - Recommendation: Use timestamp-based slicing (existing segments approach). The export command receives a list of time ranges to keep, not a modified transcript. This is more reliable and faster.

3. **Keyboard shortcuts for editing**
   - What we know: Users need efficient editing workflow
   - What's unclear: What specific shortcuts should be supported?
   - Recommendation: Start with basics (Delete/Backspace, Cmd+Z for undo, Cmd+Shift+Z for redo, Cmd+A for select all), expand based on user feedback. Document as part of phase deliverables.

4. **Large transcript performance**
   - What we know: Long videos (up to 15 minutes) may have 2000+ words
   - What's unclear: Will rendering all spans cause performance issues?
   - Recommendation: Implement virtualized rendering if needed. However, 2000 lightweight spans should be manageable. Defer optimization until actual performance issue is measured.

## Sources

### Primary (HIGH confidence)

- **/websites/zustand_pmnd_rs** - Zustand documentation with TypeScript examples, middleware patterns, slices pattern
- **/charkour/zundo** - Zundo middleware README with complete usage examples for undo/redo
- **/websites/immerjs_github_io_immer** - Immer documentation for immutable state updates with nested structures
- **Existing codebase** - `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/types/transcript.ts` - TranscriptionWord type with word/startTime/endTime/confidence
- **Existing codebase** - `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/components/TranscriptPanel.tsx` - Current transcript rendering with word-level spans
- **Existing codebase** - `/Users/dennisrongo/Documents/GitHub/video-editor-ml/src/hooks/useProjectTimeline.ts` - Multi-clip time conversion utilities

### Secondary (MEDIUM confidence)

- **MDN Web Docs: Selection API** - https://developer.mozilla.org/en-US/docs/Web/API/Selection (updated June 2025)
- **JavaScript.info: Selection and Range** - https://javascript.info/selection-range (July 2023) - Guide to Selection API for multi-word selection
- **Blixt Dev: Adding Editable HTML Content to React** - https://blixtdev.com/how-to-use-contenteditable-with-react/ (Dec 2022) - Explains React/contentEditable conflicts (why to avoid it)
- **CKEditor Blog: ContentEditable - The Good, Bad and Ugly** - https://ckeditor.com/blog/ContentEditable-The-Good-the-Bad-and-the-Ugly/ - Critical analysis of ContentEditable limitations
- **QuickTrim: Transcription-based video trimmer** - https://proandroiddev.com/quicktrim-creating-transcription-based-video-trimmer-with-media3-transformer-fe7e1e610905 - Real-world transcript-driven editor implementation

### Tertiary (LOW confidence)

- **Stack Overflow: Wrap each word with span in contenteditable** - https://stackoverflow.com/questions/55557482/wrap-each-word-with-span-in-contenteditable-div
- **Stack Overflow: ContentEditable backspace and deleting text node** - https://stackoverflow.com/questions/17890568/contenteditable-div-backspace-and-deleting-text-node-problems
- **Dev.to: Mastering Selection and Ranges in JavaScript** - https://dev.to/saurabh_raj_afaabe1844a4c/mastering-selection-and-ranges-in-javascript-never-to-look-back-again-2mkk (Jan 2025)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - Zustand, zundo, and immer are well-documented, mature libraries with official TypeScript support
- Architecture: HIGH - Span-wrapped word rendering is proven pattern (used by Descript, existing codebase already uses it)
- Pitfalls: MEDIUM - ContentEditable issues well-documented; multi-clip timestamp complexity understood from existing codebase

**Research date:** 2026-01-27
**Valid until:** 2026-02-27 (30 days - libraries are stable, but ecosystem moves quickly)
