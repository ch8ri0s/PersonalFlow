# PersonalFlow Testing Gotchas

Lessons from debugging test failures. Check this before writing tests.

## Global SQLite Mock

`vitest.setup.ts` globally mocks `better-sqlite3` and `better-sqlite3-multiple-ciphers` with a fake in-memory mock. Tests using real SQLite (integration tests, repository tests) need this at the top:

```typescript
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
```

Without this, your test silently uses a fake DB and passes with wrong behavior.

## vi.mock() Constructor Pattern

When using `vi.mock()` with `vi.fn().mockImplementation()` and `vi.resetModules()`, the mock is NOT usable as a constructor (`new`). Use a class inside the factory:

```typescript
// WRONG - breaks with vi.resetModules()
vi.mock('module', () => ({
  MyClass: vi.fn().mockImplementation(() => ({ method: vi.fn() })),
}));

// CORRECT
vi.mock('module', () => ({
  MyClass: class MockMyClass {
    method = vi.fn();
  },
}));
```

## useToast Global Mock

`vitest.setup.happydom.ts` globally mocks the `useToast` hook. Tests asserting on toast calls use `mockToastApi.success/error` via `vi.hoisted()` + local `vi.mock`.

Integration tests needing the real `showProgressToast` → `toast.custom()` flow must add:

```typescript
vi.unmock('../../src/renderer/src/hooks/app/useToast');
```

## Vitest Projects Don't Inherit resolve.alias

Vitest `projects` configuration does NOT inherit top-level `resolve.alias`. You must add aliases within each project's own `resolve` config. If a test can't find a module, check this first.

## Logger Mock Must Include ALL Methods

Logger mock must include ALL used methods: `info`, `error`, `warn`, AND `debug`. Missing `debug` silently swallows errors in `loadSettings` catch block — your test passes but hides real failures.

```typescript
const mockLogger = {
  info: vi.fn(),
  error: vi.fn(),
  warn: vi.fn(),
  debug: vi.fn(), // REQUIRED - don't forget this
};
```

## Shared Mock Objects Persist Across vi.resetModules()

Mock objects declared outside `vi.mock()` factory persist across `vi.resetModules()`. This is useful for asserting on calls like `autoUpdater.on()` where the module under test re-imports the mock.

## i18n Test Setup

- Mock i18n returns the key as value by default
- Add explicit translations in `vitest.setup.ts` `resources.en.translation` when your component needs specific translated text
- `tests/setup/i18n-setup.ts` exports `setupI18n()` as no-op for backward compat (3 test files call it)
- Watch for duplicate top-level keys in en.json/fr.json (e.g., historically two `sidebar` keys)

## Custom Tabs Component

`src/renderer/src/ui/Tabs.tsx` does NOT forward `data-testid`. Use role-based queries instead:

```typescript
screen.getByRole('tab', { name: 'Tab Name' });
```

## Native Modules

No ABI switch exists or is needed: better-sqlite3 and better-sqlite3-multiple-ciphers v13+ ship Node-API prebuilds that load under Node (tests) and Electron (app, e2e) alike, even after `npm ci --ignore-scripts`. A load failure means a broken install — reinstall with `npm ci`.

## NetworkSearchService Return Shape

`NetworkSearchService` degree2/3 queries return `{ total: N }`.
