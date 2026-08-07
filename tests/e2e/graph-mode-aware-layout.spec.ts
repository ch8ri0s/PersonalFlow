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
  // Click the "Graph" side of the Classic | Graph toggle in the top bar
  const graphToggle = page.locator('[data-testid="view-mode-graph"]');
  await graphToggle.waitFor({ state: 'visible', timeout: 10000 });
  if ((await graphToggle.getAttribute('aria-checked')) !== 'true') {
    await graphToggle.click();
  }
  await page
    .locator('[data-testid="graph-mode-canvas"]')
    .waitFor({ timeout: 15000 });
  // Wait for the seed population pass to COMPLETE before touching the
  // min-connections filter: mirrorState.seedEdgesLoaded starts false on
  // every graph instance, and the sidebar filter effect is a no-op until
  // it flips — a click that lands too early is silently swallowed.
  // waitForSeedNodes polls for the markBridges() completion stamp, which
  // runs strictly after the seed nodes AND edges are in, so the click
  // below always lands after the filter effect is live.
  await waitForSeedNodes(page);
  // Show all seed nodes regardless of connection count — the click now
  // lands after the filter effect is live.
  await page.locator('[data-testid="graph-sidebar-minconn-0"]').click();
  await waitForStableLayout(page);
}

/** Poll until the seed population pass finished for the current graph.
 * The pass ends with markBridges(), which stamps a boolean `isBridge` on
 * EVERY node (src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers.ts)
 * — so "nodes exist AND all of them carry the stamp" is a reliable
 * completion marker, unlike a bare order>0 check that fires between node
 * arrival and the seed-edge/bridge processing. Same signal as
 * GraphModePage.waitForSeedEdges, minus the need for a known node id. */
async function waitForSeedNodes(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const g = (window as any).__pfGraph;
          if (!g || typeof g.order !== 'number' || g.order === 0) return false;
          let allStamped = true;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          g.forEachNode((_id: string, a: any) => {
            if (typeof a.isBridge !== 'boolean') allStamped = false;
          });
          return allStamped;
        }),
      { timeout: 15000, intervals: [100, 250, 500] }
    )
    .toBe(true);
}

/**
 * Wait until node positions stop changing between two consecutive reads.
 * The mode-aware layout runs a fixed-iteration ForceAtlas2 synchronously,
 * so this settles almost immediately — it replaces fixed sleeps that only
 * guessed at layout completion. Positions are read in graph space (graphology
 * attrs), NOT via sigma's per-frame graphToViewport matrix, so there is no
 * stale-matrix race.
 */
async function waitForStableLayout(page: Page): Promise<void> {
  let prev = '';
  await expect
    .poll(
      async () => {
        const snap = await page.evaluate(() => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const g = (window as any).__pfGraph;
          if (!g || !g.forEachNode) return 'none';
          const parts: string[] = [];
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          g.forEachNode((id: string, a: any) => {
            parts.push(
              `${id}:${Math.round((a.x ?? 0) * 100)},${Math.round(
                (a.y ?? 0) * 100
              )},${a.hidden ? 1 : 0}`
            );
          });
          return parts.sort().join('|');
        });
        const stable = snap !== 'none' && snap === prev;
        prev = snap;
        return stable;
      },
      { timeout: 10000, intervals: [150, 300, 500] }
    )
    .toBe(true);
}

/**
 * Read all node positions from the graphology graph instance.
 * Accesses the graph through React's internal state via a DOM query
 * for the Sigma container, then reads the __graphRef exposed by the hook.
 */
async function getNodePositions(page: Page): Promise<NodePosition[]> {
  return page.evaluate(() => {
    // Access the graphology graph exposed by SigmaGraphCanvas in test mode
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const graph = (window as any).__pfGraph;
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
  // GraphSidebar view-mode buttons (see ViewModeSelector testids)
  const testIdMap: Record<string, string> = {
    all: 'allRelationships',
    work: 'workRelationships',
    tags: 'tagLinked',
  };
  const filterButton = page.locator(
    `[data-testid="graph-sidebar-viewmode-${testIdMap[mode]}"]`
  );
  await filterButton.waitFor({ state: 'visible', timeout: 5000 });
  await filterButton.click();
  // Wait for the re-layout to reflect the new mode instead of a fixed sleep.
  // Companies are hidden in tags mode and visible otherwise — a mode-specific
  // observable that only flips once the layout effect has run.
  const companyPoll = expect.poll(
    () =>
      page.evaluate(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const g = (window as any).__pfGraph;
        if (!g || !g.forEachNode) return -1;
        let visibleCompanies = 0;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        g.forEachNode((_id: string, a: any) => {
          if (a.entityType === 'Company' && !a.hidden) visibleCompanies++;
        });
        return visibleCompanies;
      }),
    { timeout: 10000, intervals: [100, 250, 500] }
  );
  if (mode === 'tags') {
    await companyPoll.toBe(0);
  } else {
    await companyPoll.toBeGreaterThanOrEqual(1);
  }
  await waitForStableLayout(page);
}

// ── Test Suite ──────────────────────────────────────────────────────────────────

test.describe('Graph Mode-Aware Layout — Visual Verification', () => {
  // Seed test data once, then run all layout assertions.
  // The fixture handles app launch, DevTools filtering, onboarding bypass.
  test.beforeEach(async ({ mainWindow }) => {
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

    const nodes = await getNodePositions(mainWindow);
    const visibleNodes = nodes.filter((n) => !n.hidden);

    const acmeNode = visibleNodes.find((n) => n.label === 'Acme Corp');
    const startupNode = visibleNodes.find((n) => n.label === 'StartupXYZ');

    // Both companies are seeded — no silent skip.
    expect(acmeNode).toBeDefined();
    expect(startupNode).toBeDefined();
    if (!acmeNode || !startupNode) return; // type narrowing only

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

  test('TAGS mode: layered Y-positioning (Tags top, Contacts below, Companies hidden)', async ({
    mainWindow,
  }) => {
    await switchToFilterMode(mainWindow, 'tags');

    const nodes = await getNodePositions(mainWindow);
    const visibleNodes = nodes.filter((n) => !n.hidden);

    const tags = visibleNodes.filter((n) => n.entityType === 'Tag');
    const contacts = visibleNodes.filter((n) => n.entityType === 'Contact');
    const companies = visibleNodes.filter((n) => n.entityType === 'Company');

    // Seeded data guarantees tags and tagged contacts exist — no silent skip.
    expect(tags.length).toBeGreaterThanOrEqual(2);
    expect(contacts.length).toBeGreaterThanOrEqual(3);
    // Companies are always hidden in tag mode (camera-extent fix).
    expect(companies).toHaveLength(0);

    const avgTagY = tags.reduce((sum, n) => sum + n.y, 0) / tags.length;
    const avgContactY =
      contacts.reduce((sum, n) => sum + n.y, 0) / contacts.length;

    expect(avgTagY).toBeGreaterThan(avgContactY);
  });

  test('TAGS mode: entities within same type are horizontally spread', async ({
    mainWindow,
  }) => {
    await switchToFilterMode(mainWindow, 'tags');

    const nodes = await getNodePositions(mainWindow);
    const visibleNodes = nodes.filter((n) => !n.hidden);
    const tags = visibleNodes.filter((n) => n.entityType === 'Tag');

    // Two tags are seeded — no silent skip.
    expect(tags.length).toBeGreaterThanOrEqual(2);

    const tagXPositions = tags.map((n) => n.x);
    const xRange = Math.max(...tagXPositions) - Math.min(...tagXPositions);

    expect(xRange).toBeGreaterThan(10);
  });

  test('switching from TAGS back to ALL preserves node count', async ({
    mainWindow,
  }) => {
    // Capture the ALL-mode visible count FIRST so the round-trip can be
    // asserted as an exact restore, not a >= that would also pass if the
    // return to ALL dropped nodes.
    await switchToFilterMode(mainWindow, 'all');
    const initialAllCount = (await getNodePositions(mainWindow)).filter(
      (n) => !n.hidden
    ).length;
    expect(initialAllCount).toBeGreaterThan(0);

    await switchToFilterMode(mainWindow, 'tags');
    const tagVisibleCount = (await getNodePositions(mainWindow)).filter(
      (n) => !n.hidden
    ).length;
    // Tag mode hides companies (and the untagged contact), so it must show
    // strictly fewer nodes than ALL mode with this seed data.
    expect(tagVisibleCount).toBeLessThan(initialAllCount);

    await switchToFilterMode(mainWindow, 'all');
    const restoredAllCount = (await getNodePositions(mainWindow)).filter(
      (n) => !n.hidden
    ).length;
    expect(restoredAllCount).toBe(initialAllCount);
  });

  // NOTE: the former pixel-snapshot tests here matched a `.sigma-container`
  // locator that never existed, so they silently skipped on every run — and
  // ForceAtlas2 layouts are nondeterministic, so pixel baselines would flake.
  // Layout correctness is asserted numerically above; this test only checks
  // the WebGL canvas actually mounted and renders at a real size.
  test('sigma canvas mounts with real dimensions in both modes', async ({
    mainWindow,
  }) => {
    for (const mode of ['all', 'tags'] as const) {
      await switchToFilterMode(mainWindow, mode);

      const container = mainWindow.locator(
        '[data-testid="sigma-canvas-container"]'
      );
      await expect(container).toBeVisible();
      const box = await container.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(300);
      expect(box!.height).toBeGreaterThan(300);
      // Sigma mounts its WebGL layers as child canvases.
      expect(await container.locator('canvas').count()).toBeGreaterThanOrEqual(
        1
      );
    }
  });
});
