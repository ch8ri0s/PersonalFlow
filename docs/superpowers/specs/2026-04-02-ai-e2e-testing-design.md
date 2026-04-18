# AI-Driven E2E Testing for PersonalFLOW CRM

**Date**: 2026-04-02
**Status**: Design approved
**Scope**: AI exploratory agent + comprehensive deterministic test suite + defect reporting

---

## 1. Overview

This spec defines a dual-mode E2E testing system for PersonalFLOW's Electron desktop CRM:

1. **AI Exploratory Agent** — An autonomous agent that launches the real app, navigates screens, enters data, and discovers defects using a hybrid DOM + Vision approach
2. **Deterministic Test Suite** — A fresh, comprehensive Playwright test suite covering all 18 routes with ~222 tests
3. **Reporting & GitHub Issues** — Structured defect reports (JSON + Markdown) with automatic GitHub issue creation for high-severity findings

All three pillars share a common Playwright + Electron infrastructure with console monitoring, network logging, i18n scanning, and accessibility auditing.

## 2. Architecture

```
┌─────────────────────────────────────────────────────────┐
│                  Shared Infrastructure                   │
│  electron-app.fixture.ts (fixed) + Page Object Models   │
│  Console monitor · Network monitor · Log capture         │
│  i18n scanner · a11y checker · Screenshot capture        │
│  Defect collector · Report generator                     │
└──────────┬──────────────────┬───────────────────┬───────┘
           │                  │                   │
    ┌──────▼──────┐   ┌──────▼───────┐   ┌──────▼───────┐
    │  Pillar 1   │   │  Pillar 2    │   │  Pillar 3    │
    │ Exploratory │   │ Deterministic│   │  Reporting   │
    │   Agent     │   │  Test Suite  │   │  & Issues    │
    └─────────────┘   └──────────────┘   └──────────────┘
```

## 3. Pillar 1 — AI Exploratory Agent

### 3.1 Approach: Hybrid DOM + Vision

- **Primary input**: DOM accessibility tree (roles, names, states, `data-testid` attributes)
- **Secondary input**: Screenshots at state transitions (page load, modal open, form submit)
- **Action execution**: Playwright selectors driven by Claude API decisions
- **Passive monitors**: Console errors, network failures, i18n violations, a11y issues — always running

This approach is fast (no image processing per step), cheap (~$2-4 per full run), and reproducible, while still catching visual defects through periodic screenshot checkpoints.

### 3.2 Agent Loop

```
EXPLORATION LOOP (repeats until max_steps or coverage target or done):

1. EXTRACT PAGE STATE
   ├─ Accessibility tree (roles, names, states)
   ├─ Current URL / route
   ├─ Open modals / dialogs
   ├─ Console errors since last step
   ├─ Network failures since last step
   └─ Main process log lines since last step

2. SEND TO CLAUDE API
   ├─ System prompt (QA tester persona + defect taxonomy)
   ├─ Page state (structured text)
   ├─ Screenshot (on state transitions only)
   ├─ Exploration history (last 20 actions)
   ├─ Coverage map (visited routes/actions)
   ├─ Known defects found so far
   └─ Relevant log lines from main process

3. CLAUDE RESPONDS WITH STRUCTURED ACTION
   {
     "reasoning": "why this action",
     "action": "click | fill | navigate | keyboard | scroll | assert | screenshot | done",
     "selector": "data-testid or role-based selector",
     "value": "text to type (if fill)",
     "key": "key name (if keyboard)",
     "defects": [{ "severity", "category", "title", "description" }],
     "done": false
   }

4. EXECUTE ACTION VIA PLAYWRIGHT
   ├─ Run the action
   ├─ Wait for stability (networkidle / timeout)
   ├─ Capture screenshot if state changed
   └─ Record action in history

5. PASSIVE MONITORS (always running)
   ├─ Console error listener → auto-log defect
   ├─ Uncaught exception listener → auto-log defect
   ├─ Network 4xx/5xx listener → auto-log defect
   ├─ i18n violation scanner (regex for key patterns like "word.word.word")
   └─ Missing aria-label scanner on interactive elements
```

### 3.3 Exploration Phases

The agent operates in phases to ensure systematic coverage:

| Phase | Goal | Steps budget |
|---|---|---|
| 1. Navigation sweep | Visit every route via sidebar, verify page loads | ~30 |
| 2. CRUD flows | Create, read, update, delete for contacts + companies | ~80 |
| 3. Modal & form torture | Empty submits, special chars, long strings, boundary values | ~60 |
| 4. Search & filter | Full-text search, company filter, empty results | ~30 |
| 5. Workflow paths | Onboarding, duplicate detection, merge, CSV import | ~60 |
| 6. Edge cases | Rapid navigation, back/forward, resize, keyboard-only nav | ~40 |
| **Total** | | **~300 steps** |

### 3.4 System Prompt

```
You are a senior QA engineer testing PersonalFLOW CRM.
Your goal: find defects by systematically exploring every feature.

You receive: page state (accessibility tree), route, action history, coverage map.
You respond with ONE action at a time as JSON.

Defect categories: crash, navigation, form, i18n, a11y, visual, data, performance, state.
Severity levels:
- critical: app crash, data loss, security issue
- high: feature completely broken
- medium: UX issue, degraded functionality
- low: cosmetic, minor annoyance
- info: suggestion, not a defect

Rules:
- Prioritize unexplored routes and actions
- Try boundary values: empty strings, very long text (500+ chars), special characters <>&"'`
- After creating data, verify it appears correctly in lists
- After deleting, verify it's gone (or soft-deleted with undo)
- Check every modal has a working close/cancel button
- Check every form has validation on required fields
- Test the 3-step contact wizard thoroughly (each step, back navigation, skip)
- Never repeat the same action 3 times in a row
- Report i18n violations: any visible text matching pattern "word.word.word" is a raw key
- Report a11y violations: buttons/links without accessible names, modals without focus trap
- When you see console errors or main process errors in the state, log them as defects
```

### 3.5 Cost Estimate

| Mode | Steps | API calls | Images | Est. cost |
|---|---|---|---|---|
| Full exploration | ~300 | ~300 | ~40 | $2-4 |
| Quick smoke | ~50 | ~50 | ~10 | $0.50-1.00 |
| Single phase (e.g., CRUD) | ~80 | ~80 | ~15 | $0.80-1.50 |

### 3.6 Invocation

```bash
# Standalone — full exploration
npm run test:e2e:explore

# Standalone — specific phase only
npm run test:e2e:explore -- --phase=crud

# Standalone — max 50 steps (quick smoke)
npm run test:e2e:explore -- --max-steps=50

# From Claude Code session
# Agent reads report + can create GitHub issues
```

### 3.7 Entry Point

`scripts/e2e-explorer.ts` — standalone Node.js/tsx script that:
1. Builds the app (or uses existing build)
2. Launches Electron via Playwright
3. Seeds the test database
4. Runs the exploration loop
5. Writes the report to `tests/e2e-reports/`

## 4. Pillar 2 — Deterministic Test Suite

### 4.1 Directory Structure

```
tests/e2e/
├── fixtures/
│   ├── electron-app.fixture.ts      # Fixed: correct selectors, reliable startup
│   ├── test-database.fixture.ts     # Seed/reset DB per suite
│   └── auth.fixture.ts              # Skip onboarding, set user prefs
│
├── pages/                            # Page Object Models (rebuilt)
│   ├── BasePage.ts                   # Common: nav, screenshot, waitFor, console monitor
│   ├── SidebarPage.ts               # Sidebar navigation (expanded/collapsed)
│   ├── DashboardPage.ts
│   ├── ContactsListPage.ts          # List, search, filter, sort, pagination
│   ├── ContactDetailPage.ts         # View, inline edit, employment, notes
│   ├── ContactModalPage.ts          # 3-step create wizard
│   ├── CompaniesListPage.ts
│   ├── CompanyDetailPage.ts
│   ├── CompanyModalPage.ts
│   ├── DuplicatesPage.ts            # Review groups, merge actions
│   ├── MergePage.ts                 # Field selection, confirm, undo
│   ├── SuggestionsPage.ts
│   ├── BookmarksPage.ts
│   ├── BookmarkDetailPage.ts
│   ├── NetworkPage.ts               # Graph visualization
│   ├── SettingsPage.ts              # Tabs: general, appearance, integrations
│   ├── ImportPage.ts                # CSV upload, mapping, preview, confirm
│   ├── SearchPage.ts                # Global search overlay
│   ├── OnboardingPage.ts            # Welcome + 3 onboarding paths
│   └── OAuthCallbackPage.ts
│
├── helpers/
│   ├── console-monitor.ts           # Capture & assert on console errors
│   ├── network-monitor.ts           # Capture failed requests + slow responses
│   ├── log-capture.ts               # Main process stdout/stderr + app log file
│   ├── i18n-scanner.ts              # Detect untranslated keys in DOM
│   ├── a11y-checker.ts              # axe-core audit per page
│   ├── screenshot.ts                # Named screenshots for failures
│   └── seed-data.ts                 # Deterministic test data via faker (fixed seed)
│
├── smoke/                            # @smoke — Critical path (~2 min)
│   ├── app-launch.smoke.ts          # App starts, sidebar visible, no console errors
│   ├── navigation.smoke.ts          # Every sidebar link loads correct route
│   └── contact-crud.smoke.ts        # Create, view, edit, delete one contact
│
├── contacts/                         # @regression @contact
│   ├── contact-create.spec.ts       # Modal wizard: all 3 steps, validation, edge cases
│   ├── contact-create-validation.spec.ts  # Empty fields, special chars, XSS, long names
│   ├── contact-list.spec.ts         # Sort, filter, search, empty state, pagination
│   ├── contact-detail.spec.ts       # View details, employment history, notes, links
│   ├── contact-edit.spec.ts         # Inline edit, modal edit, cancel, concurrent
│   ├── contact-delete.spec.ts       # Soft delete, undo, confirm dialog
│   └── contact-search.spec.ts       # FTS, partial match, no results, special chars
│
├── companies/                        # @regression @company
│   ├── company-create.spec.ts
│   ├── company-list.spec.ts
│   ├── company-detail.spec.ts
│   ├── company-edit.spec.ts
│   └── company-delete.spec.ts
│
├── duplicates/                       # @regression
│   ├── duplicate-detection.spec.ts   # Create similar contacts, verify detection
│   ├── duplicate-review.spec.ts      # Review UI, accept/dismiss pairs
│   └── merge-workflow.spec.ts        # Field selection, merge, undo, history
│
├── workflows/                        # @regression @slow
│   ├── onboarding-manual.spec.ts     # Full manual onboarding path
│   ├── onboarding-skip.spec.ts       # Skip onboarding, verify dashboard
│   ├── csv-import.spec.ts            # Upload, map columns, preview, import, verify
│   └── bulk-operations.spec.ts       # Multi-select, bulk delete, bulk tag
│
├── navigation/                       # @regression
│   ├── sidebar.spec.ts               # Expand/collapse, active state, badge counts
│   ├── routing.spec.ts               # Direct URL access, back/forward, 404
│   └── keyboard-navigation.spec.ts   # Tab order, Enter activation, Escape close
│
├── settings/                         # @regression
│   ├── settings-general.spec.ts
│   ├── settings-appearance.spec.ts
│   └── settings-integrations.spec.ts
│
├── search/                           # @regression
│   ├── global-search.spec.ts         # Search overlay, results, navigation to result
│   └── search-edge-cases.spec.ts     # Empty, special chars, very long queries
│
├── accessibility/                    # @regression
│   ├── axe-audit.spec.ts             # axe-core scan on every major page
│   ├── focus-management.spec.ts      # Modal focus trap, dialog return focus
│   └── screen-reader.spec.ts         # aria-labels, roles, live regions
│
├── i18n/                             # @regression
│   ├── translation-coverage.spec.ts  # Scan all pages for raw translation keys
│   └── locale-switching.spec.ts      # Switch en<>fr, verify UI updates
│
└── visual/                           # @slow
    ├── visual-baselines/             # Reference screenshots per route
    ├── dashboard.visual.spec.ts
    ├── contacts.visual.spec.ts
    └── companies.visual.spec.ts
```

### 4.2 Test Coverage Matrix

| Route | Smoke | CRUD | Validation | Search | A11y | i18n | Visual |
|---|---|---|---|---|---|---|---|
| `/` Dashboard | ✓ | — | — | — | ✓ | ✓ | ✓ |
| `/contacts` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/contacts/:id` | — | ✓ | ✓ | — | ✓ | ✓ | — |
| `/companies` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/companies/:id` | — | ✓ | ✓ | — | ✓ | ✓ | — |
| `/duplicates` | — | — | — | — | ✓ | ✓ | — |
| `/suggestions` | — | — | — | — | ✓ | ✓ | — |
| `/bookmarks` | — | ✓ | — | — | ✓ | ✓ | — |
| `/network` | — | — | — | — | ✓ | ✓ | — |
| `/settings` | — | — | ✓ | — | ✓ | ✓ | — |
| `/import-contacts` | — | — | ✓ | — | ✓ | ✓ | — |
| `/welcome` + onboarding | ✓ | — | — | — | ✓ | ✓ | — |

### 4.3 Estimated Test Count

| Category | Files | Tests (est.) |
|---|---|---|
| Smoke | 3 | ~12 |
| Contacts | 7 | ~45 |
| Companies | 5 | ~30 |
| Duplicates/Merge | 3 | ~20 |
| Workflows | 4 | ~25 |
| Navigation | 3 | ~18 |
| Settings | 3 | ~15 |
| Search | 2 | ~12 |
| Accessibility | 3 | ~20 |
| i18n | 2 | ~10 |
| Visual | 3 | ~15 |
| **Total** | **38** | **~222** |

### 4.4 Test Pattern

Every test file follows this structure:

```typescript
import { test, expect } from '../../fixtures/electron-app.fixture';
import { ContactsListPage } from '../../pages/ContactsListPage';
import { ConsoleMonitor } from '../../helpers/console-monitor';
import { LogCapture } from '../../helpers/log-capture';

test.describe('Contact List @regression @contact', () => {
  let contacts: ContactsListPage;
  let consoleMonitor: ConsoleMonitor;
  let logCapture: LogCapture;

  test.beforeEach(async ({ mainWindow, electronApp }) => {
    consoleMonitor = new ConsoleMonitor(mainWindow);
    logCapture = new LogCapture(electronApp);
    contacts = new ContactsListPage(mainWindow);
    await contacts.navigate();
  });

  test.afterEach(async () => {
    // Every test asserts zero unexpected console errors
    consoleMonitor.assertNoErrors();
    // Every test checks main process for crashes
    logCapture.assertNoFatalErrors();
  });

  test('displays seeded contacts in table', async () => {
    await expect(contacts.table).toBeVisible();
    const count = await contacts.getRowCount();
    expect(count).toBeGreaterThan(0);
  });

  test('search filters results', async () => {
    await contacts.search('Alice');
    await expect(contacts.getRow('Alice Johnson')).toBeVisible();
    // i18n: no raw keys visible
    await contacts.assertNoRawTranslationKeys();
  });
});
```

### 4.5 Test Database Strategy

Each test suite gets isolated, seeded data:

```
beforeAll:
  1. Copy clean template DB → temp path
  2. Run migrations to latest
  3. Seed with deterministic data:
     - 10 contacts (known names, emails, phones)
     - 3 companies (known names, domains)
     - 2 duplicate pairs (similar names/emails)
     - 1 merged contact (with history)
     - 5 bookmarks
  4. Launch Electron with DB_PATH=temp

afterAll:
  1. Close app
  2. Delete temp DB
```

Seed data uses `@faker-js/faker` with a fixed seed (e.g., `faker.seed(42)`) so the same names, emails, and companies are generated every time. Tests can assert on specific values like "Alice Johnson" or "Acme Corp".

### 4.6 Page Object Model Pattern

```typescript
export class ContactsListPage extends BasePage {
  // Locators use actual data-testid attributes from the codebase
  readonly pageRoot = this.page.locator('[data-testid="page-contacts"]');
  readonly createButton = this.page.locator('[data-testid="page-contacts-create-button"]');
  readonly table = this.page.locator('[data-testid="page-contacts-table"]');
  readonly loadingState = this.page.locator('[data-testid="page-contacts-loading"]');
  readonly errorState = this.page.locator('[data-testid="page-contacts-error"]');
  readonly companyFilter = this.page.locator('[data-testid="contacts-company-filter"]');

  async navigate(): Promise<void> {
    await this.clickNavLink('contacts');
    await expect(this.pageRoot).toBeVisible({ timeout: 10000 });
    await expect(this.loadingState).not.toBeVisible({ timeout: 10000 });
  }

  async getRowCount(): Promise<number> {
    return this.table.locator('tr').filter({ has: this.page.locator('td') }).count();
  }

  getRow(name: string): Locator {
    return this.table.locator('tr').filter({ hasText: name });
  }

  async search(query: string): Promise<void> {
    const searchInput = this.page.locator('input[type="search"]').first();
    await searchInput.fill(query);
    await this.page.waitForTimeout(500); // debounce
  }
}
```

## 5. Pillar 3 — Reporting & GitHub Issues

### 5.1 Report Formats

Every run produces two files in `tests/e2e-reports/`:

**Machine-readable JSON** — `YYYY-MM-DD-HHmm-<type>.json`

```json
{
  "meta": {
    "type": "exploratory | deterministic",
    "timestamp": "2026-04-02T14:30:00Z",
    "duration_seconds": 342,
    "app_version": "0.4.9",
    "git_branch": "feature/e2e-suite",
    "git_sha": "abc1234",
    "steps_executed": 287,
    "coverage": {
      "routes_visited": 14,
      "routes_total": 18,
      "actions_performed": 287,
      "unique_selectors_interacted": 156
    }
  },
  "defects": [
    {
      "id": "DEF-001",
      "severity": "critical | high | medium | low | info",
      "category": "crash | navigation | form | i18n | a11y | visual | data | performance | state",
      "title": "Console error on contact creation",
      "description": "TypeError: Cannot read property 'id' of undefined thrown when submitting contact form with empty email list",
      "route": "/contacts",
      "action_that_triggered": "click [data-testid='contact-modal-submit']",
      "steps_to_reproduce": [
        "Navigate to /contacts",
        "Click 'Add Contact'",
        "Fill first name: 'Test', last name: 'User'",
        "Skip email field",
        "Click 'Create Contact'"
      ],
      "evidence": {
        "screenshot": "screenshots/DEF-001.png",
        "console_log": "TypeError: Cannot read property 'id' of undefined\n    at ContactService.ts:45",
        "main_process_log": "last 50 lines around timestamp",
        "network_log": "failed request details if any",
        "app_log_excerpt": "matching entries from userData/logs/ +/-5 seconds",
        "dom_snapshot": "snapshots/DEF-001.html"
      },
      "auto_detected": true,
      "detector": "console-monitor"
    }
  ],
  "summary": {
    "total_defects": 7,
    "by_severity": { "critical": 1, "high": 2, "medium": 3, "low": 1 },
    "by_category": { "crash": 1, "form": 2, "i18n": 3, "a11y": 1 }
  }
}
```

**Human-readable Markdown** — `YYYY-MM-DD-HHmm-<type>.md`

```markdown
# E2E Report — 2026-04-02 14:30

**Type**: Exploratory | **Version**: 0.4.9 | **Branch**: feature/e2e-suite
**Duration**: 5m 42s | **Steps**: 287 | **Routes**: 14/18 | **Defects**: 7

## Critical (1)
### DEF-001: Console error on contact creation
**Category**: Crash | **Route**: /contacts
**Repro**: Navigate → Add Contact → Fill name only → Submit
**Error**: TypeError: Cannot read property 'id' of undefined
**Screenshot**: ![DEF-001](screenshots/DEF-001.png)
**Main process log**: [excerpt]

## High (2)
...

## Coverage Map
| Route | Visited | Actions | Defects |
|---|---|---|---|
| /contacts | ✓ | 42 | 2 |
| /companies | ✓ | 31 | 1 |
...
```

A `latest.json` / `latest.md` symlink always points to the most recent report.

### 5.2 GitHub Issue Creation

Triggered automatically for `critical` and `high` severity defects.

**Deduplication**:
1. Search open issues with label `e2e` matching the same route + category
2. If match found → add comment with latest occurrence + updated screenshot
3. If no match → create new issue

**Issue format**:
```
Title: [E2E] DEF-001: Console error on contact creation
Labels: bug, e2e, critical
Body:
  ## Defect Report
  - Severity: critical
  - Category: crash
  - Route: /contacts
  - Detected by: console-monitor
  - App version: 0.4.9
  - Git SHA: abc1234

  ## Steps to Reproduce
  1. Navigate to /contacts
  2. Click "Add Contact"
  3. Fill first name: "Test", last name: "User"
  4. Skip email field
  5. Click "Create Contact"

  ## Evidence
  **Console error**: TypeError: Cannot read property 'id' of undefined
  **Screenshot**: [embedded]
  **Main process log**: [excerpt]

  ## Full Report
  See: tests/e2e-reports/2026-04-02-1430-exploratory.md
```

### 5.3 Report Script

`scripts/e2e-report-issues.ts` — reads the latest JSON report and creates/updates GitHub issues:

```bash
# Create issues from latest report
npm run test:e2e:report

# Create issues from specific report
npm run test:e2e:report -- --file=tests/e2e-reports/2026-04-02-1430-exploratory.json

# Dry run — show what would be created
npm run test:e2e:report -- --dry-run
```

## 6. Shared Infrastructure

### 6.1 Fixed Electron Fixture

The current `waitForAppReady` uses `[data-testid="sidebar"]` which doesn't match actual DOM. Fixed version:

```typescript
async waitForAppReady(window: Page, timeout: number = 15000): Promise<void> {
  await window.waitForLoadState('domcontentloaded');

  // Wait for React to mount + sidebar to render
  await window
    .locator('[data-testid="sidebar-expanded"], [data-testid="sidebar-collapsed"]')
    .first()
    .waitFor({ timeout });

  // Ensure main content is rendered (not just skeleton)
  await window.locator('#root:not(:empty)').waitFor({ timeout: 5000 });
}
```

Onboarding bypass:

The app does not currently support a `SKIP_ONBOARDING` env var. The fixture must bypass onboarding by executing IPC directly after launch:

```typescript
// After app launches, mark onboarding as completed via Electron evaluate
await electronApp.evaluate(async ({ ipcMain }) => {
  // Use the existing user service to mark onboarding complete
  // This mimics: await window.kg.user.updateOnboarding(0, true)
});

// Alternative: seed the test database with onboarding_completed = true
// in the user_settings table before launching the app
```

Standard env vars for all E2E tests:

```typescript
env: {
  NODE_ENV: 'test',
  TESTING: 'true',
  DISABLE_AI_SERVICES: 'true',
}
```

### 6.2 Log Capture

Five log sources, all captured automatically:

| Source | What it catches | How |
|---|---|---|
| Electron main process stdout/stderr | Service errors, DB errors, IPC failures, migration issues, AI worker crashes | `electronApp.process().stdout/stderr` piped to buffer |
| Renderer console | React errors, unhandled promise rejections, warnings | `page.on('console')` + `page.on('pageerror')` |
| Network | Failed API calls, slow IPC responses, timeout errors | `page.on('request')` + `page.on('response')` + `page.on('requestfailed')` |
| Electron app log file | Persisted logs from Logger service (info/warn/error/debug) | Read `userData/logs/` after test run |
| SQLite errors | DB lock contention, corruption, migration failures | Grep main process stderr for `SQLITE_*` patterns |

**Automatic defect detection from logs**:

| Log pattern | Auto-defect | Severity |
|---|---|---|
| Main stderr: `SQLITE_BUSY` | data integrity | high |
| Main stderr: `SQLITE_NOTADB` | data integrity | critical |
| Main stderr: `Unhandled rejection` | crash | critical |
| Renderer console: `error` type | crash | high |
| Network: response status >= 500 | crash | high |
| Network: request failed (no response) | navigation | medium |
| Network: response time > 3000ms | performance | medium |
| App log: `error` level entries | cross-referenced | varies |

### 6.3 Console Monitor

```typescript
class ConsoleMonitor {
  private errors: ConsoleEntry[] = [];
  private warnings: ConsoleEntry[] = [];

  constructor(page: Page) {
    page.on('console', msg => {
      if (msg.type() === 'error') {
        this.errors.push({
          text: msg.text(),
          location: msg.location(),
          timestamp: Date.now(),
        });
      }
    });
    page.on('pageerror', error => {
      this.errors.push({
        text: error.message,
        stack: error.stack,
        timestamp: Date.now(),
      });
    });
  }

  assertNoErrors(ignorePatterns?: RegExp[]): void {
    const real = this.errors.filter(e =>
      !ignorePatterns?.some(p => p.test(e.text))
    );
    expect(real).toHaveLength(0);
  }

  getErrorsSince(timestamp: number): ConsoleEntry[] {
    return this.errors.filter(e => e.timestamp > timestamp);
  }
}
```

### 6.4 i18n Violation Scanner

```typescript
async function scanForRawTranslationKeys(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT
    );
    const violations: string[] = [];
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent?.trim();
      if (!text) continue;
      // Matches patterns like "contacts.create.title" or "sidebar.nav.companies"
      if (/^[a-z][a-zA-Z]*(\.[a-z_][a-zA-Z_]*){2,}$/.test(text)) {
        violations.push(text);
      }
    }
    return violations;
  });
}
```

### 6.5 Accessibility Checker

```typescript
import AxeBuilder from '@axe-core/playwright';

async function auditAccessibility(page: Page, routeName?: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();

  return results.violations.map(v => ({
    severity: v.impact,  // critical, serious, moderate, minor
    rule: v.id,
    description: v.description,
    nodes: v.nodes.map(n => n.target),
    route: routeName,
  }));
}
```

### 6.6 Defect Evidence Bundle

Every defect captures a comprehensive evidence package:

```typescript
interface DefectEvidence {
  screenshot: string;           // Path to PNG screenshot
  console_log: string;          // Renderer console errors around the event
  main_process_log: string;     // Last 50 lines of stdout/stderr near timestamp
  network_log: string | null;   // Failed request details (url, method, status, timing)
  app_log_excerpt: string;      // Matching entries from userData/logs/ +/-5 seconds
  dom_snapshot: string;         // Path to HTML snapshot of the page
}
```

### 6.7 Seed Data

Deterministic test data using `@faker-js/faker` with fixed seed:

```typescript
import { faker } from '@faker-js/faker';
faker.seed(42);

export const SEED_CONTACTS = [
  { first_name: 'Alice', last_name: 'Johnson', email: 'alice.johnson@example.com', ... },
  { first_name: 'Bob', last_name: 'Smith', email: 'bob.smith@acme.com', ... },
  // ... 10 contacts total
];

export const SEED_COMPANIES = [
  { name: 'Acme Corp', domain: 'acme.com', ... },
  { name: 'Globex Industries', domain: 'globex.com', ... },
  { name: 'Initech', domain: 'initech.com', ... },
];

export const SEED_DUPLICATES = [
  { contact_a: 'Alice Johnson', contact_b: 'Alicia Johnson', similarity: 0.92 },
  { contact_a: 'Bob Smith', contact_b: 'Robert Smith', similarity: 0.87 },
];
```

## 7. npm Scripts

```json
{
  "test:e2e":              "playwright test",
  "test:e2e:smoke":        "playwright test --grep @smoke",
  "test:e2e:regression":   "playwright test --grep @regression",
  "test:e2e:contact":      "playwright test --grep @contact",
  "test:e2e:company":      "playwright test --grep @company",
  "test:e2e:fast":         "playwright test --grep-invert @slow",
  "test:e2e:ui":           "playwright test --ui",
  "test:e2e:debug":        "playwright test --debug",
  "test:e2e:headed":       "playwright test --headed",
  "test:e2e:explore":      "tsx scripts/e2e-explorer.ts",
  "test:e2e:explore:quick": "tsx scripts/e2e-explorer.ts --max-steps=50",
  "test:e2e:explore:phase": "tsx scripts/e2e-explorer.ts --phase",
  "test:e2e:report":       "tsx scripts/e2e-report-issues.ts",
  "test:e2e:full":         "npm run test:e2e:regression && npm run test:e2e:explore && npm run test:e2e:report"
}
```

## 8. Defect Categories & Severity

### Categories

| Category | What it covers | Detection method |
|---|---|---|
| `crash` | App crashes, uncaught exceptions, error boundaries | Console monitor, main process log |
| `navigation` | Dead links, routes that don't load, blank screens | Route verification, network monitor |
| `form` | Validation not firing, data not saving, modal not closing | Agent assertions, CRUD verification |
| `i18n` | Raw translation keys visible to user | i18n scanner (regex on visible text) |
| `a11y` | Missing aria labels, broken focus trap, no keyboard nav | axe-core audit, manual keyboard tests |
| `visual` | Layout breaks, overlapping elements, truncated text | Screenshot comparison, agent observation |
| `data` | Entity not appearing, delete not working, stale results | CRUD verification, search after mutation |
| `performance` | Pages >3s to render, UI freezing during operations | Network timing, render timing |
| `state` | Modal state persisting, filters not resetting, stale data | Navigation + state reset verification |

### Severity Levels

| Severity | Definition | Auto-report to GitHub |
|---|---|---|
| `critical` | App crash, data loss, security issue | Yes — immediate |
| `high` | Feature completely broken, blocks user | Yes — immediate |
| `medium` | UX issue, degraded but usable | No — report only |
| `low` | Cosmetic, minor annoyance | No — report only |
| `info` | Suggestion, improvement idea | No — report only |

## 9. Prerequisites

Before running E2E tests:

1. **Build the app**: `npm run build:electron` (produces `dist-electron/`)
2. **Playwright installed**: `npx playwright install` (Electron doesn't need browser binaries, but Playwright itself must be installed)
3. **New dev dependencies to install**:
   - `@axe-core/playwright` — accessibility auditing (not currently in package.json)
   - `@anthropic-ai/sdk` — Claude API for exploratory agent (not currently in package.json)
4. **For exploratory agent**: `ANTHROPIC_API_KEY` environment variable set
5. **For GitHub issues**: `gh` CLI authenticated (`gh auth status`)

## 10. Migration from Existing E2E Tests

The existing ~50 test files in `tests/e2e/` and `cypress/e2e/` will be:

1. **Moved** to `tests/e2e/_legacy/` (not deleted, in case of reference)
2. **Existing page objects** in `tests/e2e/pages/` replaced by the new POM layer aligned to actual `data-testid` attributes
3. **Existing fixtures** replaced by the fixed `electron-app.fixture.ts`
4. **Cypress config and files** deprecated (Playwright is the single E2E framework)
5. The old `playwright-simple.config.ts` removed (consolidated into main config)

## 11. Success Criteria

The E2E testing system is complete when:

- [ ] All 3 smoke tests pass on a fresh build
- [ ] Exploratory agent completes a full 300-step run without crashing
- [ ] At least 200 deterministic tests written and passing
- [ ] Every route visited by at least one test
- [ ] axe-core audit runs on every major page
- [ ] i18n scanner runs on every major page
- [ ] Report generation produces valid JSON + Markdown
- [ ] GitHub issue creation works with deduplication
- [ ] `npm run test:e2e:full` runs end-to-end successfully
