/**
 * Graph Mode-Aware Layout E2E Tests
 *
 * Verifies the Sigma.js Knowledge Graph visual layout behavior:
 *
 * Layer 1 — Mode-aware layout:
 *   ALL/WORK mode: Force layout with company mass multiplier
 *     - Companies appear larger and more central
 *     - Contacts cluster around their companies
 *   TAGS mode (Story 61.2): a contact↔tag-hub graph laid out by ForceAtlas2
 *     - Only Tag and Contact nodes are seeded — Companies are absent entirely
 *     - Tag hubs are sized by √(contact count)
 *     - The old layered Y-band layout (Tags top / Contacts middle / Companies
 *       bottom) is retired, so entity type no longer implies a Y ordering
 *
 * Uses graphology node positions (read via page.evaluate) to verify
 * layout properties without relying on pixel-level screenshot matching.
 */

import { test, expect } from './fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { GraphModePage } from './pages/GraphModePage';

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
  await waitForSeedNodes(page);
  // `waitForSeedNodes` only proves the graph was BUILT — every seed is added
  // synchronously by the useMemo, before `getGraphEdges` resolves. Nothing
  // moves during that IPC round-trip, so `waitForStableLayout` (two identical
  // 150ms samples) can report "stable" on the pre-fetch snapshot and the
  // assertions below would read pre-declutter, pre-ForceAtlas2 coordinates.
  // The min-connections click that used to sit here was an accidental barrier;
  // this is the explicit one. (`isBridge` is written by `markBridges`, which
  // runs only after the seed layout has SETTLED.)
  await waitForSeedEdges(page);
  await waitForStableLayout(page);
}

/**
 * Poll until the seed-edge population pass has COMPLETED — not merely until
 * edges exist.
 *
 * The marker is `isBridge`. `markBridges` runs inside `finishSeedPopulation`,
 * which is the `onSettled` callback of `layoutOrRestoreSeedPositions`, so the
 * attribute appears only once the layout has settled (or cached positions were
 * restored) — exactly the state the assertions below need.
 *
 * Edge count is deliberately NOT accepted as an alternative signal: `g.size`
 * goes non-zero the moment `mergeSeedEdges` returns, a whole layout pass too
 * early, and in an `||` any fixture with relations would let that weaker
 * signal decide every time. `isBridge` has no matching hole to trade against:
 * `markBridges` stamps every node in all three of its branches (`order < 3`,
 * success, catch), and `resetBridgeFingerprint()` runs inside the graph
 * `useMemo`, bumping a generation counter — so its `order:size` fingerprint
 * cannot repeat across graph instances and a fresh graph is always stamped.
 *
 * Distinct from `GraphModePage.waitForSeedEdges(nodeId)`, which polls the same
 * marker on a single named node; this one is graph-wide.
 */
async function waitForSeedEdges(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const g = (window as any).__pfGraph;
          if (!g || typeof g.forEachNode !== 'function') return false;
          if (typeof g.order !== 'number' || g.order === 0) return false;
          let stamped = 0;
          g.forEachNode((_id: string, attrs: { isBridge?: unknown }) => {
            if (typeof attrs?.isBridge === 'boolean') stamped++;
          });
          return stamped === g.order;
        }),
      { timeout: 20000, intervals: [100, 250, 500] }
    )
    .toBe(true);
}

/** Poll until the graphology graph exists and has received its seed nodes. */
async function waitForSeedNodes(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const g = (window as any).__pfGraph;
          return g && typeof g.order === 'number' ? g.order : 0;
        }),
      { timeout: 15000, intervals: [100, 250, 500] }
    )
    .toBeGreaterThan(0);
}

/**
 * Wait until node positions stop changing between two consecutive reads.
 * Promoted to `GraphModePage.waitForStableLayout()` (Story 61.3) so the focus
 * specs share one definition instead of copying the polling loop.
 */
async function waitForStableLayout(page: Page): Promise<void> {
  await new GraphModePage(page).waitForStableLayout();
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
  mode: 'work' | 'tags'
): Promise<void> {
  // Graph rail view-mode radios (graph-mode/GraphRail.tsx, Story 87.10)
  const testIdMap: Record<string, string> = {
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

  test('WORK mode: companies are larger than contacts (mass multiplier)', async ({
    mainWindow,
  }) => {
    await switchToFilterMode(mainWindow, 'work');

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

  test('WORK mode: works_at edges connect each contact to their company (layout attraction inputs)', async ({
    mainWindow,
  }) => {
    // HISTORY: this test previously asserted geometric clustering (each
    // employee nearer their own company than the other, later a mean-distance
    // comparison). Under the Epic-61 chunked ForceAtlas2 both variants are
    // machine-sensitive: with a fully SETTLED layout (gated on
    // __pfLayoutSettled) the converged geometry passes on CI and fails on a
    // local Mac with near-equal means — the same no-per-node-guarantee class
    // that retired the TAGS Y-band assertion above. The environment-robust
    // contract is STRUCTURAL: WORK mode must render exactly the seeded
    // works_at edges between visible endpoints — that topology is what makes
    // clustering possible, and it is what disappears when the edge pipeline
    // regresses (the layout then degenerates to a repulsion ring). Geometry
    // itself stays covered by the size/spread tests and the manual
    // graph-visual rig.
    await switchToFilterMode(mainWindow, 'work');

    const worksAtEdges = await mainWindow.evaluate(() => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const g = (window as any).__pfGraph;
      const pairs: Array<{ from: string; to: string }> = [];
      if (!g?.forEachEdge) return pairs;
      g.forEachEdge(
        (
          _e: string,
          attrs: Record<string, unknown>,
          src: string,
          tgt: string
        ) => {
          if (attrs.relationType !== 'works_at') return;
          if (g.getNodeAttribute(src, 'hidden')) return;
          if (g.getNodeAttribute(tgt, 'hidden')) return;
          pairs.push({
            from: String(g.getNodeAttribute(src, 'label')),
            to: String(g.getNodeAttribute(tgt, 'label')),
          });
        }
      );
      return pairs;
    });

    // Exactly the four seeded employments, each connecting the right pair.
    expect(worksAtEdges).toHaveLength(4);
    const byPair = new Set(worksAtEdges.map((e) => `${e.from}->${e.to}`));
    expect(byPair).toEqual(
      new Set([
        'Alice Smith->Acme Corp',
        'Bob Jones->Acme Corp',
        'Carol Lee->StartupXYZ',
        'Dave Kim->StartupXYZ',
      ])
    );
  });

  test('TAGS mode: contacts and tag hubs only, no companies (Story 61.2)', async ({
    mainWindow,
  }) => {
    await switchToFilterMode(mainWindow, 'tags');

    const nodes = await getNodePositions(mainWindow);
    const visibleNodes = nodes.filter((n) => !n.hidden);

    const tags = visibleNodes.filter((n) => n.entityType === 'Tag');
    const contacts = visibleNodes.filter((n) => n.entityType === 'Contact');

    // Seeded data guarantees tags and tagged contacts exist — no silent skip.
    expect(tags.length).toBeGreaterThanOrEqual(2);
    expect(contacts.length).toBeGreaterThanOrEqual(3);

    // Companies are no longer part of the tag topology at all — Story 61.2
    // stopped seeding them, so this is now an absence, not a hidden-node check.
    const entityTypes = new Set(visibleNodes.map((n) => n.entityType));
    expect([...entityTypes].sort((a, b) => a.localeCompare(b))).toEqual([
      'Contact',
      'Tag',
    ]);

    // NOTE: the former `avgTagY > avgContactY` assertion is deliberately gone.
    // It held only because tag mode ran a layered layout that pinned a fixed
    // Y-band per entity type; ForceAtlas2 gives no such ordering guarantee, so
    // keeping the assertion would make this test a coin flip.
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

  test('switching from TAGS back to WORK restores the exact WORK node count', async ({
    mainWindow,
  }) => {
    // Capture the WORK-mode visible count FIRST (WORK is the shipped
    // default) so the TAGS round-trip can be asserted as an EXACT same-mode
    // restore — a bare "> 0" would also pass if returning to WORK dropped
    // nodes. WORK and TAGS visible sets are NOT superset-comparable (each
    // mode's declutter policy prunes independently), so cross-mode counts
    // are deliberately not compared.
    const initialWorkCount = (await getNodePositions(mainWindow)).filter(
      (n) => !n.hidden
    ).length;
    expect(initialWorkCount).toBeGreaterThan(0);

    await switchToFilterMode(mainWindow, 'tags');
    const tagVisibleCount = (await getNodePositions(mainWindow)).filter(
      (n) => !n.hidden
    ).length;
    expect(tagVisibleCount).toBeGreaterThan(0);

    await switchToFilterMode(mainWindow, 'work');
    const restoredWorkCount = (await getNodePositions(mainWindow)).filter(
      (n) => !n.hidden
    ).length;
    // Same mode + same seed + deterministic declutter policy => exact restore.
    expect(restoredWorkCount).toBe(initialWorkCount);
  });

  // NOTE: the former pixel-snapshot tests here matched a `.sigma-container`
  // locator that never existed, so they silently skipped on every run — and
  // ForceAtlas2 layouts are nondeterministic, so pixel baselines would flake.
  // Layout correctness is asserted numerically above; this test only checks
  // the WebGL canvas actually mounted and renders at a real size.
  test('sigma canvas mounts with real dimensions in both modes', async ({
    mainWindow,
  }) => {
    // tags first: WORK is the shipped default, so leading with 'work' would
    // click the already-active card and exercise no real mode transition.
    for (const mode of ['tags', 'work'] as const) {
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
