# Coding Conventions

**Analysis Date:** 2026-01-27

## Naming Patterns

**Files:**
- PascalCase for components: `VideoPlayer.tsx`, `TopBar.tsx`
- camelCase for utilities: `timeFormatter.ts`, `fileValidators.ts`
- kebab-case for CSS/styling: `timeline.css`, `theme.css`
- `.test.ts` or `.spec.ts` for test files (none currently present)

**Functions:**
- camelCase for all functions: `generateId()`, `validateVideoDuration()`
- Verb-first for actions: `createProject()`, `updateProjectClips()`, `addVideoClip()`
- Factory functions prefixed with `create`: `createProject()`, `createVideoClip()`

**Variables:**
- camelCase for local variables: `totalDuration`, `clipMap`
- UPPER_SNAKE_CASE for constants: `MAX_VIDEO_DURATION`, `MAX_PROJECT_DURATION`
- UPPER_SNAKE_CASE for type constants: `DEFAULT_EXPORT_SETTINGS`, `DEFAULT_TIMELINE_STATE`

**Types:**
- PascalCase for interfaces and types: `VideoMetadata`, `ValidationResult`
- PascalCase for classes: `Project`, `VideoClip`
- PascalCase for enums: `ToastrType`

## Code Style

**Formatting:**
- Tool: TypeScript compiler (tsc) + manual formatting
- Key settings from tsconfig.json:
  - `"strict": true` - strict type checking enabled
  - `"noUnusedLocals": true` - unused variables cause errors
  - `"noUnusedParameters": true` - unused parameters cause errors
  - `"noFallthroughCasesInSwitch": true` - explicit fallthrough required

**Indentation:**
- 2 spaces for TypeScript/JSX
- 4 spaces for Rust backend

**Line Length:**
- 100 characters max for TypeScript
- 80 characters max for Rust

**Linting:**
- Tool: TypeScript compiler (tsc --noEmit)
- Key rules enforced:
  - No unused variables or parameters
  - No implicit any types
  - Strict null checks
  - Explicit return types

## Import Organization

**Order:**
1. React imports: `import React, { useState } from "react";`
2. Third-party library imports: `import { invoke } from "@tauri-apps/api/core";`
3. Internal path aliases: `import type { VideoClip } from "@types";`
4. Relative imports: `import { TopBar } from "./components/TopBar";`

**Path Aliases:**
- `@/*`: `["./src/*"]`
- `@lib/*`: `["./src/lib/*"]`
- `@hooks/*`: `["./src/hooks/*"]`
- `@store/*`: `["./src/store/*"]`
- `@types/*`: `["./src/types/*"]`
- `@utils/*`: `["./src/utils/*"]`
- `@models/*`: `["./src/models/*"]`
- `@services/*`: `["./src/services/*"]`
- `@components/*`: `["./src/components/*"]`
- `@styles/*`: `["./src/styles/*"]`

**Import Type Safety:**
- Use named imports for React hooks: `import { useState, useCallback } from "react"`
- Use type imports for types: `import type { VideoClip } from "@types"`
- Avoid wildcard imports (except for barrel files)

## Error Handling

**Patterns:**
- Custom error factory: `createAppError(code, title, message)`
- Error propagation: Throw errors, handle at top level
- Error types: Use typed errors with `ReturnType<typeof createAppError>`
- Async error handling: Wrap in try/catch blocks

**Error Factory Pattern:**
```typescript
export function createAppError(
  code: string,
  title: string,
  message: string
): AppError {
  return { code, title, message };
}
```

**Error Usage:**
```typescript
const error = validateVideoDuration(duration);
if (error) {
  throw error;
}
```

## Logging

**Framework:** console.log + Sonner toasts

**Patterns:**
- Use console.log for debugging during development
- Use Sonner toasts for user-facing messages
- Error toasts automatically log to backend when implemented
- Log errors with context: `console.error("Failed to load video:", error);`

**Toast Pattern:**
```typescript
// For user feedback
showSuccess("Settings saved!");
showError("Save failed", error.message);

// For async operations
const { execute, isLoading, error } = useAsyncOperation({
  operation: saveSettings,
  onSuccess: () => showSuccess("Settings saved!"),
  onError: (error) => showError("Save failed", error.message),
});
```

## Comments

**When to Comment:**
- Complex business logic requirements
- Public API interfaces (JSDoc/TSDoc)
- Non-obvious patterns or algorithms
- Performance-critical code paths
- Generated code status tracking

**JSDoc/TSDoc:**
- Required for all public functions and interfaces
- Include @example for complex utilities
- Document all parameters and return values
- Mention constraints and limitations

**Example Pattern:**
```typescript
/**
 * Validate video duration against maximum allowed
 *
 * @param duration - Duration in seconds
 * @returns Error if invalid, null if valid
 */
export function validateVideoDuration(duration: number): ReturnType<typeof createAppError> | null {
  // Implementation
}
```

## Function Design

**Size:**
- Keep functions under 50 lines
- Break down complex functions into smaller, focused functions
- Single responsibility principle per function

**Parameters:**
- Prefer objects over many parameters: `options: UseCommandOptions<T>`
- Use TypeScript types for all parameters
- Optional parameters should have clear defaults
- Avoid more than 4-5 parameters

**Return Values:**
- Always return typed data
- Use null/undefined for absence explicitly
- Never return without explicit type
- For void, use `void` type

## Module Design

**Exports:**
- Named exports only (no default exports)
- Export functions and interfaces from barrel files
- Internal helpers prefixed with underscore: `_internalHelper()`
- Export all public APIs from index files

**Barrel Files:**
- Central exports in `src/utils/index.ts`
- Pattern: `export * from "./module";`
- Include type exports: `export type { TypeName } from "./types";`

**Module Organization:**
- Utilities in `src/utils/`
- Components in `src/components/`
- Hooks in `src/hooks/`
- Types in `src/types/`
- Models in `src/models/`
- Services in `src/services/`

---

*Convention analysis: 2026-01-27*