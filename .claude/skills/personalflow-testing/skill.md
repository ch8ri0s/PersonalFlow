---
name: personalflow-testing
description: Use when writing, debugging, or fixing tests in PersonalFlow. Handles mock setup (SQLite, toast, IPC), provider wrapping, environment directives, and project-specific test gotchas that cause silent failures.
allowed-tools: Read, Write, Edit
---

# PersonalFlow Testing Skill

PersonalFlow-specific test scaffolding with correct patterns, providers, and environments.

## When I Activate

- New test file created in `tests/`
- User mentions "test", "testing", or "coverage"
- New component/service/hook written

## Quick Templates

### Component Test (happy-dom)

```typescript
/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@utils/test-utils'; // customRender + RTL re-exports (@renderer/test-utils/render also works)
import { MyComponent } from './MyComponent';

describe('MyComponent', () => {
  it('should render correctly', () => {
    render(<MyComponent />);
    expect(screen.getByRole('button')).toBeInTheDocument();
  });

  it('should handle user interaction', () => {
    const onAction = vi.fn();
    render(<MyComponent onAction={onAction} />);

    fireEvent.click(screen.getByRole('button'));
    expect(onAction).toHaveBeenCalled();
  });
});
```

### Service Test (node)

```typescript
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
// Real helper: tests/helpers/test-database.ts — NOT the smaller twin testDatabase.ts,
// and NOT '@tests/setup/test-utilities' (does not exist)
import {
  createTestDatabase,
  type TestDatabase,
} from '@tests/helpers/test-database';
import { MyService } from '@services/kg/MyService';

describe('MyService', () => {
  let db: TestDatabase;
  let service: MyService;

  beforeEach(async () => {
    db = await createTestDatabase(); // in-memory by default; db.instance = raw better-sqlite3
    service = new MyService(db.instance);
  });

  afterEach(async () => {
    await db.close();
  });

  it('should return ServiceResult with success', async () => {
    const result = await service.create({ first_name: 'John' });

    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
    expect(result.data.first_name).toBe('John');
  });

  it('should handle errors gracefully', async () => {
    const result = await service.create({ invalid: 'data' });

    expect(result.success).toBe(false);
    expect(result.error?.code).toBeDefined();
  });
});
```

### Hook Test

```typescript
/**
 * @vitest-environment happy-dom
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
// There is no shared provider-wrapper helper. If the hook needs providers,
// build a local wrapper (see src/renderer/src/test-utils/render.tsx for the provider set).
import { useMyHook } from './useMyHook';

describe('useMyHook', () => {
  it('should return initial state', () => {
    const { result } = renderHook(() => useMyHook());

    expect(result.current.isLoading).toBe(false);
    expect(result.current.data).toBeNull();
  });

  it('should update state on action', async () => {
    const { result } = renderHook(() => useMyHook());

    act(() => {
      result.current.doAction();
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
  });
});
```

### Integration Test (real DB)

```typescript
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  createTestDatabase,
  type TestDatabase,
} from '@tests/helpers/test-database';
import { EntityService } from '@services/kg/EntityServiceFacade';

describe('Entity Integration', () => {
  let db: TestDatabase;
  let entityService: EntityService;

  beforeAll(async () => {
    db = await createTestDatabase();
    entityService = new EntityService(db.instance);
  });

  afterAll(async () => {
    await db.close();
  });

  it('should create and retrieve entity', async () => {
    const created = await entityService.createEntity('Contact', {
      first_name: 'John',
      last_name: 'Doe',
    });

    expect(created.success).toBe(true);

    const retrieved = await entityService.getEntity(created.data.id);
    expect(retrieved.data.first_name).toBe('John');
  });
});
```

### IPC Mock Pattern

```typescript
// Mock window.kg for IPC calls
const mockInvoke = vi.fn().mockResolvedValue({
  success: true,
  data: { id: '123', first_name: 'John' },
});

beforeEach(() => {
  (global as any).window = {
    kg: { invoke: mockInvoke },
  };
});

afterEach(() => {
  mockInvoke.mockClear();
});
```

## Environment Rules

| Location                   | Environment | Directive Required              |
| -------------------------- | ----------- | ------------------------------- |
| `tests/unit/components/`   | happy-dom   | `@vitest-environment happy-dom` |
| `tests/unit/hooks/`        | happy-dom   | `@vitest-environment happy-dom` |
| `tests/unit/stores/`       | happy-dom   | `@vitest-environment happy-dom` |
| `tests/unit/services/`     | node        | (default, no directive)         |
| `tests/unit/repositories/` | node        | (default, no directive)         |
| `tests/integration/`       | node        | (default, no directive)         |

## Naming Conventions

- **Backend tests**: Use `snake_case` for test data (matches DB)
- **Frontend tests**: Use `camelCase` for props/state (matches React)

```typescript
// Service test (snake_case)
const contact = { first_name: 'John', last_name: 'Doe' };

// Component test (camelCase)
const props = { firstName: 'John', lastName: 'Doe' };
```

## Commands

```bash
npm test                        # All tests
npm test -- --watch dedup       # Watch pattern
npm test -- -t "test name"      # By name
npm run test:e2e                # E2E Playwright
npm run test:coverage           # Coverage report
```

## Gotchas

> **MUST READ before writing tests.** See [gotchas.md](gotchas.md) for critical pitfalls that cause silent test failures.
> Mock patterns and templates: [references/mock-patterns.md](references/mock-patterns.md)

## Escalation

For comprehensive test suites (20+ tests), coverage goals, or E2E planning:

→ Use **test-automator** agent

```
@test-automator create comprehensive test suite for ContactService
```

## Full Reference

→ [tests/TESTING_GUIDE.md](tests/TESTING_GUIDE.md) - Complete testing documentation
