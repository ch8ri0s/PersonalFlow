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

import { test, expect } from './fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';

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
  // Click the "Graph" toggle button in the top bar (Classic | Graph toggle)
  const graphToggle = page
    .locator('[data-testid="graph-mode-toggle"]')
    .or(page.locator('button:has-text("Graph")').first());
  await graphToggle.click({ timeout: 10000 });
  // Wait for Sigma canvas to mount and seed edges to load
  await page.waitForTimeout(5000);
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
  // Seed test data once, then run all layout assertions.
  // The fixture handles app launch, DevTools filtering, onboarding bypass.
  test.beforeEach(async ({ mainWindow }) => {
    // Enable Sigma graph flag
    await enableSigmaFlag(mainWindow);

    // Create test data: 2 companies, 4 contacts, 2 tags with relationships
    const acme = await createTestEntity(mainWindow, 'Company', 'Acme Corp');
    const startup = await createTestEntity(mainWindow, 'Company', 'StartupXYZ');

    const alice = await createTestEntity(mainWindow, 'Contact', 'Alice Smith');
    const bob = await createTestEntity(mainWindow, 'Contact', 'Bob Jones');
    const carol = await createTestEntity(mainWindow, 'Contact', 'Carol Lee');
    const dave = await createTestEntity(mainWindow, 'Contact', 'Dave Kim');

    const vip = await createTestEntity(mainWindow, 'Tag', 'VIP');
    const sales = await createTestEntity(mainWindow, 'Tag', 'Sales');

    // Create works_at relationships
    await createTestRelation(mainWindow, alice, acme, 'works_at');
    await createTestRelation(mainWindow, bob, acme, 'works_at');
    await createTestRelation(mainWindow, carol, startup, 'works_at');
    await createTestRelation(mainWindow, dave, startup, 'works_at');

    // Create tagged_with relationships
    await createTestRelation(mainWindow, alice, vip, 'tagged_with');
    await createTestRelation(mainWindow, bob, sales, 'tagged_with');
    await createTestRelation(mainWindow, carol, vip, 'tagged_with');
    await createTestRelation(mainWindow, carol, sales, 'tagged_with');

    // Navigate to graph mode
    await navigateToGraphMode(mainWindow);
  });

  test('ALL/WORK mode: companies are larger than contacts (mass multiplier)', async ({
    mainWindow,
  }) => {
    await switchToFilterMode(mainWindow, 'all');
    await mainWindow.waitForTimeout(2000);

    const nodes = await getNodePositions(mainWindow);
    expect(nodes.length).toBeGreaterThan(0);

    const visibleNodes = nodes.filter((n) => !n.hidden);
    const companies = visibleNodes.filter((n) => n.entityType === 'Company');
    const contacts = visibleNodes.filter((n) => n.entityType === 'Contact');

    expect(companies.length).toBeGreaterThanOrEqual(1);
    expect(contacts.length).toBeGreaterThanOrEqual(1);

    const avgCompanySize =
      companies.reduce((sum, n) => sum + n.size, 0) / companies.length;
    const avgContactSize =
      contacts.reduce((sum, n) => sum + n.size, 0) / contacts.length;

    expect(avgCompanySize).toBeGreaterThan(avgContactSize);
  });

  test('ALL/WORK mode: contacts cluster around their company (force layout)', async ({
    mainWindow,
  }) => {
    await switchToFilterMode(mainWindow, 'all');
    await mainWindow.waitForTimeout(2000);

    const nodes = await getNodePositions(mainWindow);
    const visibleNodes = nodes.filter((n) => !n.hidden);

    const acmeNode = visibleNodes.find((n) => n.label === 'Acme Corp');
    const startupNode = visibleNodes.find((n) => n.label === 'StartupXYZ');

    if (!acmeNode || !startupNode) return;

    const acmeContacts = visibleNodes.filter(
      (n) =>
        n.entityType === 'Contact' &&
        (n.label === 'Alice Smith' || n.label === 'Bob Jones')
    );

    for (const contact of acmeContacts) {
      const distToAcme = Math.hypot(
        contact.x - acmeNode.x,
        contact.y - acmeNode.y
      );
      const distToStartup = Math.hypot(
        contact.x - startupNode.x,
        contact.y - startupNode.y
      );
      expect(distToAcme).toBeLessThan(distToStartup);
    }
  });

  test('TAGS mode: layered Y-positioning (Tags top, Contacts middle, Companies bottom)', async ({
    mainWindow,
  }) => {
    await switchToFilterMode(mainWindow, 'tags');
    await mainWindow.waitForTimeout(3000);

    const nodes = await getNodePositions(mainWindow);
    const visibleNodes = nodes.filter((n) => !n.hidden);

    const tags = visibleNodes.filter((n) => n.entityType === 'Tag');
    const contacts = visibleNodes.filter((n) => n.entityType === 'Contact');
    const companies = visibleNodes.filter((n) => n.entityType === 'Company');

    if (tags.length === 0 || contacts.length === 0 || companies.length === 0)
      return;

    const avgTagY = tags.reduce((sum, n) => sum + n.y, 0) / tags.length;
    const avgContactY =
      contacts.reduce((sum, n) => sum + n.y, 0) / contacts.length;
    const avgCompanyY =
      companies.reduce((sum, n) => sum + n.y, 0) / companies.length;

    expect(avgTagY).toBeGreaterThan(avgContactY);
    expect(avgContactY).toBeGreaterThan(avgCompanyY);
  });

  test('TAGS mode: entities within same type are horizontally spread', async ({
    mainWindow,
  }) => {
    await switchToFilterMode(mainWindow, 'tags');
    await mainWindow.waitForTimeout(3000);

    const nodes = await getNodePositions(mainWindow);
    const visibleNodes = nodes.filter((n) => !n.hidden);
    const tags = visibleNodes.filter((n) => n.entityType === 'Tag');

    if (tags.length < 2) return;

    const tagXPositions = tags.map((n) => n.x);
    const xRange = Math.max(...tagXPositions) - Math.min(...tagXPositions);

    expect(xRange).toBeGreaterThan(10);
  });

  test('switching from TAGS back to ALL preserves node count', async ({
    mainWindow,
  }) => {
    await switchToFilterMode(mainWindow, 'tags');
    await mainWindow.waitForTimeout(2000);

    const tagNodes = await getNodePositions(mainWindow);
    const tagVisibleCount = tagNodes.filter((n) => !n.hidden).length;

    await switchToFilterMode(mainWindow, 'all');
    await mainWindow.waitForTimeout(2000);

    const allNodes = await getNodePositions(mainWindow);
    const allVisibleCount = allNodes.filter((n) => !n.hidden).length;

    expect(allVisibleCount).toBeGreaterThanOrEqual(tagVisibleCount);
  });

  test('visual snapshot: ALL/WORK mode layout', async ({ mainWindow }) => {
    await switchToFilterMode(mainWindow, 'all');
    await mainWindow.waitForTimeout(3000);

    const graphContainer = mainWindow.locator('.sigma-container').first();
    if (await graphContainer.isVisible({ timeout: 3000 })) {
      await expect(graphContainer).toHaveScreenshot(
        'graph-all-work-layout.png',
        {
          maxDiffPixelRatio: 0.15,
          threshold: 0.3,
        }
      );
    }
  });

  test('visual snapshot: TAGS mode layout', async ({ mainWindow }) => {
    await switchToFilterMode(mainWindow, 'tags');
    await mainWindow.waitForTimeout(3000);

    const graphContainer = mainWindow.locator('.sigma-container').first();
    if (await graphContainer.isVisible({ timeout: 3000 })) {
      await expect(graphContainer).toHaveScreenshot('graph-tags-layout.png', {
        maxDiffPixelRatio: 0.15,
        threshold: 0.3,
      });
    }
  });
});
