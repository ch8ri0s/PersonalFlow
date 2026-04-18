/**
 * Graph Mode-Aware Layout E2E Tests
 *
 * Verifies the Sigma.js Knowledge Graph visual layout behavior:
 *
 * Layer 1 — Mode-aware layout:
 *   ALL/WORK mode: Force layout with company mass multiplier
 *     - Companies appear larger and more central
 *     - Contacts cluster around their companies
 *   TAGS mode: Layered Y-positioning by entity type
 *     - Tags at top (highest Y)
 *     - Contacts in middle
 *     - Companies at bottom (lowest Y)
 *
 * Uses graphology node positions (read via page.evaluate) to verify
 * layout properties without relying on pixel-level screenshot matching.
 */

import {
  test,
  expect,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import {
  launchTestApp,
  waitForAppReady,
  closeTestApp,
} from './helpers/electron-app';

// ── Types ──────────────────────────────────────────────────────────────────────

interface NodePosition {
  id: string;
  x: number;
  y: number;
  size: number;
  entityType: string;
  isSeed: boolean;
  hidden: boolean;
  label: string;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

async function enableSigmaFlag(page: Page): Promise<void> {
  await page.evaluate(async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const kg = (window as any).kg;
    // Use settings.update (kg:settings:update IPC channel)
    await kg.settings.update({ 'experimental.sigmaGraph': true });
  });
}

async function createTestEntity(
  page: Page,
  type: string,
  name: string,
  data: Record<string, string> = {}
): Promise<string> {
  return page.evaluate(
    async ({ type, name, data }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const kg = (window as any).kg;
      const entityData = { ...data, name };
      const result = await kg.entity.create({ type, data: entityData });
      if (!result.success || !result.data) {
        throw new Error(`Failed to create ${type}: ${name} — ${result.error}`);
      }
      return result.data.id as string;
    },
    { type, name, data }
  );
}

async function createTestRelation(
  page: Page,
  fromId: string,
  toId: string,
  relationType: string
): Promise<void> {
  await page.evaluate(
    async ({ fromId, toId, relationType }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const kg = (window as any).kg;
      const result = await kg.relation.create({
        from: fromId,
        to: toId,
        type: relationType,
      });
      if (!result.success) {
        throw new Error(
          `Failed to create relation: ${relationType} — ${result.error}`
        );
      }
    },
    { fromId, toId, relationType }
  );
}

async function navigateToGraphMode(page: Page): Promise<void> {
  // Click the Network nav item
  const networkNav = page.locator('[data-testid="nav-network"]');
  if (await networkNav.isVisible({ timeout: 5000 })) {
    await networkNav.click();
  } else {
    // Fallback: use sidebar text
    const networkText = page.locator('text=Network').first();
    await networkText.click();
  }
  // Wait for graph to render
  await page.waitForTimeout(3000);
}

/**
 * Read all node positions from the graphology graph instance.
 * Accesses the graph through React's internal state via a DOM query
 * for the Sigma container, then reads the __graphRef exposed by the hook.
 */
async function getNodePositions(page: Page): Promise<NodePosition[]> {
  return page.evaluate(() => {
    // Access the graphology graph via React fiber tree.
    // Strategy: find the sigma container element, walk up the React fiber,
    // and locate the MultiGraph instance in the hook chain.
    const sigmaContainer = document.querySelector('.sigma-container');
    if (!sigmaContainer) return [];

    const fiberKey = Object.keys(sigmaContainer).find((k) =>
      k.startsWith('__reactFiber$')
    );
    if (!fiberKey) return [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let fiber = (sigmaContainer as any)[fiberKey];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let graph: any = null;

    // Walk up the fiber tree looking for graphology graph in hook state
    for (let i = 0; i < 50 && fiber; i++) {
      // Check hooks chain for graphology MultiGraph (has forEachNode + order)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let hook = fiber.memoizedState as any;
      while (hook) {
        // useMemo result: [MultiGraph]
        if (
          hook.memoizedState?.[0]?.forEachNode &&
          hook.memoizedState?.[0]?.order !== undefined
        ) {
          graph = hook.memoizedState[0];
          break;
        }
        // Direct ref: { current: MultiGraph }
        if (hook.memoizedState?.current?.forEachNode) {
          graph = hook.memoizedState.current;
          break;
        }
        hook = hook.next;
      }
      if (graph) break;
      fiber = fiber.return;
    }

    if (!graph || !graph.forEachNode) return [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nodes: any[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    graph.forEachNode((id: string, attrs: any) => {
      nodes.push({
        id,
        x: attrs.x ?? 0,
        y: attrs.y ?? 0,
        size: attrs.size ?? 10,
        entityType: attrs.entityType ?? 'Unknown',
        isSeed: attrs.isSeed ?? false,
        hidden: attrs.hidden ?? false,
        label: attrs.label ?? '',
      });
    });
    return nodes;
  });
}

async function switchToFilterMode(
  page: Page,
  mode: 'all' | 'work' | 'tags'
): Promise<void> {
  // The sidebar filter buttons have data-testid or text labels
  const filterMap: Record<string, string> = {
    all: 'All Relationships',
    work: 'Work Relationships',
    tags: 'Tags',
  };
  const filterButton = page
    .locator(`[data-testid="graph-filter-${mode}"]`)
    .or(page.locator(`button:has-text("${filterMap[mode]}")`).first());

  if (await filterButton.isVisible({ timeout: 3000 })) {
    await filterButton.click();
    // Wait for layout to settle
    await page.waitForTimeout(2000);
  }
}

// ── Test Suite ──────────────────────────────────────────────────────────────────

test.describe('Graph Mode-Aware Layout — Visual Verification', () => {
  let electronApp: ElectronApplication;
  let page: Page;

  // Entity IDs created during setup
  let companyAcmeId: string;
  let companyStartupId: string;
  let contactAliceId: string;
  let contactBobId: string;
  let contactCarolId: string;
  let contactDaveId: string;
  let tagVipId: string;
  let tagSalesId: string;

  test.beforeAll(async () => {
    const launched = await launchTestApp({
      disableAI: true,
      verbose: true,
    });
    electronApp = launched.app;
    page = launched.page;

    await waitForAppReady(page, 30000, true);

    // Wait for KG services to be initialized (window.kg.settings available)
    await page.waitForFunction(
      () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const kg = (window as any).kg;
        return kg && kg.settings && typeof kg.settings.update === 'function';
      },
      { timeout: 15000 }
    );

    // Skip onboarding if present
    try {
      const skipButton = page.locator('button:has-text("Skip")');
      if (await skipButton.isVisible({ timeout: 2000 })) {
        await skipButton.click();
        await page.waitForTimeout(1000);
      }
    } catch {
      // No onboarding screen
    }

    // Enable Sigma graph
    await enableSigmaFlag(page);

    // Create test data: 2 companies, 4 contacts, 2 tags with relationships
    companyAcmeId = await createTestEntity(page, 'Company', 'Acme Corp');
    companyStartupId = await createTestEntity(page, 'Company', 'StartupXYZ');

    contactAliceId = await createTestEntity(page, 'Contact', 'Alice Smith');
    contactBobId = await createTestEntity(page, 'Contact', 'Bob Jones');
    contactCarolId = await createTestEntity(page, 'Contact', 'Carol Lee');
    contactDaveId = await createTestEntity(page, 'Contact', 'Dave Kim');

    tagVipId = await createTestEntity(page, 'Tag', 'VIP');
    tagSalesId = await createTestEntity(page, 'Tag', 'Sales');

    // Create works_at relationships
    await createTestRelation(page, contactAliceId, companyAcmeId, 'works_at');
    await createTestRelation(page, contactBobId, companyAcmeId, 'works_at');
    await createTestRelation(
      page,
      contactCarolId,
      companyStartupId,
      'works_at'
    );
    await createTestRelation(page, contactDaveId, companyStartupId, 'works_at');

    // Create tagged_with relationships
    await createTestRelation(page, contactAliceId, tagVipId, 'tagged_with');
    await createTestRelation(page, contactBobId, tagSalesId, 'tagged_with');
    await createTestRelation(page, contactCarolId, tagVipId, 'tagged_with');
    await createTestRelation(page, contactCarolId, tagSalesId, 'tagged_with');
  });

  test.afterAll(async () => {
    await closeTestApp(electronApp);
  });

  test('ALL/WORK mode: companies are larger than contacts (mass multiplier)', async () => {
    await navigateToGraphMode(page);
    await switchToFilterMode(page, 'all');
    await page.waitForTimeout(2000);

    const nodes = await getNodePositions(page);
    expect(nodes.length).toBeGreaterThan(0);

    const visibleNodes = nodes.filter((n) => !n.hidden);
    const companies = visibleNodes.filter((n) => n.entityType === 'Company');
    const contacts = visibleNodes.filter((n) => n.entityType === 'Contact');

    expect(companies.length).toBeGreaterThanOrEqual(1);
    expect(contacts.length).toBeGreaterThanOrEqual(1);

    // Companies should have larger node size than contacts (mass multiplier)
    const avgCompanySize =
      companies.reduce((sum, n) => sum + n.size, 0) / companies.length;
    const avgContactSize =
      contacts.reduce((sum, n) => sum + n.size, 0) / contacts.length;

    expect(avgCompanySize).toBeGreaterThan(avgContactSize);
  });

  test('ALL/WORK mode: contacts cluster around their company (force layout)', async () => {
    const nodes = await getNodePositions(page);
    const visibleNodes = nodes.filter((n) => !n.hidden);

    const acme = visibleNodes.find((n) => n.label === 'Acme Corp');
    const startup = visibleNodes.find((n) => n.label === 'StartupXYZ');

    // Skip if companies not visible (not enough connections for min-connections filter)
    if (!acme || !startup) {
      test.skip();
      return;
    }

    // Contacts working at Acme should be closer to Acme than to StartupXYZ
    const acmeContacts = visibleNodes.filter(
      (n) =>
        n.entityType === 'Contact' &&
        (n.label === 'Alice Smith' || n.label === 'Bob Jones')
    );

    for (const contact of acmeContacts) {
      const distToAcme = Math.hypot(contact.x - acme.x, contact.y - acme.y);
      const distToStartup = Math.hypot(
        contact.x - startup.x,
        contact.y - startup.y
      );
      // Contact should be closer to its own company
      expect(distToAcme).toBeLessThan(distToStartup);
    }
  });

  test('TAGS mode: layered Y-positioning (Tags top, Contacts middle, Companies bottom)', async () => {
    await switchToFilterMode(page, 'tags');
    await page.waitForTimeout(3000); // Wait for layered layout to settle

    const nodes = await getNodePositions(page);
    const visibleNodes = nodes.filter((n) => !n.hidden);

    const tags = visibleNodes.filter((n) => n.entityType === 'Tag');
    const contacts = visibleNodes.filter((n) => n.entityType === 'Contact');
    const companies = visibleNodes.filter((n) => n.entityType === 'Company');

    // Need at least one of each type
    if (tags.length === 0 || contacts.length === 0 || companies.length === 0) {
      test.skip();
      return;
    }

    // Calculate average Y per entity type
    const avgTagY = tags.reduce((sum, n) => sum + n.y, 0) / tags.length;
    const avgContactY =
      contacts.reduce((sum, n) => sum + n.y, 0) / contacts.length;
    const avgCompanyY =
      companies.reduce((sum, n) => sum + n.y, 0) / companies.length;

    // In Sigma, positive Y is upward in graph space.
    // The layered layout assigns bands:
    //   Tags at positive Y (top)
    //   Contacts at Y=0 (middle)
    //   Companies at negative Y (bottom)
    //
    // Tags should have the highest Y, Companies the lowest
    expect(avgTagY).toBeGreaterThan(avgContactY);
    expect(avgContactY).toBeGreaterThan(avgCompanyY);
  });

  test('TAGS mode: entities within same type are horizontally spread', async () => {
    const nodes = await getNodePositions(page);
    const visibleNodes = nodes.filter((n) => !n.hidden);

    const tags = visibleNodes.filter((n) => n.entityType === 'Tag');

    if (tags.length < 2) {
      test.skip();
      return;
    }

    // Tags should be spread horizontally (different X positions)
    const tagXPositions = tags.map((n) => n.x);
    const xRange = Math.max(...tagXPositions) - Math.min(...tagXPositions);

    // With 2+ tags, there should be meaningful horizontal separation
    expect(xRange).toBeGreaterThan(10);
  });

  test('switching from TAGS back to ALL preserves node count', async () => {
    // Get node count in tags mode
    const tagNodes = await getNodePositions(page);
    const tagVisibleCount = tagNodes.filter((n) => !n.hidden).length;

    // Switch back to ALL
    await switchToFilterMode(page, 'all');
    await page.waitForTimeout(2000);

    const allNodes = await getNodePositions(page);
    const allVisibleCount = allNodes.filter((n) => !n.hidden).length;

    // ALL mode should show at least as many nodes as TAGS mode
    // (TAGS mode may hide non-seed nodes without tagged_with edges)
    expect(allVisibleCount).toBeGreaterThanOrEqual(tagVisibleCount);
  });

  test('visual snapshot: ALL/WORK mode layout', async () => {
    await switchToFilterMode(page, 'all');
    await page.waitForTimeout(3000);

    // Take screenshot of the graph area for visual regression
    const graphContainer = page.locator('.sigma-container').first();
    if (await graphContainer.isVisible({ timeout: 3000 })) {
      await expect(graphContainer).toHaveScreenshot(
        'graph-all-work-layout.png',
        {
          maxDiffPixelRatio: 0.15, // Allow 15% pixel diff (force layout is non-deterministic)
          threshold: 0.3,
        }
      );
    }
  });

  test('visual snapshot: TAGS mode layout', async () => {
    await switchToFilterMode(page, 'tags');
    await page.waitForTimeout(3000);

    const graphContainer = page.locator('.sigma-container').first();
    if (await graphContainer.isVisible({ timeout: 3000 })) {
      await expect(graphContainer).toHaveScreenshot('graph-tags-layout.png', {
        maxDiffPixelRatio: 0.15,
        threshold: 0.3,
      });
    }
  });
});
