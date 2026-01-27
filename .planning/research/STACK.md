# Stack Research

**Domain:** Local-first text-based video editor (Descript alternative)
**Researched:** 2025-01-27
**Confidence:** HIGH

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| **Zustand** | ^5.0.0 | State management | Already in project ecosystem. Minimal boilerplate, excellent TypeScript support. Perfect for transcript state with undo/redo middleware integration. |
| **zundo** | ^2.0.0 | Undo/redo middleware for Zustand | Lightweight (<700B) temporal middleware. Most mature solution for Zustand undo/redo. Supports Zustand v5 with full TypeScript types. Alternative: `zustand-travel` (newer, 10x faster with Mutative). |
| **Custom Word Editor** | - | Word-level transcript editing | Build custom component using `<div contentEditable>` with word-level spans. Avoids heavy rich text libraries (Slate, Lexical, Tiptap) which are overkill for plain text with word metadata. |

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| **@tauri-apps/plugin-store** | ^2.6.0 | Project persistence | Official Tauri plugin for JSON key-value storage. Auto-save with debouncing, async API. Use for project file persistence (.videoeditor format). |
| **usehooks-ts** | ^3.0.0 | useDebounceCallback | Autosave debouncing (500-1000ms). TypeScript-first hooks library. Prevents excessive file writes during editing. |
| **Immer** | ^10.0.0 | Immutable state updates | Optional: Use with Zustand for complex nested updates. Enables `enablePatches()` for patch-based undo if needed (though zundo handles this). |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| **tempfile** (Rust) | Atomic file writes | Rust crate for atomic file operations. Create temp file, write, then atomic rename. Prevents corruption if process crashes mid-write. |
| **zustand-middleware-persist** | Built-in | Zustand persistence middleware | Use for UI state persistence (panels, view preferences). NOT for project files (use Tauri Store). |

## Installation

```bash
# Core - Undo/Redo
npm install zundo

# Persistence (already have @tauri-apps/plugin-store)
npm install @tauri-apps/plugin-store

# Autosave utilities
npm install usehooks-ts

# Optional - For complex state updates
npm install immer
```

```toml
# Cargo.toml - Rust backend for atomic writes
[dependencies]
tempfile = "3.10"
```

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| **zundo** | zustand-travel | If you need maximum performance (10x faster than Immer) and JSON Patch storage. zustand-travel is newer (Nov 2025) with fewer users but better benchmarks. |
| **Custom contentEditable** | Slate.js | If you need rich text formatting (bold, italic, links). Slate is heavy and complex for plain transcript editing. |
| **Custom contentEditable** | Lexical | If you need Facebook's editor framework. Lexical is overkill for plain text with word metadata. Steeper learning curve. |
| **Tauri Store plugin** | Manual fs writes | If you need complex file operations or streaming. Manual writes give you full control but require atomic patterns. |
| **Immer patches** | Travels (mutativejs) | If you need framework-agnostic undo/redo not tied to Zustand. Travels is core library behind zustand-travel. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| **Slate.js, Lexical, Tiptap** | Heavy rich text frameworks designed for documents, not word-level timestamps. Overkill for plain transcript editing. Add unnecessary complexity and bundle size. | Custom `<div contentEditable>` with span-wrapped words. Each span stores `data-start-time`, `data-end-time`, `data-word-id`. |
| **Redux + redux-undo** | Redux boilerplate is excessive for this use case. You already use Zustand. Adding Redux creates two state management systems. | Zustand + zundo (or zustand-travel). |
| **localStorage for projects** | localStorage has 5-10MB limit. Video projects will exceed this. Not suitable for large JSON files with transcript data. | Tauri Store plugin with file system storage. No size limits. |
| **Direct fs writes without atomic pattern** | If process crashes mid-write, project file corrupts. User loses work. | Atomic writes: write to temp file, flush, then atomic rename. |
| **use-undo, usehooks-ts useUndo** | Simple hooks store full state snapshots. Memory intensive for large transcripts. | zundo with diff-based storage (stores only changes, not full snapshots). |

## Stack Patterns by Variant

**If building MVP quickly:**
- Use **zundo** with Zustand
- Build simple contentEditable with span-wrapped words
- Tauri Store for persistence
- Why: Proven patterns, less risk, mature libraries

**If optimizing for performance (large projects >1hr transcripts):**
- Use **zustand-travel** instead of zundo
- JSON Patch storage (10x faster, less memory)
- Same contentEditable approach
- Why: Travels uses Mutative, benchmarks 10x faster than Immer. Better for large state.

**If needing rich text in future:**
- Start with custom contentEditable (keeps options open)
- Can migrate to Slate/Lexical later if needed
- Don't pay upfront cost for rich text framework

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| zundo@2.x | zustand@5.x | zundo v2 renamed middleware from `undoMiddleware` to `temporal` |
| zustand-travel@0.5.x | zustand@5.x, travels@0.9.x | Requires mutative as peer dependency |
| @tauri-apps/plugin-store@2.x | @tauri-apps/api@2.x | Tauri 2 only |
| usehooks-ts@3.x | React@19.x | Already using React 19.2, fully compatible |

## Architecture Notes

### Text Editor Pattern

**Do NOT use rich text editors.** Build a custom word-level editor:

```tsx
// Transcript word component
interface TranscriptWord {
  id: string;
  word: string;
  startTime: number;
  endTime: number;
  isRemoved: boolean;  // When user deletes word in transcript
}

// Render each word as clickable span
<div contentEditable={false}>
  {words.map(w => (
    <span
      key={w.id}
      data-start-time={w.startTime}
      data-end-time={w.endTime}
      className={w.isRemoved ? 'line-through text-gray-400' : ''}
      onClick={() => seekTo(w.startTime)}
    >
      {w.word}{' '}
    </span>
  ))}
</div>
```

**Why this approach:**
- Each word is a React element with direct event handling
- Timestamp data lives in React state, not DOM
- Simple deletion: toggle `isRemoved` flag, CSS handles visual
- No rich text framework complexity
- Better performance for thousands of words

### Undo/Redo Pattern

**zundo integration with Zustand:**

```tsx
import { create } from 'zustand';
import { temporal } from 'zundo';

interface TranscriptState {
  words: TranscriptWord[];
  deleteWord: (id: string) => void;
  restoreWord: (id: string) => void;
}

const useTranscriptStore = create<TranscriptState>()(
  temporal((set) => ({
    words: [],
    deleteWord: (id) => set((state) => ({
      words: state.words.map(w =>
        w.id === id ? { ...w, isRemoved: true } : w
      ),
    })),
    restoreWord: (id) => set((state) => ({
      words: state.words.map(w =>
        w.id === id ? { ...w, isRemoved: false } : w
      ),
    })),
  }))
);

// Access undo/redo controls
const { undo, redo, clear } = useTranscriptStore.temporal.getState();
```

### Persistence Pattern

**Autosave with debouncing:**

```tsx
import { useDebounceCallback } from 'usehooks-ts';
import { load } from '@tauri-apps/plugin-store';

// Autosave hook
function useAutosave(key: string, state: any) {
  const save = useDebounceCallback(async () => {
    const store = await load(`${key}.json`);
    await store.set('project', state);
    await store.save(); // or rely on autoSave
  }, 1000); // 1 second debounce

  useEffect(() => {
    save();
  }, [state, save]);
}

// Atomic writes in Rust (Tauri command)
use std::io::Write;
use tempfile::NamedTempFile;

#[tauri::command]
async fn save_project(path: String, content: String) -> Result<(), String> {
    let parent = std::path::Path::new(path).parent().unwrap();
    let mut temp_file = NamedTempFile::new_in(parent)
        .map_err(|e| e.to_string())?;

    temp_file.write_all(content.as_bytes())
        .map_err(|e| e.to_string())?;
    temp_file.flush()
        .map_err(|e| e.to_string())?;

    temp_file.persist(path)
        .map_err(|e| e.to_string())?;

    Ok(())
}
```

## Sources

- **zundo (charkour/zundo)** — temporal middleware API, Zustand v5 compatibility, TypeScript examples [HIGH confidence]
- **zustand-travel (mutativejs/zustand-travel)** — Mutative-powered undo/redo, JSON Patch storage, performance benchmarks [HIGH confidence]
- **Travels (mutativejs/travels)** — Core undo/redo library, framework-agnostic patterns, persistence guide [HIGH confidence]
- **Tauri Store Plugin (v2.tauri.app)** — Official key-value storage API, autoSave configuration, permissions [HIGH confidence]
- **Immer (immerjs.github.io)** — enablePatches for undo/redo, produceWithPatches API [HIGH confidence]
- **usehooks-ts (juliencrn/usehooks-ts)** — useDebounceCallback hook, useLocalStorage patterns [HIGH confidence]
- **React State Management 2025** — Current ecosystem comparison, undo/redo patterns [MEDIUM confidence]
- **Auto-save patterns** — Debouncing strategies for project persistence [MEDIUM confidence]

---
*Stack research for: Local-first text-based video editor*
*Researched: 2025-01-27*
