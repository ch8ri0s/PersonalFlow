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

import { TestDatabase } from '@tests/setup/test-utilities';

let db: TestDatabase;
beforeAll(async () => {
  db = await TestDatabase.create();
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

## renderWithProviders (Component Tests)

```typescript
import { renderWithProviders } from '@tests/helpers/renderWithProviders';
import { createProviderWrapper } from '@tests/helpers/renderWithProviders';

// Component rendering
renderWithProviders(<MyComponent prop="value" />);

// Hook rendering with route
const { result } = renderHook(() => useMyHook(), {
  wrapper: createProviderWrapper({ route: '/contacts' }),
});
```
