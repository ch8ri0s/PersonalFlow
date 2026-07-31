/**
 * Knowledge Graph — Visual E2E Tests (opt-in only, see below)
 *
 * Launches the real Electron app, injects test data via window.kg IPC,
 * switches to graph mode, and takes screenshots at each stage to verify:
 *   1. Graph renders with seed nodes at various scales (50, 200, 1000)
 *   2. Labels are visible in dark mode (regression for #31-dark-label-fix)
 *   3. Filter lens switching (all / work / tag) re-renders correctly
 *   4. Node interactions (click to focus, double-click to open the entity)
 *   5. Sidebar stats update after interactions
 *
 * ── Why this suite is gated (#592 follow-up) ────────────────────────
 * The IPC rate limit (100 creates/min) forces ~62s pauses between seed
 * batches: the 200-contact block budgets 10 minutes and the 1000-contact
 * block 30 minutes — more than the entire CI e2e job timeout. Screenshots
 * are written for HUMAN review (no toHaveScreenshot baselines), so there
 * is no value in running it blind on every push. It therefore:
 *   - is tagged `@visual @slow` (test:e2e:ci grep-inverts @visual;
 *     test:e2e:fast / test:e2e:regression grep-invert @slow), and
 *   - skips unless PF_E2E_GRAPH_VISUAL=1 is set, so a plain local
 *     `npm run test:e2e` doesn't silently absorb ~45 minutes.
 *
 * To run it explicitly (needs a display + `npx electron-vite build`):
 *
 *   PF_E2E_GRAPH_VISUAL=1 npx playwright test \
 *     tests/e2e/graph-visual-e2e.electron.spec.ts --project=electron
 *
 * Screenshots land in tests/e2e/screenshots/graph-visual/.
 *
 * NOTE (Epic 30): the canvas is being migrated to Sigma.js (story
 * 30-4 "real-sigma-webgl-canvas" in review on
 * feature/epic30-interactive-graph). Selectors below accept both the
 * current `graph-mode-canvas` testid and the upcoming
 * `sigma-canvas-container`; `graph-sidebar-minconn-0` does not exist on
 * dev yet (soft-guarded — the click is skipped when absent).
 */

import {
  _electron as electron,
  ElectronApplication,
  Page,
  expect,
  test,
} from '@playwright/test';
import path from 'path';
import { cwd } from 'process';
import fs from 'fs';
import os from 'os';

const PROJECT_ROOT = cwd();
const SCREENSHOT_DIR = path.join(
  PROJECT_ROOT,
  'tests/e2e/screenshots/graph-visual'
);

// Rate limit: 100 entity creates + 100 relation creates per 60s window.
// Use batch size of 80 with a 62s pause when rate-limited.
const BATCH_SIZE = 80;
const RATE_LIMIT_PAUSE_MS = 62_000;

// Opt-in gate — see the header comment for the full invocation.
const GRAPH_VISUAL_ENABLED = process.env.PF_E2E_GRAPH_VISUAL === '1';

// ─── Helpers ────────────────────────────────────────────────────────

async function takeNamedScreenshot(page: Page, name: string) {
  const filePath = path.join(SCREENSHOT_DIR, `${name}.png`);
  await page.screenshot({ path: filePath, fullPage: true });
  console.log(`  📸 ${name}.png saved`);
  return filePath;
}

/**
 * Create entities via IPC in a rate-limit-aware loop.
 * Sends items in batches; when a batch is rate-limited, pauses 62s and
 * retries from the exact item that triggered the limit.
 * Throws if any unexpected (non-rate-limit) failure occurs.
 */
async function createEntitiesBatched(
  page: Page,
  items: Array<{ type: string; data: Record<string, unknown> }>
): Promise<string[]> {
  const ids: string[] = [];
  let offset = 0;

  while (offset < items.length) {
    const batch = items.slice(offset, offset + BATCH_SIZE);
    const result: {
      created: string[];
      attempted: number;
      rateLimited: boolean;
      unexpectedFailure: string | null;
    } = await page.evaluate(async (batch) => {
      const kg = (window as any).kg;
      const created: string[] = [];
      let attempted = 0;
      let rateLimited = false;
      let unexpectedFailure: string | null = null;
      for (const item of batch) {
        attempted++;
        const res = await kg.entity.create(item);
        if (res.success && res.data?.id) {
          created.push(res.data.id);
        } else if (
          res.error?.includes?.('Rate limit') ||
          res.code === 'RATE_LIMITED'
        ) {
          rateLimited = true;
          break;
        } else {
          unexpectedFailure =
            res.error ?? res.code ?? 'unknown entity create failure';
          break;
        }
      }
      return { created, attempted, rateLimited, unexpectedFailure };
    }, batch);

    if (result.unexpectedFailure) {
      throw new Error(
        `Unexpected entity create failure: ${result.unexpectedFailure}`
      );
    }

    ids.push(...result.created);
    // Always advance by attempted — on rate limit this resumes from the exact item that hit the limit
    offset += result.attempted;

    if (result.rateLimited) {
      console.log(
        `  Rate limited after ${ids.length} entities — pausing ${RATE_LIMIT_PAUSE_MS / 1000}s...`
      );
      await page.waitForTimeout(RATE_LIMIT_PAUSE_MS);
    } else if (offset < items.length && batch.length >= BATCH_SIZE) {
      console.log(
        `  Batch of ${batch.length} done (${ids.length} total) — pausing proactively...`
      );
      await page.waitForTimeout(RATE_LIMIT_PAUSE_MS);
    }
  }

  return ids;
}

/**
 * Create relations via IPC in a rate-limit-aware loop.
 * Resumes from the exact item that triggered a rate limit.
 * Throws if any unexpected (non-rate-limit) failure occurs.
 */
async function createRelationsBatched(
  page: Page,
  relations: Array<{ from: string; to: string; type: string }>
): Promise<number> {
  let totalCreated = 0;
  let offset = 0;

  while (offset < relations.length) {
    const batch = relations.slice(offset, offset + BATCH_SIZE);
    const result: {
      created: number;
      attempted: number;
      rateLimited: boolean;
      unexpectedFailure: string | null;
    } = await page.evaluate(async (batch) => {
      const kg = (window as any).kg;
      let created = 0;
      let attempted = 0;
      let rateLimited = false;
      let unexpectedFailure: string | null = null;
      for (const r of batch) {
        attempted++;
        const res = await kg.relation.create(r);
        if (res.success) {
          created++;
        } else if (
          res.error?.includes?.('Rate limit') ||
          res.code === 'RATE_LIMITED'
        ) {
          rateLimited = true;
          break;
        } else {
          unexpectedFailure =
            res.error ?? res.code ?? 'unknown relation create failure';
          break;
        }
      }
      return { created, attempted, rateLimited, unexpectedFailure };
    }, batch);

    if (result.unexpectedFailure) {
      throw new Error(
        `Unexpected relation create failure: ${result.unexpectedFailure}`
      );
    }

    totalCreated += result.created;
    // Always advance by attempted — on rate limit this resumes from the exact item that hit the limit
    offset += result.attempted;

    if (result.rateLimited) {
      console.log(
        `  Relations rate limited after ${totalCreated}/${relations.length} — pausing ${RATE_LIMIT_PAUSE_MS / 1000}s...`
      );
      await page.waitForTimeout(RATE_LIMIT_PAUSE_MS);
    } else if (offset < relations.length && batch.length >= BATCH_SIZE) {
      console.log(
        `  Relations batch done (${totalCreated}/${relations.length}) — pausing proactively...`
      );
      await page.waitForTimeout(RATE_LIMIT_PAUSE_MS);
    }
  }

  return totalCreated;
}

/**
 * Inject graph test data via window.kg IPC calls.
 * Automatically handles rate limiting by detecting failures and pausing.
 */
async function seedGraphData(
  page: Page,
  contactCount: number,
  companyCount: number
): Promise<{ contactIds: string[]; companyIds: string[]; tagIds: string[] }> {
  const totalEntities = contactCount + companyCount + 3;
  console.log(`  Seeding ${totalEntities} entities (rate limit: 100/min)...`);

  // Build all entity create payloads
  const ts = Date.now();
  const industries = [
    'Technology',
    'Finance',
    'Consulting',
    'Healthcare',
    'Retail',
  ];
  const firstNames = [
    'Alice',
    'Bob',
    'Claire',
    'David',
    'Eva',
    'Frank',
    'Grace',
    'Henry',
    'Isabelle',
    'Jack',
    'Karen',
    'Leo',
    'Mia',
    'Nathan',
    'Olivia',
    'Paul',
    'Quinn',
    'Rachel',
    'Sam',
    'Tina',
    'Uma',
    'Victor',
    'Wendy',
    'Xavier',
    'Yara',
    'Zane',
  ];
  const lastNames = [
    'Martin',
    'Chen',
    'Dupont',
    'Kim',
    'Schmidt',
    'Lopez',
    'Patel',
    'Johnson',
    'Williams',
    'Brown',
    'Jones',
    'Garcia',
    'Miller',
    'Davis',
    'Rodriguez',
    'Martinez',
    'Hernandez',
    'Moore',
    'Taylor',
    'Anderson',
  ];

  const companyPayloads = Array.from({ length: companyCount }, (_, i) => ({
    type: 'Company',
    data: {
      name: `Co-${ts}-${i}`,
      industry: industries[i % industries.length],
    },
  }));

  const tagPayloads = [`VIP-${ts}`, `Leads-${ts}`, `Partner-${ts}`].map(
    (name) => ({
      type: 'Tag',
      data: { name },
    })
  );

  const contactPayloads = Array.from({ length: contactCount }, (_, i) => ({
    type: 'Contact',
    data: {
      first_name: `${firstNames[i % firstNames.length]}-${i}`,
      last_name: `${lastNames[Math.floor(i / firstNames.length) % lastNames.length]}-${i}`,
      job_title: ['Manager', 'Engineer', 'Analyst'][i % 3],
    },
  }));

  // Create all entities (companies first, then tags, then contacts)
  const allPayloads = [...companyPayloads, ...tagPayloads, ...contactPayloads];
  const allIds = await createEntitiesBatched(page, allPayloads);

  const companyIds = allIds.slice(0, companyCount);
  const tagIds = allIds.slice(companyCount, companyCount + 3);
  const contactIds = allIds.slice(companyCount + 3);

  console.log(
    `  Created: ${companyIds.length} companies, ${tagIds.length} tags, ${contactIds.length} contacts`
  );

  // Build all relations
  const allRelations: Array<{ from: string; to: string; type: string }> = [];

  // works_at: every contact → a company
  for (let i = 0; i < contactIds.length; i++) {
    const companyId = companyIds[i % companyIds.length];
    if (contactIds[i] && companyId) {
      allRelations.push({
        from: contactIds[i],
        to: companyId,
        type: 'works_at',
      });
    }
  }

  // knows: ~15% random colleague pairs
  const knowsCount = Math.floor(contactCount * 0.15);
  for (let k = 0; k < knowsCount; k++) {
    const a = k % contactIds.length;
    const b = (k * 3 + 7) % contactIds.length;
    if (a !== b && contactIds[a] && contactIds[b]) {
      allRelations.push({
        from: contactIds[a],
        to: contactIds[b],
        type: 'knows',
      });
    }
  }

  // tagged_with: ~20% of contacts
  const tagWithCount = Math.floor(contactCount * 0.2);
  for (let t = 0; t < tagWithCount; t++) {
    const contactIdx = t % contactIds.length;
    const tagIdx = t % tagIds.length;
    if (contactIds[contactIdx] && tagIds[tagIdx]) {
      allRelations.push({
        from: contactIds[contactIdx],
        to: tagIds[tagIdx],
        type: 'tagged_with',
      });
    }
  }

  console.log(`  Creating ${allRelations.length} relations...`);
  const relationsCreated = await createRelationsBatched(page, allRelations);
  console.log(
    `  Relations created: ${relationsCreated}/${allRelations.length}`
  );

  return { contactIds, companyIds, tagIds };
}

async function launchApp(): Promise<{
  electronApp: ElectronApplication;
  page: Page;
  testProfileDir: string;
}> {
  const mainPath = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');
  // Each run gets a fresh temporary profile so the test never touches the real user database
  const testProfileDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'pf-e2e-graph-')
  );

  const electronApp = await electron.launch({
    args: [mainPath, `--user-data-dir=${testProfileDir}`],
    env: {
      ...process.env,
      NODE_ENV: 'production',
      DISABLE_AI_SERVICES: 'true',
    },
    timeout: 60_000,
  });

  // Get main window (exclude DevTools)
  let page: Page;
  const existing = electronApp.windows();
  if (existing.length > 0) {
    page =
      existing.find((w) => !w.url().includes('devtools://')) || existing[0];
  } else {
    page = await electronApp.firstWindow({ timeout: 30_000 });
  }

  await page.waitForLoadState('domcontentloaded', { timeout: 15_000 });
  await page.waitForTimeout(5_000);

  // Wait for the app to render
  await page.waitForSelector('#root', { timeout: 15_000 });

  // Poll for services readiness (DB init + migrations + handler registration)
  let servicesReady = false;
  for (let attempt = 0; attempt < 15; attempt++) {
    servicesReady = await page
      .evaluate(async () => {
        try {
          const result = await (window as any).kg.isServicesReady();
          return (
            result === true ||
            result?.data === true ||
            result?.data?.ready === true
          );
        } catch {
          return false;
        }
      })
      .catch(() => false);
    if (servicesReady) break;
    await page.waitForTimeout(2_000);
  }
  console.log(`  Services ready: ${servicesReady}`);
  if (!servicesReady) {
    throw new Error(
      'Services did not initialize within 30s — check database encryption'
    );
  }

  // Skip onboarding if visible
  try {
    const skipLink = page
      .locator('text=Skip for now')
      .or(page.locator('text=skip for now'));
    if (await skipLink.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await skipLink.click();
      await page.waitForTimeout(2_000);
    }
    await page.evaluate(async () => {
      await (window as any).kg.user.updateOnboarding(5, true);
    });
    await page.waitForTimeout(1_000);
  } catch {
    // Already completed
  }

  return { electronApp, page, testProfileDir };
}

/**
 * Read the current view mode from the ViewModeToggle's aria-checked state.
 * Returns 'graph', 'classic', or null if the toggle isn't rendered.
 *
 * Why aria-checked (not the Zustand store or localStorage): the radiogroup is
 * the source of truth the user sees. localStorage can lag behind a click, and
 * Zustand internals aren't exposed on window. aria-checked flips synchronously
 * with the React re-render, so it's the cleanest observable signal.
 */
async function getCurrentViewMode(
  page: Page
): Promise<'classic' | 'graph' | null> {
  for (const mode of ['classic', 'graph'] as const) {
    const btn = page.locator(`[data-testid="view-mode-${mode}"]`);
    if (!(await btn.isVisible({ timeout: 1_000 }).catch(() => false))) {
      continue;
    }
    if ((await btn.getAttribute('aria-checked')) === 'true') {
      return mode;
    }
  }
  return null;
}

/**
 * Switch the view mode to `target` and verify the change via aria-checked.
 * Skips the click if already in target mode. Falls back to localStorage +
 * reload if the toggle isn't rendered (onboarding, splash, etc.).
 *
 * Used by both switchToGraphMode and switchToClassicMode to avoid the
 * earlier "click blindly and sleep" pattern that masked failures when the
 * toggle button wasn't actually present.
 */
async function setViewMode(page: Page, target: 'classic' | 'graph') {
  if ((await getCurrentViewMode(page)) === target) {
    console.log(`  Already in ${target} mode — skipping toggle`);
    return;
  }

  const toggleBtn = page.locator(`[data-testid="view-mode-${target}"]`);
  if (await toggleBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-checked', 'true', {
      timeout: 5_000,
    });
    return;
  }

  // Toggle not rendered — rehydrate the store from localStorage via reload.
  await page.evaluate((mode) => {
    localStorage.setItem('viewMode', mode);
  }, target);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3_000);
  await expect(
    page.locator(`[data-testid="view-mode-${target}"]`)
  ).toHaveAttribute('aria-checked', 'true', { timeout: 10_000 });
}

/**
 * Switch to graph mode, wait for canvas to mount, and set min-connections=0
 * so the graph renders with all seeded nodes visible.
 */
async function switchToGraphMode(page: Page) {
  await setViewMode(page, 'graph');

  // Wait for graph canvas (lazy-loaded component)
  await page.waitForSelector(
    '[data-testid="graph-mode-canvas"], [data-testid="sigma-canvas-container"]',
    { timeout: 30_000 }
  );

  // Set min-connections to 0 (show all nodes) to avoid empty graph
  const minConn0Btn = page.locator('[data-testid="graph-sidebar-minconn-0"]');
  if (await minConn0Btn.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await minConn0Btn.click();
    console.log('  Set min-connections to 0 (show all nodes)');
  }

  // Wait for seed data to load via IPC
  await page.waitForTimeout(5_000);
}

/**
 * Switch to classic mode (used before seeding data — seed forms live in
 * classic view, not graph view).
 */
async function switchToClassicMode(page: Page) {
  await setViewMode(page, 'classic');
}

async function readSidebarStats(
  page: Page
): Promise<{ nodes: string; links: string }> {
  const nodeEl = page.locator('[data-testid="graph-sidebar-node-count"]');
  const edgeEl = page.locator('[data-testid="graph-sidebar-edge-count"]');
  const nodes = (await nodeEl.isVisible({ timeout: 2_000 }).catch(() => false))
    ? (await nodeEl.textContent()) || '?'
    : '?';
  const links = (await edgeEl.isVisible({ timeout: 2_000 }).catch(() => false))
    ? (await edgeEl.textContent()) || '?'
    : '?';
  return { nodes, links };
}

/**
 * Assert the graph canvas has rendered. Used by the filter-switching scale
 * tests whose button interactions are guarded by isVisible() and are otherwise
 * assertion-free (Sonar S2699). Accepts the current canvas testid and the
 * Epic 30 Sigma one.
 */
async function expectGraphCanvasVisible(page: Page): Promise<void> {
  const canvas = page
    .locator(
      '[data-testid="graph-mode-canvas"], [data-testid="sigma-canvas-container"]'
    )
    .first();
  await expect(canvas).toBeVisible();
}

// ─── Test Suite ─────────────────────────────────────────────────────

test.describe('Knowledge Graph — Visual E2E @visual @slow', () => {
  // Conditional runtime skip with a documented reason + opt-in env flag — not
  // a disabled test. Sonar S1607 does not recognise the two-arg form. NOSONAR
  test.skip(
    // NOSONAR
    !GRAPH_VISUAL_ENABLED,
    'Heavy visual suite (~45 min of rate-limit pauses) — set ' +
      'PF_E2E_GRAPH_VISUAL=1 to run it explicitly (#592)'
  );

  let electronApp: ElectronApplication;
  let page: Page;
  let testProfileDir: string;

  test.beforeAll(async () => {
    // Ensure screenshot output directory exists (only when actually running)
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const result = await launchApp();
    electronApp = result.electronApp;
    page = result.page;
    testProfileDir = result.testProfileDir;
  });

  test.afterAll(async () => {
    if (electronApp) {
      await electronApp.close();
    }
    if (testProfileDir) {
      fs.rmSync(testProfileDir, { recursive: true, force: true });
    }
  });

  // ── Scale test: 50 contacts ──────────────────────────────────────

  test.describe('Scale: 50 contacts, 5 companies', () => {
    test('should seed 50 contacts and switch to graph mode', async () => {
      test.setTimeout(180_000); // 3 minutes for seeding + rate limit pauses

      const ids = await seedGraphData(page, 50, 5);
      expect(ids.contactIds.length).toBe(50);
      expect(ids.companyIds.length).toBe(5);
      console.log(
        `  Seeded: ${ids.contactIds.length} contacts, ${ids.companyIds.length} companies, ${ids.tagIds.length} tags`
      );

      await switchToGraphMode(page);

      const stats = await readSidebarStats(page);
      console.log(`  Graph stats: ${stats.nodes} nodes, ${stats.links} links`);

      await takeNamedScreenshot(page, '50c-01-graph-all-relationships');
    });

    test('should render in dark mode with 50 contacts', async () => {
      await page.evaluate(() => document.documentElement.classList.add('dark'));
      await page.waitForTimeout(1_500);

      await takeNamedScreenshot(page, '50c-02-dark-mode');

      const isDark = await page.evaluate(() =>
        document.documentElement.classList.contains('dark')
      );
      expect(isDark).toBe(true);

      await page.evaluate(() =>
        document.documentElement.classList.remove('dark')
      );
      await page.waitForTimeout(500);
    });

    test('should switch filter lenses with 50 contacts', async () => {
      await expectGraphCanvasVisible(page);

      // Work relationships
      const workBtn = page.locator(
        '[data-testid="graph-sidebar-viewmode-workRelationships"]'
      );
      if (await workBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await workBtn.click();
        await page.waitForTimeout(3_000);
        await takeNamedScreenshot(page, '50c-03-filter-work');
      }

      // Tag linked
      const tagBtn = page.locator(
        '[data-testid="graph-sidebar-viewmode-tagLinked"]'
      );
      if (await tagBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await tagBtn.click();
        await page.waitForTimeout(3_000);
        await takeNamedScreenshot(page, '50c-04-filter-tag');
      }

      // Back to all
      const allBtn = page.locator(
        '[data-testid="graph-sidebar-viewmode-allRelationships"]'
      );
      if (await allBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await allBtn.click();
        await page.waitForTimeout(3_000);
      }
    });

    test('should interact with nodes at 50 contacts', async () => {
      // Accept both the current canvas testid and the Epic 30 Sigma one
      // (`sigma-canvas-container` does not exist on dev yet).
      const container = page
        .locator(
          '[data-testid="graph-mode-canvas"], [data-testid="sigma-canvas-container"]'
        )
        .first();
      await expect(container).toBeVisible();
      const box = await container.boundingBox();
      if (box) {
        await page.mouse.click(
          box.x + box.width * 0.4,
          box.y + box.height * 0.4
        );
        await page.waitForTimeout(1_000);
        await takeNamedScreenshot(page, '50c-05-after-click');

        // Deterministic focus instead of a blind coordinate double-click:
        // clicking no longer expands anything (Story 61.6a), so this captures
        // the focus state — camera framing plus the focus chip — on a node we
        // know exists rather than on whatever happened to be under 45%/45%.
        //
        // Clear focus first. The blind click above may already have landed on a
        // node, and focus has no toggle-off, so a chip left over from *that*
        // click would satisfy the assertions below even if this emit were never
        // handled at all.
        const focusChip = page.locator('[data-testid="graph-focus-chip"]');
        await page.keyboard.press('Escape');
        await expect(focusChip).toBeHidden({ timeout: 10_000 });

        const focused: { error?: string; label?: string } = await page.evaluate(
          () => {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const sigma = (window as any).__pfSigma;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const graph = (window as any).__pfGraph;
            if (!sigma?.emit || !graph?.forEachNode)
              return { error: 'no-sigma' };
            const drawn: string[] = [];
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            graph.forEachNode((id: string, attrs: any) => {
              // The graph `hidden` attribute is not the whole story — the
              // nodeReducer can hide a node the camera would then frame blank.
              if (attrs.hidden) return;
              if (sigma.getNodeDisplayData?.(id)?.hidden) return;
              drawn.push(id);
            });
            const target = drawn[0];
            if (!target) return { error: 'no-visible-nodes' };
            sigma.emit('clickNode', { node: target });
            return { label: String(graph.getNodeAttribute(target, 'label')) };
          }
        );

        // Distinguishes "sigma never mounted" from "every node is decluttered
        // away" — the old `not.toBeNull()` conflated the two.
        expect(focused.error).toBeUndefined();
        await expect(focusChip).toBeVisible({ timeout: 10_000 });
        // Naming the node proves the chip came from THIS emit.
        await expect(focusChip).toContainText(focused.label as string);
        await page.waitForTimeout(3_000);
        await takeNamedScreenshot(page, '50c-06-after-focus');
      }
    });
  });

  // ── Scale test: 200 contacts ─────────────────────────────────────

  test.describe('Scale: 200 contacts, 15 companies', () => {
    test('should seed 200 contacts and render graph', async () => {
      test.setTimeout(600_000); // 10 min — need ~3 rate-limit pauses

      // Switch back to classic mode to seed more data (verified toggle)
      await switchToClassicMode(page);

      const ids = await seedGraphData(page, 200, 15);
      expect(ids.contactIds.length).toBeGreaterThanOrEqual(190);
      expect(ids.companyIds.length).toBeGreaterThanOrEqual(14);
      console.log(
        `  Seeded: ${ids.contactIds.length} contacts, ${ids.companyIds.length} companies, ${ids.tagIds.length} tags`
      );

      await switchToGraphMode(page);

      const stats = await readSidebarStats(page);
      console.log(`  Graph stats: ${stats.nodes} nodes, ${stats.links} links`);

      await takeNamedScreenshot(page, '200c-01-graph-all-relationships');
    });

    test('should handle filter switching at 200 contacts', async () => {
      await expectGraphCanvasVisible(page);

      const workBtn = page.locator(
        '[data-testid="graph-sidebar-viewmode-workRelationships"]'
      );
      if (await workBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await workBtn.click();
        await page.waitForTimeout(3_000);
        await takeNamedScreenshot(page, '200c-02-filter-work');
      }

      const tagBtn = page.locator(
        '[data-testid="graph-sidebar-viewmode-tagLinked"]'
      );
      if (await tagBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await tagBtn.click();
        await page.waitForTimeout(3_000);
        await takeNamedScreenshot(page, '200c-03-filter-tag');
      }

      const allBtn = page.locator(
        '[data-testid="graph-sidebar-viewmode-allRelationships"]'
      );
      if (await allBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await allBtn.click();
        await page.waitForTimeout(3_000);
      }
    });

    test('should handle dark mode at 200 contacts', async () => {
      await page.evaluate(() => document.documentElement.classList.add('dark'));
      await page.waitForTimeout(1_500);
      await takeNamedScreenshot(page, '200c-04-dark-mode');

      const isDark = await page.evaluate(() =>
        document.documentElement.classList.contains('dark')
      );
      expect(isDark).toBe(true);

      await page.evaluate(() =>
        document.documentElement.classList.remove('dark')
      );
      await page.waitForTimeout(500);
    });
  });

  // ── Scale test: 1000 contacts ────────────────────────────────────

  test.describe('Scale: 1000 contacts, 50 companies', () => {
    test('should seed 1000 contacts and render graph', async () => {
      test.setTimeout(1_800_000); // 30 min — need ~15 rate-limit pauses

      // Switch back to classic mode to seed more data (verified toggle)
      await switchToClassicMode(page);

      const ids = await seedGraphData(page, 1000, 50);
      expect(ids.contactIds.length).toBeGreaterThanOrEqual(950);
      expect(ids.companyIds.length).toBeGreaterThanOrEqual(48);
      console.log(
        `  Seeded: ${ids.contactIds.length} contacts, ${ids.companyIds.length} companies, ${ids.tagIds.length} tags`
      );

      await switchToGraphMode(page);

      const stats = await readSidebarStats(page);
      console.log(`  Graph stats: ${stats.nodes} nodes, ${stats.links} links`);

      await takeNamedScreenshot(page, '1000c-01-graph-all-relationships');
    });

    test('should handle filter switching at 1000 contacts', async () => {
      await expectGraphCanvasVisible(page);

      const workBtn = page.locator(
        '[data-testid="graph-sidebar-viewmode-workRelationships"]'
      );
      if (await workBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await workBtn.click();
        await page.waitForTimeout(5_000); // Longer wait for large graphs
        await takeNamedScreenshot(page, '1000c-02-filter-work');
      }

      const tagBtn = page.locator(
        '[data-testid="graph-sidebar-viewmode-tagLinked"]'
      );
      if (await tagBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await tagBtn.click();
        await page.waitForTimeout(5_000);
        await takeNamedScreenshot(page, '1000c-03-filter-tag');
      }

      const allBtn = page.locator(
        '[data-testid="graph-sidebar-viewmode-allRelationships"]'
      );
      if (await allBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await allBtn.click();
        await page.waitForTimeout(5_000);
      }
    });

    test('should render dark mode at 1000 contacts', async () => {
      await page.evaluate(() => document.documentElement.classList.add('dark'));
      await page.waitForTimeout(2_000);
      await takeNamedScreenshot(page, '1000c-04-dark-mode');

      const isDark = await page.evaluate(() =>
        document.documentElement.classList.contains('dark')
      );
      expect(isDark).toBe(true);

      await page.evaluate(() =>
        document.documentElement.classList.remove('dark')
      );
      await page.waitForTimeout(500);
    });
  });

  // ── Final summary ────────────────────────────────────────────────

  test.describe('Summary', () => {
    test('should list all captured screenshots', async () => {
      await takeNamedScreenshot(page, 'final-state');

      const screenshots = fs
        .readdirSync(SCREENSHOT_DIR)
        .filter((f) => f.endsWith('.png'));
      // At minimum the final-state screenshot above must have been written.
      expect(screenshots.length).toBeGreaterThan(0);
      console.log(
        `\n  📁 ${screenshots.length} screenshots saved to ${SCREENSHOT_DIR}/`
      );
      for (const s of screenshots) {
        console.log(`     - ${s}`);
      }
    });
  });
});
