/**
 * Graph View Interaction E2E Tests
 *
 * Covers the graph-mode interaction contract end-to-end against the built app:
 *
 * - Work view: expanding a company reveals its employees (bidirectional
 *   network traversal) with correct current/former employment edge state
 *   (derived from the relation's properties.is_current, not the row flag).
 * - Double-click on a company leaves graph mode and opens the classic
 *   company detail page; the Classic/Graph toggle returns to the graph.
 * - Tag view (Story 61.2): only contacts and tag hubs render, every edge is
 *   `tagged_with`, hubs are sized by their tagged-contact count, and a
 *   Tags → Companies → Tags round-trip restores the cached node positions.
 * - Double-click on a tag stays in the graph and opens its detail card
 *   (Tag badge + tagged contacts, no "Open in Classic"); Escape closes it.
 * - Focus camera: clicking a node frames its neighborhood (camera ratio
 *   changes, focus chip appears); Escape clears focus, chip and panel and
 *   restores the full visible extent.
 * - Focus from anywhere (Story 61.4): the classic page's search focuses a
 *   visible match without remounting the graph and flags/no-ops a match that
 *   is hidden in the current mode; a company's member list hops focus to a
 *   contact; and a focused contact is re-focused after a mode switch.
 */

import { test, expect } from './fixtures/electron-app.fixture';
import { GraphModePage } from './pages/GraphModePage';
import type { Page } from '@playwright/test';

// ── Seed helpers (real IPC only, per the e2e seeding contract) ────────────────

async function createEntity(
  page: Page,
  type: string,
  name: string,
  data: Record<string, string> = {}
): Promise<string> {
  return page.evaluate(
    async ({ type, name, data }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const kg = (window as any).kg;
      const result = await kg.entity.create({ type, data: { ...data, name } });
      if (!result.success || !result.data) {
        throw new Error(`Failed to create ${type} ${name}: ${result.error}`);
      }
      return result.data.id as string;
    },
    { type, name, data }
  );
}

async function createRelation(
  page: Page,
  fromId: string,
  toId: string,
  relationType: string,
  properties: Record<string, unknown> = {}
): Promise<void> {
  await page.evaluate(
    async ({ fromId, toId, relationType, properties }) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const kg = (window as any).kg;
      const result = await kg.relation.create({
        from: fromId,
        to: toId,
        type: relationType,
        properties,
      });
      if (!result.success) {
        throw new Error(
          `Failed to create ${relationType} relation: ${result.error}`
        );
      }
    },
    { fromId, toId, relationType, properties }
  );
}

interface GraphSeed {
  currentCo: string;
  formerCo: string;
  contact: string;
  taggedContact: string;
  untaggedContact: string;
  tagVip: string;
  tagLead: string;
}

/** Seed a minimal KG covering both view modes: one contact with a current and
 * a former job, two tags with tagged contacts, and one untagged contact. */
async function seedGraphData(page: Page): Promise<GraphSeed> {
  const currentCo = await createEntity(page, 'Company', 'Nexus Current AG');
  const formerCo = await createEntity(page, 'Company', 'Nexus Former SA');
  const contact = await createEntity(page, 'Contact', 'Nora Vale', {
    first_name: 'Nora',
    last_name: 'Vale',
  });
  const taggedContact = await createEntity(page, 'Contact', 'Milo Reed', {
    first_name: 'Milo',
    last_name: 'Reed',
  });
  const untaggedContact = await createEntity(page, 'Contact', 'Uma Solo', {
    first_name: 'Uma',
    last_name: 'Solo',
  });
  const tagVip = await createEntity(page, 'Tag', 'Nexus-VIP');
  const tagLead = await createEntity(page, 'Tag', 'Nexus-Lead');

  // Employment currency lives in the relation's properties JSON.
  await createRelation(page, contact, currentCo, 'works_at', {
    title: 'CTO',
    start_date: '2024-02-01',
    is_current: true,
  });
  await createRelation(page, contact, formerCo, 'works_at', {
    title: 'Engineer',
    start_date: '2020-01-01',
    end_date: '2024-01-31',
    is_current: false,
  });
  await createRelation(page, contact, tagVip, 'tagged_with');
  await createRelation(page, taggedContact, tagVip, 'tagged_with');
  await createRelation(page, taggedContact, tagLead, 'tagged_with');

  return {
    currentCo,
    formerCo,
    contact,
    taggedContact,
    untaggedContact,
    tagVip,
    tagLead,
  };
}

// ── Classic Network page helpers (Story 61.4) ────────────────────────────────

/** Marker proving the Sigma instance survived a search selection. */
const SIGMA_MARK = 'story-61-4';

/**
 * Open the classic Network page. It has no sidebar entry (intentionally
 * hidden), so navigate by hash — the same pattern as
 * tests/e2e/search/network-semantic-search.spec.ts.
 *
 * The returned page object is `GraphModePage` because its node/camera helpers
 * read `__pfGraph` / `__pfSigma`, which `SigmaGraphCanvas` publishes in BOTH
 * shells; only its `enter()` / toggle helpers are graph-mode specific.
 */
async function openClassicNetwork(page: Page): Promise<GraphModePage> {
  await page.evaluate(() => {
    globalThis.location.hash = '#/network';
  });
  await page
    .locator('[data-testid="page-network"]')
    .waitFor({ timeout: 15_000 });
  return new GraphModePage(page);
}

/** Type a query and click the result row for `entityId`. */
async function pickClassicSearchResult(
  page: Page,
  query: string,
  entityId: string
): Promise<void> {
  await page.locator('[data-testid="page-network-search-input"]').fill(query);
  const row = page.locator(
    `[data-testid="page-network-search-result-${entityId}"]`
  );
  await expect(row).toBeVisible({ timeout: 10_000 });
  await row.click();
}

// ── Tests ─────────────────────────────────────────────────────────────────────

test.describe('Graph view interactions @regression @graph', () => {
  let seed: GraphSeed;
  let graph: GraphModePage;

  test.beforeEach(async ({ mainWindow }) => {
    seed = await seedGraphData(mainWindow);
    graph = new GraphModePage(mainWindow);
    await graph.enter();
  });

  test('work view: full load renders the employee and companies with correct current/former edges (Story 61.1)', async () => {
    await graph.selectViewMode('workRelationships');
    await graph.waitForSeedEdges(seed.formerCo);

    // Company mode is a full load, not expand-on-click (Story 61.1, FR-NG10)
    // — the contact is present immediately, no expand required.
    expect(await graph.getNodeAttrs(seed.contact)).not.toBeNull();
    expect(await graph.getNodeAttrs(seed.currentCo)).not.toBeNull();
    expect(await graph.getNodeAttrs(seed.formerCo)).not.toBeNull();

    // Edge currency derives from properties.is_current: former job renders
    // dashed (isCurrent false), current job solid (isCurrent true).
    const edges = await graph.getWorksAtEdges(seed.contact);
    const named = edges.map((e) => ({
      target:
        e.otherId === seed.formerCo
          ? 'former'
          : e.otherId === seed.currentCo
            ? 'current'
            : e.otherId,
      isCurrent: e.isCurrent,
    }));
    expect(named).toContainEqual({ target: 'former', isCurrent: false });
    expect(named).toContainEqual({ target: 'current', isCurrent: true });
  });

  test('double-click on a company opens its classic detail page; toggle returns to the graph', async ({
    mainWindow,
  }) => {
    await graph.selectViewMode('workRelationships');
    await graph.waitForSeedEdges(seed.currentCo);

    await graph.doubleClickNode(seed.currentCo);

    // Graph mode is left and the classic company detail page renders.
    await graph.canvas.waitFor({ state: 'detached', timeout: 10_000 });
    await expect
      .poll(() => mainWindow.evaluate(() => window.location.hash), {
        timeout: 10_000,
      })
      .toContain(`/companies/${seed.currentCo}`);
    await expect(mainWindow.getByText('Nexus Current AG').first()).toBeVisible({
      timeout: 10_000,
    });

    // Back: the Classic/Graph toggle returns to the graph canvas.
    await graph.backToGraph();
    await expect(graph.canvas).toBeVisible();
  });

  test('tag view: contacts + tag hubs only, tagged_with edges only, hubs sized by contact count (Story 61.2)', async () => {
    await graph.selectGraphNodeMode('tagLinked');
    await graph.waitForVisibleTypeCount('Tag', 2);
    await graph.waitForNodeVisible(seed.contact);
    await graph.waitForStableLayout();

    const visible = await graph.getVisibleNodes();
    const tags = visible.filter((n) => n.type === 'Tag');
    const contacts = visible.filter((n) => n.type === 'Contact');
    const companies = visible.filter((n) => n.type === 'Company');

    expect(tags.map((t) => t.label).sort((a, b) => a.localeCompare(b))).toEqual(
      ['Nexus-Lead', 'Nexus-VIP']
    );
    // Only the tagged contacts are visible — Uma Solo is untagged and hidden.
    expect(
      contacts.map((c) => c.label).sort((a, b) => a.localeCompare(b))
    ).toEqual(['Milo Reed', 'Nora Vale']);
    // Companies are not seeded at all in tag mode any more.
    expect(companies).toHaveLength(0);
    expect(await graph.getNodeAttrs(seed.currentCo)).toBeNull();

    // Every rendered edge is tagged_with — no works_at, no contact↔contact.
    expect(await graph.getVisibleEdgeTypes()).toEqual(['tagged_with']);

    // Hubs sized by √(contact count): Nexus-VIP has 2 tagged contacts,
    // Nexus-Lead has 1.
    const vipSize = (await graph.getNodeAttrs(seed.tagVip))?.size as number;
    const leadSize = (await graph.getNodeAttrs(seed.tagLead))?.size as number;
    expect(vipSize).toBeGreaterThan(leadSize);
  });

  test('mode round-trip restores the cached positions instead of re-laying out (Story 61.2)', async () => {
    await graph.selectGraphNodeMode('tagLinked');
    await graph.waitForVisibleTypeCount('Tag', 2);
    await graph.waitForNodeVisible(seed.contact);
    await graph.waitForStableLayout();

    const sample = async () => {
      const vip = await graph.getNodeAttrs(seed.tagVip);
      const contact = await graph.getNodeAttrs(seed.contact);
      return {
        vip: { x: vip?.x, y: vip?.y },
        contact: { x: contact?.x, y: contact?.y },
      };
    };
    const before = await sample();
    // `getNodeAttrs` returns null for an absent node, and `vip?.x` would then
    // make both samples `{x: undefined, y: undefined}` — an assertion that
    // passes without ever reading a coordinate. Pin them down first.
    expect(typeof before.vip.x).toBe('number');
    expect(typeof before.contact.x).toBe('number');

    // Companies → and back to Tags with no intervening data change.
    await graph.selectGraphNodeMode('workRelationships');
    await graph.waitForSeedEdges(seed.currentCo);
    await graph.selectGraphNodeMode('tagLinked');
    await graph.waitForVisibleTypeCount('Tag', 2);
    await graph.waitForNodeVisible(seed.contact);
    await graph.waitForStableLayout();

    expect(await sample()).toEqual(before);
  });

  test('double-click on a tag stays in the graph and opens its detail card; Escape closes it', async () => {
    await graph.selectViewMode('tagLinked');
    await graph.waitForNodeVisible(seed.tagVip);
    // Let the layered layout settle before computing click coordinates.
    await graph.waitForNodeVisible(seed.contact);

    await graph.doubleClickNode(seed.tagVip);

    // Still in graph mode — tags have no classic detail page.
    await expect(graph.canvas).toBeVisible();

    // The detail card shows the tag with its Tag badge and tagged contacts.
    await graph.nodeDetailOverlay.waitFor({ timeout: 10_000 });
    await expect(graph.nodeDetailOverlay).toContainText('Nexus-VIP');
    await expect(graph.nodeDetailOverlay).toContainText('Tag');
    await expect(graph.nodeDetailOverlay).toContainText('Nora Vale');
    await expect(graph.nodeDetailOverlay).toContainText('Milo Reed');
    // No "Open in Classic" — there is no classic page for tags.
    await expect(
      graph.nodeDetailOverlay.locator('[data-testid="open-in-classic-button"]')
    ).toHaveCount(0);

    // Back: Escape closes the card, the graph stays.
    await graph.dismissNodeDetailOverlay();
    await expect(graph.nodeDetailOverlay).toBeHidden();
    await expect(graph.canvas).toBeVisible();
  });

  test('focus camera: clicking a node frames its neighborhood, Escape restores the full extent (Story 61.3)', async ({
    mainWindow,
  }) => {
    await graph.waitForNodeVisible(seed.contact);
    await graph.waitForSeedEdges(seed.contact);
    await graph.waitForStableLayout();

    const fullExtentRatio = await graph.cameraRatio();

    // Click = commitment: the camera moves and the focus chip appears.
    await graph.clickNodeById(seed.contact);

    await expect(graph.focusChip).toBeVisible({ timeout: 10_000 });
    await expect(graph.focusChip).toContainText('Nora Vale');

    await expect
      .poll(() => graph.cameraRatio(), {
        timeout: 10_000,
        intervals: [200, 400],
      })
      .not.toBe(fullExtentRatio);
    const focusedRatio = await graph.cameraRatio();

    // Escape clears focus, the chip and the details panel as one transition.
    await mainWindow.keyboard.press('Escape');

    await expect(graph.focusChip).toBeHidden({ timeout: 10_000 });
    await expect(graph.nodeDetailOverlay).toBeHidden();
    await expect
      .poll(() => graph.cameraRatio(), {
        timeout: 10_000,
        intervals: [200, 400],
      })
      .not.toBe(focusedRatio);
  });

  // ── Story 61.4: focus from anywhere ───────────────────────────────────────
  //
  // The search ACs drive the CLASSIC Network page: graph mode's own overlay
  // has no production trigger (`openGraphSearch` has no caller), so it is
  // unreachable end-to-end — see deferred-work.md.

  test('classic search: a visible match focuses through the click path, with no graph remount (Story 61.4)', async ({
    mainWindow,
  }) => {
    const classic = await openClassicNetwork(mainWindow);
    await classic.selectGraphNodeMode('workRelationships');
    await classic.waitForNodeVisible(seed.contact);
    await classic.waitForSeedEdges(seed.contact);
    await classic.waitForStableLayout();

    await classic.markSigmaInstance(SIGMA_MARK);
    const fullExtentRatio = await classic.cameraRatio();

    await pickClassicSearchResult(mainWindow, 'Nora', seed.contact);

    // The canvas's own click path ran: chip, panel and camera.
    await expect(classic.focusChip).toBeVisible({ timeout: 10_000 });
    await expect(classic.focusChip).toContainText('Nora Vale');
    await expect
      .poll(() => classic.cameraRatio(), {
        timeout: 10_000,
        intervals: [200, 400],
      })
      .not.toBe(fullExtentRatio);

    // …and the graph was NOT remounted. `handlePickEntity` used to call
    // refresh(), which re-keys the container and throws away Story 61.1's
    // frozen positions on every single search selection.
    expect(await classic.readSigmaInstanceMark()).toBe(SIGMA_MARK);
  });

  test('classic search: a match hidden in the current mode is flagged and selecting it moves nothing (Story 61.4)', async ({
    mainWindow,
  }) => {
    const classic = await openClassicNetwork(mainWindow);
    // Tag mode never seeds Companies, so a Company match has no node at all.
    await classic.selectGraphNodeMode('tagLinked');
    await classic.waitForNodeVisible(seed.contact);
    await classic.waitForStableLayout();

    const ratioBefore = await classic.cameraRatio();

    const searchInput = mainWindow.locator(
      '[data-testid="page-network-search-input"]'
    );
    await searchInput.fill('Nexus Current');

    const row = mainWindow.locator(
      `[data-testid="page-network-search-result-${seed.currentCo}"]`
    );
    await expect(row).toBeVisible({ timeout: 10_000 });

    // AC2: flagged with an accessible name.
    const badge = mainWindow.locator(
      `[data-testid="page-network-search-not-in-view-badge-${seed.currentCo}"]`
    );
    await expect(badge).toBeVisible();
    await expect(badge).toHaveAttribute('aria-label', /.+/);

    await row.click();

    // Deliberate no-op: no camera move, no chip, no selection.
    await expect(classic.focusChip).toBeHidden();
    expect(await classic.cameraRatio()).toBe(ratioBefore);
  });

  test('company member list hops focus to that contact (Story 61.4)', async () => {
    await graph.selectGraphNodeMode('workRelationships');
    await graph.waitForSeedEdges(seed.currentCo);
    await graph.waitForStableLayout();

    // Focus the company — its card lists the employees.
    await graph.clickNodeById(seed.currentCo);
    await graph.nodeDetailOverlay.waitFor({ timeout: 10_000 });
    await expect(graph.focusChip).toContainText('Nexus Current AG', {
      timeout: 10_000,
    });
    const companyRatio = await graph.cameraRatio();

    // AC3: each member is its own control, and activating one hops focus.
    const member = graph.nodeDetailOverlay.locator(
      `[data-testid="node-detail-member-${seed.contact}"]`
    );
    await expect(member).toBeVisible({ timeout: 10_000 });
    await expect(member).toContainText('Nora Vale');
    await member.click();

    await expect(graph.focusChip).toContainText('Nora Vale', {
      timeout: 10_000,
    });
    await expect
      .poll(() => graph.cameraRatio(), {
        timeout: 10_000,
        intervals: [200, 400],
      })
      .not.toBe(companyRatio);
  });

  test('a focused contact is re-focused after switching mode (Story 61.4)', async ({
    mainWindow,
  }) => {
    await graph.selectGraphNodeMode('workRelationships');
    await graph.waitForSeedEdges(seed.contact);
    await graph.waitForStableLayout();

    await graph.clickNodeById(seed.contact);
    await expect(graph.focusChip).toContainText('Nora Vale', {
      timeout: 10_000,
    });

    // Contacts are seeded by BOTH modes, so focus survives the switch — but
    // only once the NEW mode's layout has settled.
    await graph.selectGraphNodeMode('tagLinked');
    await graph.waitForVisibleTypeCount('Tag', 2);
    await graph.waitForNodeVisible(seed.contact);
    await graph.waitForStableLayout();

    await expect(graph.focusChip).toBeVisible({ timeout: 15_000 });
    await expect(graph.focusChip).toContainText('Nora Vale');

    // The camera actually framed the neighborhood rather than the full extent.
    const focusedRatio = await graph.cameraRatio();
    await mainWindow.keyboard.press('Escape');
    await expect(graph.focusChip).toBeHidden({ timeout: 10_000 });
    await expect
      .poll(() => graph.cameraRatio(), {
        timeout: 10_000,
        intervals: [200, 400],
      })
      .not.toBe(focusedRatio);
  });

  test('a focused company clears on a mode switch instead of re-focusing (Story 61.4)', async () => {
    await graph.selectGraphNodeMode('workRelationships');
    await graph.waitForSeedEdges(seed.currentCo);
    await graph.waitForStableLayout();

    await graph.clickNodeById(seed.currentCo);
    await expect(graph.focusChip).toContainText('Nexus Current AG', {
      timeout: 10_000,
    });

    // Tag mode does not seed Companies — selection and panel clear, and the
    // camera frames the new mode's full extent instead.
    await graph.selectGraphNodeMode('tagLinked');

    await expect(graph.focusChip).toBeHidden({ timeout: 15_000 });
    await expect(graph.nodeDetailOverlay).toBeHidden();
  });
});
