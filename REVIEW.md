# REVIEW.md — Code Review Checklist

The project-specific review checklist. Used by the `/code-review` command, human reviewers, and CI reviewers (CodeRabbit/Sonar prompts). Each item names its enforcement: **(CI)** = a gate will catch it, **(manual)** = only a reviewer will.

## 1. Conventions

- [ ] Backend (`src/services/`, `src/repositories/`, `src/database/`, `src/electron/`) uses `snake_case`; frontend (`src/renderer/`) uses `camelCase`; the preload layer transforms between them (manual — a mismatch is silently dropped at runtime)
- [ ] User-facing text says **PersonalFLOW** (capital FLOW) (manual)
- [ ] Functions with >4 params use an options object (CI — ESLint `max-params`)
- [ ] Type-only imports use `import type` (CI — ESLint)
- [ ] Renderer crypto via `globalThis.crypto.randomUUID()` (manual)

## 2. Knowledge Graph correctness

- [ ] Every mutation path that bypasses `dataService.query` (merge, undo, importers, plugins) emits `{ entity_type, operation, entity_ids }` through the injected `GraphChangePort` (AD-28; plugins via `PluginContext.graphChangePort`) — never a direct `broadcastKgChange()` / `sendToRenderer('kg:change')` (CI: `check:graph-change-ratchet`; manual — stale live views otherwise)
- [ ] Soft delete only: `is_current` + `valid_to`; never hard-delete entities/relations (manual)
- [ ] `ServiceResult.data` guarded with `|| !data` — it is not a discriminated union (manual)
- [ ] No hardcoded entity-type strings; use constants/types (manual)

## 3. IPC

- [ ] New handler completed the **5-step ritual** (contract → handler → `registerAndLog` → BOTH preload registrations → handler-count test) — see `src/electron/CLAUDE.md` (partial CI — `scripts/validate-ipc-contracts.cjs` + registration test)
- [ ] Channel name uses the real prefix: `kg:entity/relation/search/workflow/settings/system:*` but `duplicate:*`, `merge:*`, `gmail:*`, `linkedin:*`, `kg:linkedin-tab:*` (manual)
- [ ] Zod validation at the handler boundary; handlers thin, logic in services (manual)

## 4. Gates this PR will hit

- [ ] Diff coverage ≥80% on changed lines (CI — enforcing, ADR-014)
- [ ] No new ESLint suppressions; run `npm run lint:prune` when touching suppressed files — two suppression files exist (CI — `--pass-on-unpruned-suppressions`)
- [ ] New repository class ships with a test (CI — `check:repo-coverage`)
- [ ] Component within size limits (CI — `check:components`); no new import cycles (CI — `check:circular`)

## 5. Tests

- [ ] Test file lands in the right vitest project — integration `.ts` → `node-db` (real SQLite), `.tsx` → `happy-dom`; see `tests/CLAUDE.md` (manual)
- [ ] **Integration related gate** — the "Integration (related)" check runs the related SQLite subset and **blocks** the PR on failure (QA-01). Full suite is still nightly. Dedup _unit_ scoring / GoldenRecordBuilder suites under `tests/unit/.../deduplication/**` also gate via `test:ci:unit`. For deep SQLite pipeline changes also run `npm run test:integration` locally when related graph coverage might miss a path.
- [ ] Assertions on actual values, not `toBeTruthy()`; new i18n keys added to `tests/setup/vitest.setup.ts` mock (manual)
- [ ] Test isn't a mock-echo (asserting the mock returns what the mock was told to return) (manual)

## 6. React & accessibility

- [ ] Stable keys (`item.id`), never array indices (manual)
- [ ] `Dialog` includes `DialogDescription` (`sr-only` ok); icon-only buttons have `aria-label`; decorative icons `aria-hidden` (manual)
- [ ] All user-facing strings through `useTranslation()` (manual)
- [ ] Multi-step modals flush data via `handleNext()` — never direct `handleSubmit()` on the last step (manual)
- [ ] No N+1 queries; debounced search inputs; `Promise.all` for independent awaits (manual)

## 7. Security

- [ ] Parameterized SQL only; no `dangerouslySetInnerHTML` without sanitization; no `eval` (manual + Sonar)
- [ ] Untrusted content that reaches an LLM prompt is sanitized (manual)
- [ ] No `nodeIntegration: true` / `contextIsolation: false` (manual)

## 8. Docs hygiene

- [ ] Every repo path cited in changed markdown exists; no counts stated as facts — enumerate ("N files" claims rot) (manual)
- [ ] Anything superseded is marked DEAD/SUPERSEDED, not silently left to mislead (manual)
