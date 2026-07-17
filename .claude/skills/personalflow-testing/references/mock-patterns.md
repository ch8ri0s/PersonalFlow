# Mock Patterns Reference

Copy-paste patterns for common PersonalFlow test mocking scenarios.

## IPC Mock (window.kg)

```typescript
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

## Toast Mock with vi.hoisted()

```typescript
const mockToastApi = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
}));

vi.mock('../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => mockToastApi,
}));
```

## Service with Logger Mock

```typescript
const mockLogger = {
  info: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  debug: vi.fn(), // REQUIRED - don't forget this
};
```

## Database Mock for Integration Tests

```typescript
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

// Real helper: tests/helpers/test-database.ts ('@tests/setup/test-utilities' does not exist;
// beware the smaller twin tests/helpers/testDatabase.ts)
import {
  createTestDatabase,
  type TestDatabase,
} from '@tests/helpers/test-database';

let db: TestDatabase;
beforeAll(async () => {
  db = await createTestDatabase(); // db.instance = raw better-sqlite3 handle
});
afterAll(async () => {
  await db.close();
});
```

## Constructor Class Mock Pattern

```typescript
// For classes that get `new`-ed after vi.resetModules()
vi.mock('electron-updater', () => ({
  autoUpdater: {
    on: vi.fn(),
    checkForUpdates: vi.fn(),
  },
  AppUpdater: class MockAppUpdater {
    on = vi.fn();
    checkForUpdates = vi.fn();
  },
}));
```

## Shared Mock That Persists Across resetModules()

```typescript
// Declared OUTSIDE vi.mock() factory — persists across vi.resetModules()
const sharedMockAutoUpdater = {
  on: vi.fn(),
  checkForUpdates: vi.fn(),
};

vi.mock('electron-updater', () => ({
  autoUpdater: sharedMockAutoUpdater,
}));

// After vi.resetModules() + dynamic import, sharedMockAutoUpdater still works
```

## Rendering with Providers (Component Tests)

```typescript
// Real helper: src/utils/test-utils.tsx — customRender re-exported as `render`.
// ('@tests/helpers/renderWithProviders' and createProviderWrapper do NOT exist.)
import { render } from '@utils/test-utils'; // or '@renderer/test-utils/render'

// Component rendering
render(<MyComponent prop="value" />);

// Hook rendering — no shared provider wrapper exists; build a local one if the
// hook needs providers (see src/renderer/src/test-utils/render.tsx for the provider set)
const { result } = renderHook(() => useMyHook());
```
