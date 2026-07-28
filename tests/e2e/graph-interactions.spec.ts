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
 * - Tag view: tags render above their tagged contacts, untagged contacts and
 *   companies are hidden, and hidden nodes are parked at the origin so they
 *   cannot inflate the camera extent.
 * - Double-click on a tag stays in the graph and opens its detail card
 *   (Tag badge + tagged contacts, no "Open in Classic"); Escape closes it.
 * - Focus camera: clicking a node frames its neighborhood (camera ratio
 *   changes, focus chip appears); Escape clears focus, chip and panel and
 *   restores the full visible extent.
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

  test('tag view: tags sit above their tagged contacts; companies and untagged contacts are hidden', async () => {
    await graph.selectViewMode('tagLinked');
    await graph.waitForVisibleTypeCount('Tag', 2);
    // Let the layered layout settle after the seed-edge pass.
    await graph.waitForNodeVisible(seed.contact);

    const visible = await graph.getVisibleNodes();
    const tags = visible.filter((n) => n.type === 'Tag');
    const contacts = visible.filter((n) => n.type === 'Contact');
    const companies = visible.filter((n) => n.type === 'Company');

    expect(tags.map((t) => t.label).sort()).toEqual([
      'Nexus-Lead',
      'Nexus-VIP',
    ]);
    // Only the tagged contacts are visible — Uma Solo is untagged and hidden.
    expect(contacts.map((c) => c.label).sort()).toEqual([
      'Milo Reed',
      'Nora Vale',
    ]);
    // Companies never render in tag mode.
    expect(companies).toHaveLength(0);

    // Tags band strictly above the contacts band (Sigma Y-up).
    const minTagY = Math.min(...tags.map((t) => t.y));
    const maxContactY = Math.max(...contacts.map((c) => c.y));
    expect(minTagY).toBeGreaterThan(maxContactY);

    // No hidden node stranded away from the origin (camera-extent guarantee).
    expect(await graph.getStrandedHiddenNodes()).toEqual([]);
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
});
