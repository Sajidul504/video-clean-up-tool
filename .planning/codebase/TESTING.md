# Testing Patterns

**Analysis Date:** 2026-01-27

## Test Framework

**Runner:**
- Jest 30.2.0 for frontend tests
- Config: No jest.config.js found using default Jest configuration
- TypeScript support: ts-jest 29.4.6

**Assertion Library:**
- Jest built-in assertions
- @testing-library/jest-dom for DOM assertions
- @testing-library/react for React component testing
- @testing-library/user-event for simulating user interactions

**Run Commands:**
```bash
npm test                     # Run backend Rust tests
npm run test:frontend       # Run frontend Jest tests once
npm run test:frontend:watch  # Run tests in watch mode
npm run test:frontend:coverage  # Generate coverage report
npm run test:backend:verbose  # Run Rust tests with verbose output
```

## Test File Organization

**Location:**
- No frontend test files currently present
- Backend tests in Rust: `src-tauri/tests/`
- Tests are co-located with source files in Rust

**Naming:**
- Frontend: [module].test.ts or [module].spec.ts (none currently)
- Backend: test_*.rs files

**Structure:**
```
src-tauri/
├── tests/           # Test directory
└── src/             # Source files
    └── services/    # Service tests co-located with source
```

## Test Structure

**Suite Organization:**
- Not applicable (no frontend tests present)
- Backend tests use Rust's standard test structure

**Patterns:**
- No test patterns observed in frontend
- Backend uses standard Rust unit tests
- Test functions prefixed with `test_`

## Mocking

**Framework:** Jest built-in mocking capabilities

**Patterns:**
- No mocking patterns observed (no tests present)
- Would use jest.mock() for external dependencies
- React Testing Library's render for component mocking

**What to Mock:**
- Tauri API calls for isolated unit tests
- File system operations
- External APIs and services
- Time-sensitive operations

**What NOT to Mock:**
- React components (test them as they render)
- Business logic (test it directly)
- Pure functions

## Fixtures and Factories

**Test Data:**
- No test factories currently present
- Would create test data builders for complex objects
- Use Object.freeze() for immutable test data

**Location:**
- Would be in `__tests__/fixtures/` if present
- No fixtures directory exists

## Coverage

**Requirements:** None enforced currently
- Frontend: No coverage configuration
- Backend: Rust clippy for linting

**View Coverage:**
```bash
npm run test:frontend:coverage  # Generate frontend coverage
cargo tarpaulin --out Html      # Generate backend coverage (requires tarpaulin)
```

## Test Types

**Unit Tests:**
- Not present in frontend
- Backend: Rust unit tests for services and utilities
- Scope: Individual functions and methods in isolation

**Integration Tests:**
- Not present in frontend
- Backend: Integration tests in Rust integration test modules
- Scope: Component interaction and API contracts

**E2E Tests:**
- Framework: Not used
- Would use Playwright or Cypress for full application testing
- Scope: User workflows across the entire application

## Common Patterns

**Async Testing:**
- Pattern not present (no tests)
- Would use async/await with test.each for multiple scenarios
- Would use Promise.all for parallel operations

**Error Testing:**
- Pattern not present (no tests)
- Would use .toThrow() for error expectations
- Would test error boundaries with React

**Example Test Structure (if implemented):**
```typescript
describe('VideoClip model', () => {
  const sampleClip = createVideoClip({
    path: '/path/to/video.mp4',
    duration: 60,
    // ... other required properties
  });

  it('should create a valid video clip', () => {
    expect(sampleClip.id).toBeDefined();
    expect(sampleClip.duration).toBe(60);
    expect(sampleClip.isActive).toBe(true);
  });

  it('should validate video duration', () => {
    expect(() => validateVideoDuration(1800)).not.toThrow();
    expect(() => validateVideoDuration(1801)).toThrow();
  });
});
```

**React Component Testing:**
```typescript
import { render, screen } from '@testing-library/react';
import { VideoPlayer } from './VideoPlayer';

describe('VideoPlayer', () => {
  it('should render video element', () => {
    render(<VideoPlayer videoPath="/path/to/video.mp4" />);
    expect(screen.getByRole('video')).toBeInTheDocument();
  });
});
```

**Rust Test Pattern:**
```rust
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_video_duration() {
        assert!(validate_video_duration(60.0).is_none());
        assert!(validate_video_duration(1801.0).is_some());
    }
}
```

## Testing Guidelines

**Priorities (when implementing tests):**
1. Critical business logic (video processing, ML detection)
2. User interactions (timeline editing, clip management)
3. Error states and edge cases
4. Performance tests for large files
5. Integration points (Tauri commands)

**Best Practices:**
- Test pure functions first
- Mock external dependencies (Tauri, file system)
- Use describe/it blocks for logical grouping
- Write tests that are readable and maintainable
- Aim for 80%+ coverage for critical paths

---

*Testing analysis: 2026-01-27*