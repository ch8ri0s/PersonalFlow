# ADR-0031: Worker-scoped e2e Electron fixture with a test-only reset IPC channel

**Status:** Accepted
**Date:** 2026-07-19
**PR:** #679

## Context

Every Playwright e2e test launched its own Electron process against a fresh isolated `userData` dir, ran `bypassOnboarding()`, executed, and closed the app. An Electron launch costs ~5-8s in CI; across ~200 tests and 3 shards this burned roughly 15-25 minutes of compute per run for isolation that most specs did not actually need — they only need a pristine database and renderer, not a pristine process.

The blocker to reusing one process was state accumulation: KG data in SQLite, the `createContact` rate-limit counter inside `IPCHandlerFactory`, renderer `localStorage` / React Query caches, and the shared console/network/log monitors. A naive DB wipe also fails: drifted FTS5 external-content indexes surface `SQLITE_CORRUPT_VTAB` on bulk delete, and any DML against the vec0 `vec_entities` table corrupts it.

## Decision

1. **`electronApp` / `mainWindow` (and the three monitors) are WORKER-scoped.** One Electron process per Playwright worker, launched and onboarding-bypassed once, reused across every test in `tests/e2e/fixtures/electron-app.fixture.ts`.
2. **An auto per-test `resetState` fixture restores a pristine baseline without relaunching:** DB wipe via IPC, `IPCHandlerFactory.clearRateLimits()`, renderer `localStorage` clear + classic-view pin + route to root + reload, and monitor clears.
3. **The DB wipe is a new test-only IPC channel `kg:system:resetTestState`**, implemented by `src/electron/handlers/migrated/resetTestState.ts`. It is schema-introspected (preserves `migrations` and the auto-provisioned admin User entity with its `onboarding_completed` flag; excludes virtual/shadow tables; FK-off transactional), rebuilds FTS5 indexes from content before the delete, and never touches vec0. This establishes a new handler pattern: a destructive channel **double-gated** — registered only under `NODE_ENV=test`/`e2e` or `TESTING=true` on an unpackaged build, and re-checked at call time — so it cannot exist in a distributed build.
4. **An explicit escape hatch, `tests/e2e/fixtures/fresh-electron-app.fixture.ts`,** preserves the old per-test relaunch for specs that mutate global app state the worker reset deliberately preserves: onboarding flow specs, settings specs (admin User / AI mode / locale), and i18n locale switching. Opting in is a one-line import swap.

## Consequences

- Per-test Electron launch overhead disappears for the bulk of the suite (~42% faster on a representative spec file locally; ~15-25 min of CI compute saved per run).
- **New spec-authoring contract:** the shared worker fixture is the default; any spec that mutates global app state (onboarding flag, admin User, locale, AI mode) must import from `fresh-electron-app.fixture` instead, or it corrupts the shared baseline for every following test in the worker.
- **The reset must be kept complete.** Any new main-process in-memory state (caches, counters) beyond DB / rate limits / renderer storage needs an explicit entry in the reset path, and any future migration adding a content-linked virtual table must extend the FTS5/vec0 handling in `resetTestState.ts`.
- The test-only double-gated handler is now the sanctioned pattern for any future destructive test-support channel.

## Alternatives considered

- **Keep per-test relaunch (status quo):** correct but pays a full Electron launch per test; the dominant cost the PR removes.
- **Driving cleanup through existing CRUD IPC channels:** slow (per-entity round-trips), rate-limited, and misses satellite/cache tables that triggers populate.
- **Swapping in a template DB file between tests:** requires closing the SQLite connection or relaunching the app — the cost being avoided.
