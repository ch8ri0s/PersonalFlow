# E2E Test Suite Redesign — Phase 1

**Date:** 2026-04-07
**Status:** Draft — pending user review
**Author:** Claude Code session

## Context and Problem Statement

PersonalFLOW has ~50 legacy E2E tests under `tests/e2e/_legacy/` that do not run. The tests were written against an implicit, shared Electron userData directory (`~/Library/Application Support/Electron/`) that accumulated state across runs and developer sessions. When fixture isolation was added in commit `179fc277` (each test gets a fresh temp userData dir), every legacy test faced an empty database and an unbypassable welcome screen, exposing that the suite was never actually self-contained — it was relying on accidental shared state that had existed on every developer's machine for months.

Running the legacy suite against isolated databases is not a path forward. The suite needs to be rebuilt from scratch on an infrastructure that makes isolation, seeding, and readability first-class concerns.

This spec defines the architecture for that rebuild. It does **not** attempt to preserve legacy tests one-for-one. Instead, the legacy filenames were scanned for a coverage checklist (what the old suite *intended* to cover), and the new suite covers a focused subset of that intent across three tiers.

## Goals

1. Rebuild the E2E suite on isolated, deterministic infrastructure that cannot leak state between tests, workers, or developer machines.
2. Support three runtime tiers — smoke / critical / regression — selectable via tags, with appropriate data-seeding strategies per tier.
3. Make writing a new test a matter of picking a scenario, calling page objects, and asserting on UI + DB. No per-test plumbing.
4. Exercise PersonalFLOW's critical user workflows with deterministic seeded data that goes through the real IPC code path (no backdoors, no raw SQL seeding).
5. Deliver 25 working tests in phase 1 covering the most important workflows, with infrastructure that supports growth to 60+ tests without redesign.

## Non-Goals

1. Porting legacy tests one-for-one. Legacy code under `tests/e2e/_legacy/` will be deleted once phase 1 lands.
2. Phase 1 does **not** cover: Apple Contacts integration, Gmail OAuth flows, bulk CSV import, AI/intelligence workflows, large-network performance tests, consent management, meetings. All deferred to phase 2.
3. Cross-browser testing. Electron runs on Chromium only by design.
4. Visual regression beyond the existing `graph-visual-e2e` test. Pixel-perfect diffs are out of scope.
5. Performance benchmarks. Stopwatch timings for KG queries are unit/integration concerns.

## Architecture Overview

Four interlocking pieces:

1. **Single `app` fixture with declarative scenario selection.** Tests declare their data needs via `test.use({ scenario: 'minimal' })` or `test.use({ scenario: 'duplicates', resetBetweenTests: true })`. The default (no `test.use`) is an empty database. No separate fixture variants — one `app` fixture handles all three cases.
2. **Scenario builders** — TypeScript factory functions that populate the database via real IPC. Phase 1 ships `empty`, `minimal`, `duplicates`.
3. **Seed loader + reset channel** — runtime infrastructure that takes a scenario builder, calls it through `window.kg.*` IPC, and exposes a test-only `kg:test:reset` channel (gated by `TESTING=true`) for fast cross-test DB cleanup.
4. **Page Object Model layer** — `tests/e2e/pages/*.ts` encapsulating selectors and actions for each view. Tests never touch raw `page.locator()`.

Tests are written against page objects and scenario handles. Assertions cover both UI (user-visible state) and database (backend invariants like soft-delete flags and FTS index state), reusing existing read IPC channels.

## Runtime Tiers and Tagging

Every test declares a tier via Playwright test tag. CI selects tiers with `--grep`:

| Tier          | Tag           | When it runs    | Target runtime | Test count (phase 1) |
| ------------- | ------------- | --------------- | -------------- | -------------------- |
| Smoke         | `@smoke`      | Every PR        | < 3 min        | 5                    |
| Critical path | `@critical`   | dev merges      | < 10 min       | 12                   |
| Regression    | `@regression` | Nightly         | < 30 min       | 8                    |

Tags are set on `test.describe` or individual `test()` calls. A test can carry multiple tags (e.g., a smoke test is also critical). `@smoke` tests must be read-only and must complete in under 10 seconds each.

CI invocation examples:
```bash
npx playwright test --grep @smoke                  # PR checks
npx playwright test --grep "@smoke|@critical"      # dev merge
npx playwright test --grep "@regression"           # nightly
```

## Isolation Model

Playwright workers are configured to run E2E tests in parallel. Each worker runs its own Electron instance that lives for the worker's entire batch of tests.

- **Per-worker:** one Electron process, one isolated temp userData directory, one DB file. The temp directory is created in `fixtures/electron-app.fixture.ts` via `fs.mkdtempSync()` and removed on worker teardown. This behavior is already in place as of commit `179fc277`.
- **Per-test:** the DB is reset and re-seeded if (and only if) the test's describe block opted into `resetBetweenTests: true`. Read-only tests skip the reset and share the seeded state set up in `beforeAll`.
- **Worker cap:** 4 workers locally, 2 in CI. Electron is heavy and eight parallel Electron instances on a laptop degrade reliability. Configured in `playwright.config.ts`.

Two isolation patterns at the test-file level, explicitly marked:

```typescript
// Pattern A — read-only, shared describe state
test.describe('search @critical', () => {
  test.use({ scenario: 'minimal' });
  // Seeded once in beforeAll. Tests are parallel-safe within the describe.

  test('finds by name', async ({ app }) => { /* reads only */ });
  test('finds by email', async ({ app }) => { /* reads only */ });
});

// Pattern B — mutation, per-test reset
test.describe.serial('contact crud @critical', () => {
  test.use({ scenario: 'minimal', resetBetweenTests: true });
  // DB is reset and re-seeded before each test. Tests must run in order.

  test('creates contact', async ({ app }) => { /* mutates */ });
  test('updates contact', async ({ app }) => { /* mutates */ });
  test('deletes contact', async ({ app }) => { /* mutates */ });
});
```

The `resetBetweenTests` option is implemented as a Playwright `test.use()` fixture parameter that the `app` fixture inspects in its `beforeEach`.

## Seed Loader and Test-Only IPC

### Test-only IPC channel

A new channel `kg:test:reset` is registered only when `process.env.TESTING === 'true'`. Its handler wipes every row from `entities`, `relations`, and `observations` in a single transaction, then rebuilds the FTS index. This is the only test-only IPC channel added — all other seeding and assertion paths reuse production channels.

Registration lives in `src/electron/handlers/migrated/testHandlers.ts`, guarded by the same `TESTING` env check `windowManager.ts` now uses for HTML and preload path resolution. The handler is registered in the normal handler factory list, conditionally.

**Why a test-only channel is acceptable here:** the alternative is "reset = delete entities one at a time through real handlers," which is 10-50x slower. The channel has no renderer UI surface (only `window.kg.test?.reset()` exposed via preload, also gated by `TESTING`) and cannot be invoked from production builds because `TESTING` is never set in packaged builds.

### Seed loader

`tests/e2e/fixtures/seed-loader.ts` exports:

```typescript
export interface EntityHandle {
  id: string;      // stable — use this for lookups after mutation
  name: string;    // snapshot at seed time
  type: 'Contact' | 'Company' | 'User';
}

export interface SeedApi {
  company(input: CompanyInput): Promise<EntityHandle>;
  contact(input: ContactInput): Promise<EntityHandle>;
  relation(from: EntityHandle, to: EntityHandle, type: RelationType): Promise<void>;
}

export type ScenarioBuilder<THandles = unknown> =
  (seed: SeedApi) => Promise<THandles>;

export async function runScenario<THandles>(
  page: Page,
  builder: ScenarioBuilder<THandles>
): Promise<THandles>;
```

`runScenario()` injects a `SeedApi` implementation that invokes `window.kg.entity.create()` and `window.kg.relation.create()` over the preload bridge. The builder's return value (the handle map) is serialized back through `page.evaluate()` and returned to the test.

**No SQL is written directly by tests.** Seed paths go through the same entity service, validators, FTS indexer, and relation cascade as production writes. This is the single biggest reliability win over the legacy suite — migrations that add NOT NULL columns surface as loud errors in the seed loader, not as mysterious stale-DB corruption weeks later.

### Scenario files

Phase 1 ships three scenarios:

- `tests/e2e/fixtures/data/empty.ts` — the default. No-op builder. Returns `{}`.
- `tests/e2e/fixtures/data/minimal.ts` — 20 contacts, 5 companies, ~15 relations. One contact (Alice Chen) has a complete profile (phone, email, address, notes). Rest are sparse. Deterministic names across Latin + non-Latin scripts to catch i18n issues.
- `tests/e2e/fixtures/data/duplicates.ts` — imports `minimal` and layers on 4 duplicate clusters of varying hardness: exact email match, fuzzy name typo, transposed letters, Gmail dot-normalization edge case.

Deferred to phase 2 (only built when their first test is written): `merge-conflicts`, `large-network`, `import-ready`.

### Handle resolution in tests

Each scenario builder returns a typed handle map. Tests receive it as the `scenario` fixture:

```typescript
test.describe('contact detail @critical', () => {
  test.use({ scenario: 'minimal' });

  test('shows profile', async ({ app, scenario }) => {
    await app.contactList.openContact(scenario.contacts.alice);
    await expect(app.contactDetail.phone).toHaveText('+1-555-0001');
  });
});
```

Handles are `{ id, name, type }` snapshots. They are the primary way tests reference seeded entities. For ad-hoc lookups (contacts the scenario doesn't track individually), `app.findByName(name)` wraps the existing `kg:search:query` channel.

**Stale handle warning:** handles are snapshots from seed time. If a test mutates an entity (renames Alice to Alicia), the handle's `name` becomes stale. Tests should re-fetch via `app.findByName()` after mutation, or use the handle's `id` which is stable. This is a documentation concern captured in `tests/e2e/README.md`.

## Page Object Model

Page objects live under `tests/e2e/pages/`. Each corresponds to a view and exposes selectors + actions:

```
tests/e2e/pages/
  AppShell.ts            # sidebar nav, toasts, top bar
  ContactList.ts         # list view + filters + search
  ContactDetail.ts       # contact detail page
  ContactModal.ts        # create/edit modal
  CompanyList.ts
  CompanyDetail.ts
  DedupView.ts           # dedup queue + merge modal
  GraphView.ts           # interactive graph
  SettingsPage.ts        # settings shell + sub-pages
  WelcomeFlow.ts         # first-run welcome screen (one test only)
```

Rules for page objects:

1. **No raw selectors in tests.** Every `page.locator()` lives in a page object. Tests that need a new selector must add it to the appropriate page object.
2. **Methods wait for stability.** `contactModal.save()` returns when the modal has closed, not when the click fired. Tests never add `waitForSelector` calls.
3. **Selectors prefer `data-testid`.** Fall back to role/text selectors when no testid exists, and note the gap as a follow-up.
4. **Page objects take a `Page` in their constructor** and are instantiated once per fixture, cached on the `app` object: `app.contactList`, `app.contactModal`, etc.

The `AppShell` page object exposes high-level navigation: `await app.shell.goToContacts()`, `await app.shell.goToDedup()`. Tests should navigate via the shell, not by manipulating URLs directly.

## Assertion Strategy

Tests assert on two surfaces:

1. **UI (primary).** What the user sees. Default for every test.
   ```typescript
   await expect(app.contactList.getByText('Jane Doe')).toBeVisible();
   ```

2. **DB (secondary).** Backend invariants that the UI does not expose. Used sparingly for things like soft-delete flags, `valid_from`/`valid_to` timestamps, FTS index state, relation cascade behavior.
   ```typescript
   const record = await app.db.findById(jane.id);
   expect(record.properties.is_current).toBe(0);
   expect(record.properties.valid_to).not.toBeNull();
   ```

The `app.db` helper wraps existing read channels (`kg:entity:get`, `kg:search:query`). No new test-only read channels are added.

**Rule:** if a test has only DB assertions and no UI assertions, it should be a unit or integration test, not E2E. E2E tests must exercise the user-visible surface.

## Phase 1 Test Roster

25 tests. Each listed with tier, scenario, and mutation flag.

### `@smoke` — 5 tests, target < 3 min

| #   | Test                              | Scenario | Mutates? | Notes                                                    |
| --- | --------------------------------- | -------- | -------- | -------------------------------------------------------- |
| 1   | App boots and renders sidebar     | empty    | no       | Full stack smoke. No bypass.                             |
| 2   | Welcome screen shows on first run | empty    | no       | Only test that does NOT bypass onboarding.               |
| 3   | Contact list renders seeded data  | minimal  | no       | KG read + list rendering.                                |
| 4   | Command palette opens and searches| minimal  | no       | FTS + command palette + keyboard shortcut.               |
| 5   | Settings page loads               | minimal  | no       | Navigation + settings shell.                             |

### `@critical` — 12 tests, target < 10 min

| #   | Test                                        | Scenario   | Mutates? | Notes                                                         |
| --- | ------------------------------------------- | ---------- | -------- | ------------------------------------------------------------- |
| 6   | Create contact via multi-step modal         | minimal    | yes      | Full modal flow. Asserts entity shape + FTS indexed.          |
| 7   | Edit contact inline                         | minimal    | yes      | Click-to-edit, save, `updated_at` changed.                    |
| 8   | Soft-delete contact with undo               | minimal    | yes      | Delete, verify hidden, `is_current=0`, undo, verify restored. |
| 9   | Search by name finds seeded contact         | minimal    | no       |                                                               |
| 10  | Search by email finds seeded contact        | minimal    | no       |                                                               |
| 11  | Contact detail shows complete profile       | minimal    | no       | Uses Alice Chen (the fully populated contact).                |
| 12  | Contact detail shows related entities       | minimal    | no       | Alice → Acme via WORKS_AT.                                    |
| 13  | Create company via modal                    | minimal    | yes      | Company modal + DB assertion.                                 |
| 14  | Company detail shows employees              | minimal    | no       | Reverse WORKS_AT lookup on Acme.                              |
| 15  | Dedup detects all 4 clusters                | duplicates | no       | DB + UI assertion on suggestions list.                        |
| 16  | Merge two duplicate contacts                | duplicates | yes      | Winner kept, loser merged, relations reattached, history.    |
| 17  | Graph view renders seeded network           | minimal    | no       | Canvas bounded assertions, node count, no crash.              |

### `@regression` — 8 tests, target < 30 min

| #   | Test                                           | Scenario         | Mutates? | Notes                                                       |
| --- | ---------------------------------------------- | ---------------- | -------- | ----------------------------------------------------------- |
| 18  | Contact with all field types                   | empty + inline   | yes      | Phones, emails, addresses, notes, tags — each renders.      |
| 19  | Search with zero results                       | minimal          | no       | Empty state UI.                                             |
| 20  | Creating a duplicate contact triggers warning  | minimal + inline | yes      | Dedup warning during create, not via the dedup queue.       |
| 21  | Merge conflict field selection                 | duplicates       | yes      | Field-by-field "which side wins" in merge modal.            |
| 22  | Soft-delete cascades relations                 | minimal          | yes      | Delete contact, verify related relations soft-deleted too.  |
| 23  | Toggle theme persists across reload            | minimal          | yes      | DB assertion on settings entity + reload + UI assertion.    |
| 24  | Privacy: delete all data                       | minimal          | yes      | Destructive. Runs in its own worker to isolate blast radius.|
| 25  | Accessibility audit on list + detail           | minimal          | no       | Uses existing `@axe-core/playwright` helper.                |

## File Layout

```
tests/e2e/
  fixtures/
    electron-app.fixture.ts       # EXTEND: add seededApp/scenarioApp variants, reset support
    seed-loader.ts                # NEW: SeedApi + runScenario()
    data/
      empty.ts                    # NEW: no-op scenario
      minimal.ts                  # NEW: 20 contacts + 5 companies + relations
      duplicates.ts               # NEW: minimal + 4 dup clusters
  pages/                          # NEW DIRECTORY: all page objects
    AppShell.ts
    ContactList.ts
    ContactDetail.ts
    ContactModal.ts
    CompanyList.ts
    CompanyDetail.ts
    DedupView.ts
    GraphView.ts
    SettingsPage.ts
    WelcomeFlow.ts
  specs/                          # NEW DIRECTORY: all phase 1 tests
    smoke/
      app-boot.spec.ts
      welcome-first-run.spec.ts
      contact-list-renders.spec.ts
      command-palette-search.spec.ts
      settings-loads.spec.ts
    critical/
      contact-create.spec.ts
      contact-edit.spec.ts
      contact-delete.spec.ts
      contact-search.spec.ts
      contact-detail.spec.ts
      company-create.spec.ts
      company-detail.spec.ts
      dedup-detection.spec.ts
      dedup-merge.spec.ts
      graph-render.spec.ts
    regression/
      contact-all-fields.spec.ts
      search-zero-results.spec.ts
      dedup-on-create.spec.ts
      merge-conflict-selection.spec.ts
      soft-delete-cascade.spec.ts
      settings-theme.spec.ts
      privacy-delete-all.spec.ts
      accessibility.spec.ts
  helpers/                        # EXISTING: log capture, console monitor, a11y
    a11y-checker.ts
    console-monitor.ts
    log-capture.ts
    network-monitor.ts
  README.md                       # NEW: how to write E2E tests
  _legacy/                        # DELETE in final commit
src/electron/handlers/migrated/
  testHandlers.ts                 # NEW: kg:test:reset channel, TESTING-gated
src/main/preload.ts               # EXTEND: expose window.kg.test.reset() when TESTING=true
```

`tests/e2e/_legacy/` is deleted in the final commit after all 25 new tests pass. No gradual deprecation — legacy tests are already non-running and provide no value at this point.

## Playwright Configuration

`playwright.config.ts` changes:

- `workers`: 4 local, 2 in CI.
- `retries`: 0 local, 1 in CI (flakiness visible to developers, tolerated in CI).
- `timeout`: 60_000 per test (up from default 30_000 — seeding + bypass eats 10-15s).
- `projects`: single project `electron`. No cross-browser variants.
- `reporter`: `html` local, `line` + `html` in CI.
- `testDir`: `tests/e2e/specs` (narrows from current default).

## Risks and Mitigations

1. **Seeding through IPC is slower than raw SQL.** Per-test seeding costs ~2-4s. Mitigation: describe-level seeding for read-only tests (the default for `@smoke` and most `@critical`) amortizes the cost across multiple tests. Mutation tests pay the cost per-test but are a minority.

2. **`kg:test:reset` is test-only code in production source.** Mitigation: the channel is registered only when `process.env.TESTING === 'true'`, which is never set in packaged builds. The preload bridge exposes `window.kg.test` only when `TESTING` is set. This matches how `ELECTRON_USER_DATA` is already handled.

3. **Page objects drift from selectors.** Mitigation: selectors prefer `data-testid` attributes. Any test that can't find a stable selector adds a follow-up to `tests/e2e/README.md` under "missing testids."

4. **Worker-scoped Electron may leak state between describes within a worker.** Mitigation: between describes, the fixture calls `reset()` + navigates to `#/` via the shell. Between workers, each gets its own userData and the problem doesn't exist.

5. **Flakiness from asynchronous UI updates.** Mitigation: page object methods always `await` until the UI reaches a stable state before returning. Tests never write bare `waitForTimeout()`.

6. **The `minimal` scenario's specific shape may not fit a test's needs.** Mitigation: inline helpers (`app.seed.contact(...)`) are available on every fixture so tests can layer additions on top of `minimal`. New standalone scenarios are a follow-up, not a blocker.

## Out of Scope for Phase 1 (deferred to phase 2)

Captured for future reference:

- Apple Contacts import/sync/dedup/permission workflows
- Gmail OAuth and email-based entity extraction
- Bulk CSV import (valid, malformed, partial, large)
- AI / Intelligence / suggestion workflows
- Large-network performance (Faker-based scenario)
- Consent management and GDPR flows
- Meetings feature (status unclear — verify before scoping)
- Contact enhancement workflow
- Company enrichment workflow
- Relationship network stress tests

Each deferred area should be scoped as a separate brainstorming session before implementation.

## Success Criteria

Phase 1 is complete when:

1. All 25 tests in the roster pass reliably (3 consecutive runs, no flakes) locally and in CI.
2. `npm run test:e2e:smoke` completes in under 3 minutes on a developer laptop.
3. `npm run test:e2e:critical` (smoke + critical) completes in under 10 minutes locally.
4. `tests/e2e/_legacy/` is deleted from the repository.
5. `tests/e2e/README.md` documents: how to pick a scenario, how to write a page object, how to write a test in each tier, how the reset mechanism works, and where to add new scenarios.
6. `npm run lint` and `npm run typecheck` are clean on all new files.

## Open Questions for User Review

None identified in the design phase. The design was walked through 8 decision points with the user, all answered. This document is the final synthesis.

---

## ⚠️ POST-WRITE WARNING — DO NOT BUILD A PLAN ON THIS SPEC AS-IS

**Added 2026-04-07, after the spec was committed.**

During the recon phase that was supposed to feed the implementation plan,
a critical assumption baked into this spec was discovered to be wrong:

**`tests/e2e/` already contains a complete, organized E2E suite outside
`_legacy/`** — including ~9 page objects (`BasePage`, `ContactsListPage`,
`ContactDetailPage`, `ContactModal`, `CompaniesListPage`, `CompanyDetailPage`,
`DuplicatesPage`, `SettingsPage`, `SidebarPage`), ~50 spec files organized
by feature (`contacts/`, `companies/`, `duplicates/`, `settings/`,
`accessibility/`, `i18n/`, `navigation/`, `search/`, `smoke/`, `visual/`,
`workflows/`), and a `helpers/seed-data.ts` file that may already implement
seeding. None of this was known when the brainstorming questions were asked
and answered.

The spec's premise — "rebuild from scratch, create a new pages/ directory,
write new specs, delete _legacy/" — describes work for a directory layout
that already exists. The roster of 25 tests overlaps heavily with files
already in the repo. Building a plan to "create" these files would
duplicate or destroy real existing code.

**What is still valid in this spec (independent of the existing-suite issue):**

- The runtime tier model (`@smoke` / `@critical` / `@regression`) is sound
  and may already be partially implemented (`tests/e2e/smoke/*.smoke.ts`
  exists).
- The dual-surface assertion strategy (UI + DB) is sound.
- The seeding payload shape — `kg:workflow:createContact` accepting
  `emails`/`phones` arrays in one call — is verified against the real IPC
  schemas (see `.scratch/2026-04-07-e2e-recon-notes.md` for details).
- Relation types are **lowercase** (`works_at`, `has_email`), not
  uppercase as written in the spec body.
- The fixture isolation work in commit `179fc277` is independent of the
  test suite design and remains correct.
- The encryption hardening + release workflow fix in commit `fa51d924` is
  independent of all of this and remains correct.

**What needs to happen before this spec is used as input to a plan:**

1. Read `tests/e2e/helpers/seed-data.ts` to see whether seeding is already
   implemented. If it is, the seeding sections of this spec become "audit
   and align with" rather than "design from scratch."
2. Read `tests/e2e/pages/BasePage.ts` and at least one existing page object
   to understand the conventions in use. The page object section of this
   spec must conform to (or replace) those conventions, not invent
   parallel ones.
3. Run `npm run test:e2e -- --list` to see what Playwright actually
   discovers in the existing files.
4. Run one existing smoke test against the now-isolated fixture
   (`179fc277`) to see whether the existing suite passes, fails, or skips.
   The data point we never got tonight.
5. Based on the above, **rewrite or retract this spec.** The most likely
   outcome is a much smaller spec titled "Fix and complete the existing
   E2E suite" that focuses on the gaps rather than a full rebuild.

**Do not invoke `superpowers:writing-plans` against this spec until the
above is done.** A plan built on this premise will create files that
already exist and miss the work that actually needs doing.

The full recon findings — including the existing file inventory, IPC
seeding shapes, and a prioritized reading list for next session — are at
`.scratch/2026-04-07-e2e-recon-notes.md` (gitignored, intentionally not
committed because it's session scratch).
