# E2E Test Suite — PersonalFLOW

Playwright + Electron. 159 tests, 38 files, organized by feature area and tagged for tier selection.

## Quick start

```bash
npm run test:e2e:smoke                                   # ~15s, 8 tests
npm run test:e2e:regression                              # all areas, excludes @slow
npm run test:e2e:contact                                 # single area
npx playwright test tests/e2e/contacts/contact-create.spec.ts  # single file
npm run test:e2e:headed                                  # watch the Electron window
npm run test:e2e:debug                                   # step through with the inspector
npm run test:e2e:ui                                      # Playwright UI mode
```

## Tier model

| Tier           | Tag           | Count | Runs              | Target runtime |
| -------------- | ------------- | ----- | ----------------- | -------------- |
| **Smoke**      | `@smoke`      | 8     | Every PR          | < 1 min        |
| **Regression** | `@regression` | 151   | Daily / pre-merge | < 30 min       |
| **Critical**   | `@critical`   | —     | TBD               | —              |

The `@critical` tier is deferred until the regression suite has a measured baseline runtime. If regression runs in under ~10 min, `@critical` is unnecessary. If it runs longer, the highest-value tests (contact CRUD, search basics, duplicate detection, settings persistence, contact lifecycle) get re-tagged. See `docs/superpowers/specs/2026-04-07-e2e-test-suite-design.md` pass 3.

The `@slow` tag is defined (see `test:e2e:regression` script uses `--grep-invert @slow`) but currently unused — reserved for tests that exceed a reasonable per-test budget.

## Area layout

Every regression spec carries a tier tag plus an area tag:

```
tests/e2e/
  smoke/          @smoke                 (app launch, navigation, contact CRUD smoke)
  accessibility/  @regression @a11y      (axe audit, focus management, screen reader)
  contacts/       @regression @contact   (CRUD, search, validation)
  companies/      @regression @company   (CRUD, list, detail)
  duplicates/     @regression @duplicates (detection, merge workflow)
  i18n/           @regression @i18n      (locale switch, translation coverage)
  navigation/     @regression @navigation (routing, sidebar, keyboard)
  search/         @regression @search    (global search, filter, sort)
  settings/       @regression @settings  (tabs, persistence)
  visual/         @regression @visual    (screenshots, responsive layouts)
  workflows/      @regression @workflows (lifecycle, bulk ops, import, onboarding)
```

Specs combine tier + area tags, so `npx playwright test --grep @contact` runs every contact spec regardless of tier, and `--grep "@smoke" --grep "@contact"` intersects them.

## Fixture isolation & seeding contract

Each test launches Electron with a **fresh temp `userData` directory** (see `tests/e2e/fixtures/electron-app.fixture.ts`). That means:

- Every test starts with an **empty database**. No shared state, no ordering dependencies, no pollution between files.
- Onboarding is bypassed via a real IPC call to `window.kg.user.updateOnboarding` followed by a hard `window.reload()` (the reload is not optional — `useOnboarding` caches its status at module level).
- Encryption is disabled for tests (`DATABASE_ENCRYPTION=false`).
- `kg:test:reset` does **not** exist. Per-test fixture isolation is the only reset mechanism. This is a deliberate trade-off — a single fixture launch is ~3s and the added complexity of a test-only IPC reset channel is not justified at the current suite size.

### When a test needs pre-loaded data

Import from `tests/e2e/helpers/seeders.ts` (under construction — see `docs/superpowers/specs/2026-04-07-e2e-test-suite-design.md` "Seeding Gap" section for the design). The helpers seed via **real IPC only** — no raw SQL, no backdoors. Deterministic data shapes live in `tests/e2e/helpers/seed-data.ts` (10 contacts, 3 companies, 2 duplicate pairs, boundary values).

Relation types are **lowercase** — `works_at`, `has_email`, `has_phone`. Uppercase silently breaks queries.

Backend is **snake_case** — `first_name`, `last_name`, `job_title`.

## Page Object Model

All selectors live in page objects, never in spec files. Every page object extends `BasePage` from `tests/e2e/pages/BasePage.ts`.

### `BasePage` methods

- `clickNavLink(route)` — sidebar navigation (`[data-testid="sidebar-nav-link-{route}"]`, the same id in every sidebar state; read the state from the `sidebar` root's `data-state`)
- `getCurrentRoute()` — parses the hash router URL
- `dismissModals()` — presses Escape and waits for any `[role="dialog"]` to hide
- `waitForLoaded(testId)` — waits for the container to exist and any `{testId}-loading` indicator to disappear
- `assertNoI18nViolations()` — scans the current page for raw translation keys via `helpers/i18n-scanner`
- `screenshot(name)` — saves to `tests/e2e-reports/screenshots/`

### Available page objects (`tests/e2e/pages/`)

`BasePage`, `ContactsListPage`, `ContactDetailPage`, `ContactModal`, `CompaniesListPage`, `CompanyDetailPage`, `DuplicatesPage`, `SettingsPage`, `SidebarPage`.

New page objects **must extend `BasePage`** — do not introduce parallel hierarchies.

## Journey registry

`tests/e2e/journeys.yaml` is the canonical list of critical user journeys this suite is expected to cover. Each entry has an `id`, `area`, `priority` (1=critical, 2=important, 3=nice-to-have), ordered `steps`, and a `spec` field pointing at the Playwright spec that covers it (or `null` if unwritten).

The registry is consumed by `/loop e2e-coverage-loop` (see `docs/superpowers/specs/2026-04-20-e2e-coverage-loop-design.md`), which:

- Writes specs for entries with `spec: null` (P1)
- Hardens coverage for renderer files changed in the last 7 days (P2)
- Proposes new entries when routes/modals are added to the app (P3, registry-only PR)
- Drift-checks existing specs (P4)

**When you add a new user-visible feature**, add a registry entry in the same PR. Set `spec: null` — the loop will pick it up and write the spec on its next iteration. Alternatively, write the spec yourself and set `spec:` to its path.

**When you rename or delete a journey**, update the registry in the same PR. Orphan entries (pointing at nonexistent specs) will cause the loop's P4 step to fail.

## Failure triage

When a test fails, classify the failure into one of four buckets before touching code:

| Bucket              | Symptom                                        | Action                                                                                                            |
| ------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Pass**            | Green                                          | Move on                                                                                                           |
| **Seeding gap**     | Empty list, "0 contacts found", missing record | Add a `seeders.ts` call; do NOT insert data via raw SQL                                                           |
| **Stale selector**  | Element not found, testid changed              | Update the selector in the **page object**, not in the spec                                                       |
| **Stale assertion** | UI behavior changed, assertion outdated        | Update the assertion **only if the new behavior is correct**. Otherwise file a bug — the test caught a regression |

**Never patch a test blindly to make it pass.** A red test catching a real regression is worth more than a green test asserting nothing.

## Debugging

```bash
PWDEBUG=1 npx playwright test tests/e2e/smoke/app-launch.smoke.ts
npm run test:e2e:headed
npm run test:e2e:ui
npx playwright show-trace tests/e2e-results/trace.zip
```

Failure artifacts:

- Screenshots → `tests/e2e-reports/screenshots/`
- HTML report → `tests/e2e-reports/html/`
- JSON results → `tests/e2e-reports/results.json`
- JUnit XML → `tests/e2e-reports/junit.xml`
- Trace on first retry → `tests/e2e-results/trace.zip`

Common issues:

- **Native binding error** → the SQLite driver ships a Node-API prebuild that loads under Node and Electron, so there is nothing to rebuild; run `node scripts/verify-native-modules.cjs`, and reinstall with `npm ci` if it fails.
- **Stuck on welcome screen** → `bypassOnboarding` needs a hard reload after the IPC call; verify the fixture still does this.
- **All screens blank** → `isDev` gating in `windowManager.ts` must treat `TESTING=true` as non-dev so Electron loads `dist/index.html` instead of the Vite dev server.

## Visual regression baselines

The `visual/` area asserts against PNG baselines in
`tests/e2e/visual-baselines/`. These files are **not committed** to
the repository because they are machine-sensitive — macOS version,
font rendering, and the exact Electron build all affect the output at
the pixel level, and a baseline taken on one machine can fail on
another without any real UI regression.

**First run on a new machine:**

```bash
npx playwright test tests/e2e/visual/ --update-snapshots
```

This generates the baselines. Re-run without `--update-snapshots` to
verify the assertions pass a second time (they should). Commit the
baselines only if the whole team runs the suite on the same OS +
Electron version; otherwise regenerate locally when needed.

**When the UI intentionally changes:** re-run with
`--update-snapshots`, review the diff in the HTML report, and if the
new baselines are correct, decide whether to commit based on the same
stability caveat.

## Playwright config highlights

From `playwright.config.ts`:

- Per-test timeout: 60s. Per-expect timeout: 10s.
- **Single worker, sequential execution** — Electron cannot be parallelized.
- 2x retry on CI only.
- Visual regression: 10% pixel tolerance, 1% max diff. Baselines in `tests/e2e/visual-baselines/`.
- Test match: `**/*.spec.ts` and `**/*.smoke.ts`. Ignore: `_legacy/**`.
- Reporters: HTML, JSON, JUnit, console.

## References

- Design spec: `docs/superpowers/specs/2026-04-07-e2e-test-suite-design.md`
- Fixture: `tests/e2e/fixtures/electron-app.fixture.ts`
- Seed constants: `tests/e2e/helpers/seed-data.ts`
- Base POM: `tests/e2e/pages/BasePage.ts`
- Playwright config: `playwright.config.ts`
- Scripts: `package.json` (`test:e2e*`)
