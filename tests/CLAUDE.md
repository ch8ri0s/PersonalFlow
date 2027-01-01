# Tests — Projects, Routing, CI Split

## Three vitest projects (vitest.config.ts)

| Project     | Env       | Parallelism              | DB              | Runs                                           |
| ----------- | --------- | ------------------------ | --------------- | ---------------------------------------------- |
| `node`      | node      | parallel (4 workers)     | mocked          | unit tests, colocated `src/**/*.test.ts`       |
| `node-db`   | node      | **sequential, 1 worker** | **real SQLite** | `tests/integration/**/*.ts`, perf              |
| `happy-dom` | happy-dom | parallel                 | mocked          | React: `*.test.tsx` (incl. integration `.tsx`) |

Routing rule: integration `.ts` files → `node-db`; `.tsx` → `happy-dom`. Put the right extension on the right test or it runs in the wrong world.

## ⚠️ CI split — the trap

- `test:ci:unit` runs `tests/unit` and the colocated `src/` tests. Vitest filters are plain path text, **not globs**: a glob there matches nothing and the run still passes.
- PR gate = `test:ci:unit`, which **excludes `tests/integration/**`** from the unit job. Pure dedup scoring, `DeduplicationConfig` and `GoldenRecordBuilder` unit tests under `tests/unit/services/kg/workflows/deduplication/**` **do** run on PRs.
- Full SQLite dedup/merge pipelines live under `tests/integration/**`. PRs run a related subset via **Integration (related)** — **blocking** (QA-01). It is still not the full suite (static module graph only). Nightly (`test:ci:full`) remains the complete sweep. Run `npm run test:integration` locally when related coverage might miss a path.
- `@visual` e2e tests are excluded from CI (baselines are local-macOS only); `test:e2e:ci` skips them.

## Gates a PR must clear

- **Diff coverage ≥80% on changed lines** (ADR-014, `scripts/diff-coverage.cjs`, enforcing). CI also sets `DIFF_COVERAGE_STRICT=1` so changed `src/**` files absent from unit lcov fail (not a soft warning). Empty measurement is never treated as 100%.
- `check:repo-coverage` — every repository class needs a test.
- `check:components` — component size limits (500-line files outright, 100-line functions ratcheted; details in `src/renderer/CLAUDE.md`).
- `check:circular` (madge) is **not** wired into CI or a git hook — run it locally when you touch imports.
- Stryker `mutation:diff` on changed dedup/IPC/normalization files — **enforcing** via `MUTATION_ENFORCE=1` (QA-02).
- Coverage thresholds are per-glob only (`src/utils/**`, `src/electron/oauth/**`) and CI-only — global thresholds are intentionally off because better-sqlite3/electron are globally mocked.

## Helpers (real paths — older skills cite fabricated ones)

- `TestDatabase` / `createTestDatabase()` / `setupTestDatabase()` → `tests/helpers/test-database.ts` (`db.instance` = raw better-sqlite3 handle). ⚠️ Beware the smaller twin `tests/helpers/testDatabase.ts` — different helper. `@tests/setup/test-utilities` does NOT exist.
- React render helpers → `src/utils/test-utils.tsx` (`render` = customRender + `@testing-library/react` re-exports) or `src/renderer/src/test-utils/render.tsx`. `@tests/helpers/renderWithProviders` does NOT exist.
- New translation keys must be added to the i18n mock in `tests/setup/vitest.setup.ts`.

## Running

```bash
npm run test:dev            # fast local (`vitest run`, no coverage)
npx vitest run <path>       # single file
npm test -- -t "name"       # single test by name
npm run test:integration    # full suite (PR CI runs only the related subset)
npm run test:e2e            # Playwright (tests/e2e/, tests/e2e-extension/)
```

Conventions: backend test data `snake_case`, frontend `camelCase`; environment directive comments (`// @vitest-environment happy-dom`) where a file needs to override; assert on actual values, not `toBeTruthy()`.
