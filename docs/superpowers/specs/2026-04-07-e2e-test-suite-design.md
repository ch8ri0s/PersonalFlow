# E2E Test Suite — Fix and Complete the Existing Suite

**Date:** 2026-04-07
**Status:** Rewritten after recon (supersedes the original "rebuild from scratch" draft)
**Author:** Claude Code session

## History

The first version of this spec (committed `36c4b9c9`, warned in `12721cc1`)
was written on the assumption that `tests/e2e/` had been emptied except for
a `_legacy/` directory, and that a full rebuild from scratch was required.

That assumption was wrong. `tests/e2e/` already contains:

- **159 tests across 38 spec files** (verified via `npm run test:e2e -- --list`)
- **9 page objects** under `tests/e2e/pages/` (`BasePage`, `ContactsListPage`,
  `ContactDetailPage`, `ContactModal`, `CompaniesListPage`, `CompanyDetailPage`,
  `DuplicatesPage`, `SettingsPage`, `SidebarPage`)
- **Tier organization already in place**: `smoke/*.smoke.ts`, plus
  feature-grouped specs tagged `@regression @<area>`
- **`helpers/seed-data.ts`** with deterministic constants (10 contacts,
  3 companies, 2 duplicate pairs, boundary values)

**Validating data point:** With the fixture isolation from commit `179fc277`
plus the native module rebuild for the Electron ABI, all **5 smoke tests in
`smoke/app-launch.smoke.ts` pass in 14.4s**. The infrastructure works.

The work is therefore not to build, but to **triage, repair gaps, and
complete what's missing**.

## Goals

1. Get the existing 159-test suite to a known-green baseline by tier
   (smoke first, then critical-equivalent, then regression).
2. Fill the seeding gap: `helpers/seed-data.ts` ships data shapes but no
   IPC seeding helper. Tests that need pre-loaded data currently have no
   shared way to populate it.
3. Document the tier model that's already implicit in the file naming
   conventions, and make it selectable via Playwright `--grep`.
4. Identify and either fix or quarantine tests that depended on the old
   shared-userData-dir state (the tests written before commit `179fc277`).
5. Preserve all work that's already correct. Do not delete or rewrite a
   test until it has been run against the isolated fixture and observed
   to fail for a reason that justifies replacement.

## Non-Goals

1. Designing a new POM hierarchy. The existing one is the baseline.
2. Renaming, restructuring, or "modernizing" file layout for its own sake.
3. Adding tests for areas that have zero existing coverage in phase 1
   (Apple Contacts, Gmail OAuth, AI workflows). Defer until the existing
   159 are stable.
4. Visual regression beyond what `visual/*.spec.ts` already covers.

## What Already Exists (Inventory)

Verified via `npm run test:e2e -- --list` on 2026-04-07:

| Area              | Files | Tests | Tag pattern             |
| ----------------- | ----- | ----- | ----------------------- |
| `smoke/`          | 3     | 8     | `@smoke`                |
| `contacts/`       | ~     | ~     | `@regression @contact`  |
| `duplicates/`     | 3     | 12    | `@regression @duplicates` |
| `i18n/`           | 2     | 8     | `@regression @i18n`     |
| `navigation/`     | 3     | 14    | `@regression @navigation` |
| `search/`         | 2     | 11    | `@regression @search`   |
| `settings/`       | 3     | 13    | `@regression @settings` |
| `visual/`         | 3     | 12    | `@regression @visual`   |
| `workflows/`      | 4     | 12    | `@regression @workflows` |
| **Total**         | **38**| **159** |                        |

Notably absent from the existing taxonomy: a `@critical` tier between
`@smoke` and `@regression`. The original spec proposed one; whether to
introduce it depends on whether the regression suite can run in under
~10 minutes as-is. Defer the decision until baseline timing is measured.

## Strategy: Triage in Three Passes

### Pass 1 — Smoke baseline (1 batch)

**Scope:** `tests/e2e/smoke/*.smoke.ts` (8 tests in 3 files)
**Status:** `app-launch.smoke.ts` (5 tests) confirmed green on 2026-04-07.
**Remaining:** `contact-crud.smoke.ts` (1 test), `navigation.smoke.ts` (2 tests).

**Action:** Run the full smoke tier. Any failure here is a P0 fixture or
infrastructure bug, not a test bug — fix immediately. Smoke must be 8/8
green before any other pass starts.

### Pass 2 — Regression triage (per-area batches)

**Scope:** All `@regression`-tagged tests, run **one area at a time** in
the order below (lowest infrastructure risk first):

1. `navigation/` — pure UI, no DB writes. Validates routing + sidebar.
2. `i18n/` — assertions on i18n violations and locale switching.
3. `settings/` — settings panel UI, minimal DB writes.
4. `search/` — needs seeded data. **First area that will surface the
   seeding gap.**
5. `contacts/` — CRUD + validation + search. Heaviest seeding need.
6. `duplicates/` — needs `SEED_DUPLICATE_PAIRS` loaded.
7. `workflows/` — end-to-end flows including `contact-lifecycle`,
   `bulk-operations`, `import`, `onboarding`.
8. `visual/` — screenshots may need regenerated baselines after the
   fixture changes.

For each area: run, classify failures into one of four buckets, then act:

| Bucket             | Symptom                                            | Action                                          |
| ------------------ | -------------------------------------------------- | ----------------------------------------------- |
| **Pass**           | Test green                                         | Mark area complete, move on                     |
| **Seeding gap**    | "0 contacts found", empty list, no duplicates      | Build the seeder once, then re-run all in area  |
| **Stale selector** | Element not found, testid changed                  | Update selector in the page object              |
| **Stale assertion**| UI behavior changed, assertion outdated            | Update assertion *only* if the new behavior is correct; otherwise file a bug |

Do **not** patch tests blindly to make them pass. A failing test that
catches a real regression is worth more than a green test that asserts
nothing.

### Pass 3 — Tier formalization

After passes 1 and 2, with the suite green:

1. Measure total regression runtime.
2. If under ~10 min: regression *is* the critical tier; no `@critical`
   needed.
3. If over ~10 min: introduce `@critical` by re-tagging the most
   load-bearing tests (contact CRUD, contact lifecycle, duplicate detect,
   search basic flow, settings persistence). Aim for ~12-15 critical tests.
4. Document the tier strategy in `tests/e2e/README.md` (create if absent).

## The Seeding Gap

`helpers/seed-data.ts` exports data constants but **no function that
inserts them**. Phase 2 of the original spec called this out, but with
real specs depending on it (anything in `search/`, `duplicates/`,
`workflows/contact-lifecycle.spec.ts`) the gap will surface in pass 2.

### Required: `helpers/seeders.ts`

A small new file (or addition to `helpers/seed-data.ts`) exposing:

```ts
// Seeds via real IPC — no SQL backdoors. Returns the entity IDs of
// created records so tests can assert against them.
export async function seedMinimal(window: Page): Promise<{
  contactIds: string[];
  companyIds: string[];
}>;

export async function seedDuplicates(window: Page): Promise<{
  contactIds: string[];
  duplicatePairIds: Array<[string, string]>;
}>;

// Test-only: clears the DB without restarting the app. Calls a
// gated `kg:test:reset` IPC channel that only registers when
// TESTING=true. The channel must NOT exist in production builds.
export async function resetDatabase(window: Page): Promise<void>;
```

### IPC schemas verified during recon

- `kg:workflow:createContact` accepts `emails: string[]` and
  `phones: string[]` arrays in a single call (no separate `kg:relation:create`
  per email/phone needed).
- Relation types are **lowercase**: `works_at`, `has_email`, `has_phone`,
  `knows`, `married_to`. Any spec or seeder using uppercase will fail
  silently (relation insert succeeds, but queries filtering by type miss).

### `kg:test:reset` channel — does it exist?

**Unknown.** Recon did not verify whether a test-reset IPC handler is
registered. Pass 2 will surface the answer:

- If it exists: use it from `seedMinimal`/`seedDuplicates` to ensure
  determinism between sub-tests within a file.
- If it does not: the simplest fix is to rely on per-test fixture
  isolation (each `app` fixture launch already gets a fresh `userData`
  dir), which is slower but already implemented and known-correct.

Decision deferred to pass 2 based on observed runtime cost.

## Architecture (Already in Place — Documenting)

### Fixture isolation (commit `179fc277`)

`tests/e2e/fixtures/electron-app.fixture.ts` creates an isolated
`userData` directory per Electron launch via `fs.mkdtempSync`, sets
`ELECTRON_USER_DATA` so the main process picks it up, disables encryption
(`DATABASE_ENCRYPTION=false`), and bypasses onboarding via real IPC
(`window.kg.user.updateOnboarding`) followed by a hard `window.reload()`
(needed because `useOnboarding` caches its status at module level — the
reload is not optional).

### Page Object base (`tests/e2e/pages/BasePage.ts`)

Provides:

- `clickNavLink(route)` — uses `[data-testid="sidebar-{expanded|collapsed}-nav-link-{route}"]`
- `getCurrentRoute()` — parses hash router URL
- `dismissModals()` — Escape-key + dialog hidden wait
- `assertNoI18nViolations()` — calls `helpers/i18n-scanner`
- `waitForLoaded(testId)` — waits for container + loading indicator gone
- `screenshot(name)` — saves to `tests/e2e-reports/screenshots/`

All concrete page objects extend this. **New page objects must
extend `BasePage`** — do not introduce parallel hierarchies.

## Acceptance Criteria

- [ ] Smoke tier: 8/8 tests pass against isolated fixture
- [ ] Regression tier: each of the 9 areas reaches a known state —
      either fully green, or with each red test triaged into the bucket
      table above and tracked
- [ ] `helpers/seeders.ts` (or equivalent) exists and is used by every
      spec that needs pre-loaded data
- [ ] Total regression suite runs to completion (pass or documented
      fail) within ~30 min on a developer laptop
- [ ] Decision recorded on whether to introduce `@critical` tier
- [ ] `tests/e2e/README.md` documents the tier model, how to run each
      tier, and the seeding contract

## Open Questions (Defer Until Pass 2 Surfaces Them)

1. Does `kg:test:reset` exist? → Discover during pass 2.
2. Are visual baselines stale after the fixture changes? → Discover
   during pass 2 area 8.
3. Is the regression suite under or over the 10-minute threshold for
   needing a `@critical` tier? → Measure during pass 3.
4. Are any existing tests written against shared-userData state in a
   way that's unfixable without rewrite? → Bucket them as "rewrite" in
   pass 2 and decide per-test.

## What This Spec Replaces

The previous "build 25 tests from scratch with new POM, scenario fixture,
seed loader, reset channel, and test-only DB module" plan is **retracted**.
The pieces that survive into this rewrite:

- Three-tier runtime model (smoke/critical/regression) — already partially
  implemented as smoke + regression tags
- Dual-surface assertion strategy (UI + DB read-back) — already used in
  some existing specs
- Verified IPC payload shapes (`createContact` arrays, lowercase relation
  types) — informs the seeder design
- The recon findings in `.scratch/2026-04-07-e2e-recon-notes.md`

Everything else from the original spec — the 25-test roster, the new
scenario fixture API, the proposed `kg:test:reset` channel as a *new*
build task — is replaced by "discover what already exists, fix what's
broken, fill what's missing."
