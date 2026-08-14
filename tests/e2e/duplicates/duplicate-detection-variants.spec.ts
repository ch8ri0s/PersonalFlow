/**
 * Duplicate Detection Variants — grouped regression journey
 *
 * Consolidates three previously single-test launches that all exercise the
 * detection/clustering pipeline over freshly-seeded data and mutate nothing
 * destructive. Running them in ONE Electron launch (each was its own launch
 * before) removes two full app boots:
 *
 *  A. Company duplicate detection (was company-duplicate-detection.spec.ts)
 *     Two Company entities sharing a domain group together under the
 *     CompanyDeduplicationStrategy (domain exact + name token_set_ratio).
 *
 *  B. Transitive cluster (was transitive-cluster.spec.ts)
 *     Three contacts sharing one email pairwise-match at ~1.0, so UnionFind
 *     in ClusteringService merges them into a SINGLE 3-member group rather
 *     than three 2-member groups.
 *
 *  C. N-way merge click (was nway-merge-click.spec.ts)
 *     Clicking that same 3-member group routes to NWayMergeView (not
 *     SideBySideComparisonView) and its FieldSelectionPanels render WITH
 *     populated options — the regression guard for the
 *     `transformToCamelCase` bug that rewrote `first_name_options` →
 *     `firstNameOptions` and crashed `options.length` on undefined.
 *
 * B and C reuse the SAME seeded triplet: the transitive assertion is the
 * grouping, the n-way assertion is the click-through UI over that group.
 * The Company (A) and Contact (B/C) datasets are independent (different
 * entity types; detection is scoped by entityType), so they never collide.
 *
 * Tags: @regression @duplicates @company @transitive @nway @merge
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { DuplicatesPage } from '../pages';

type IpcResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

type GroupMember = { entity_id: string };
type GroupDetails = { id: string; members?: GroupMember[] };

const COMPANY_A = { name: 'Acme Corp', domain: 'acme.com' };
const COMPANY_B = { name: 'Acme Corporation', domain: 'acme.com' };

const SHARED_EMAIL = 'variants.cluster.test@example.com';
const TRIPLET = [
  { first_name: 'Alice', last_name: 'Anderson', email: SHARED_EMAIL },
  { first_name: 'Alicia', last_name: 'Anderson', email: SHARED_EMAIL },
  { first_name: 'Allie', last_name: 'Anderson', email: SHARED_EMAIL },
] as const;

/**
 * Find the duplicate_group (of the given entity type) whose members include
 * every one of `targetIds`. Runs entirely in-page against the already
 * populated duplicate_groups table.
 */
async function findGroupContaining(
  window: import('@playwright/test').Page,
  entityType: 'Company' | 'Contact',
  targetIds: string[]
): Promise<IpcResult<{ id: string; memberIds: string[] }>> {
  return window.evaluate(
    async ({
      entityType,
      targetIds,
    }): Promise<IpcResult<{ id: string; memberIds: string[] }>> => {
      const kg = (window as unknown as { kg?: any }).kg;
      try {
        const groupsRes = await kg.duplicate.getGroups({
          filters: { entity_type: entityType, status: 'pending' },
          pagination: { limit: 50, offset: 0 },
          include_members: true,
        });
        const groups: Array<{ id: string }> =
          groupsRes?.data?.groups ?? groupsRes?.groups ?? [];
        for (const g of groups) {
          const detailsRes = await kg.duplicate.getGroup(g.id);
          const details: GroupDetails | undefined =
            detailsRes?.data ?? detailsRes;
          const memberIds = (details?.members ?? []).map((m) => m.entity_id);
          if (targetIds.every((id) => memberIds.includes(id))) {
            return { ok: true, value: { id: g.id, memberIds } };
          }
        }
        return {
          ok: false,
          reason: `No ${entityType} group contains all target IDs (${targetIds.join(', ')})`,
        };
      } catch (e) {
        return { ok: false, reason: (e as Error).message };
      }
    },
    { entityType, targetIds }
  );
}

test.describe('Duplicate detection variants @regression @duplicates @company @transitive @nway @merge', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('detects company + transitive-contact duplicates and renders the n-way merge view', async ({
    mainWindow,
  }) => {
    // ── Seed A: two same-domain Company entities ────────────────────
    // Created directly via kg.entity.create to bypass the contact-workflow
    // upsert (which would collapse both onto a single Company by normalized
    // name+domain, leaving nothing to deduplicate).
    const seededCompanies = await mainWindow.evaluate(
      async (companies): Promise<IpcResult<string[]>> => {
        const kg = (window as unknown as { kg?: any }).kg;
        try {
          const ids: string[] = [];
          for (const c of companies) {
            const r = await kg.entity.create({
              type: 'Company',
              data: { name: c.name, domain: c.domain },
            });
            const id = r?.data?.id;
            if (!id) {
              return {
                ok: false,
                reason: `entity.create missing id for ${c.name} (${JSON.stringify(r?.error ?? r)})`,
              };
            }
            ids.push(id);
          }
          return { ok: true, value: ids };
        } catch (e) {
          return { ok: false, reason: (e as Error).message };
        }
      },
      [COMPANY_A, COMPANY_B]
    );
    if (!seededCompanies.ok) {
      throw new Error(`Company seed failed: ${seededCompanies.reason}`);
    }
    const [companyAId, companyBId] = seededCompanies.value;
    expect(companyAId).toBeTruthy();
    expect(companyBId).toBeTruthy();
    expect(companyAId).not.toBe(companyBId);

    // ── Seed B/C: three email-sharing contacts ──────────────────────
    // skip_deduplication keeps each as its own entity rather than letting
    // ContactWorkflowService auto-merge them at create time.
    const seededContacts = await mainWindow.evaluate(
      async (contacts): Promise<IpcResult<string[]>> => {
        const kg = (window as unknown as { kg?: any }).kg;
        try {
          const ids: string[] = [];
          for (const c of contacts) {
            const r = await kg.workflow.createContact({
              data: { ...c, skip_deduplication: true },
            });
            const id = r?.data?.contact?.id;
            if (!id) {
              return {
                ok: false,
                reason: `createContact missing id for ${c.first_name}`,
              };
            }
            ids.push(id);
          }
          return { ok: true, value: ids };
        } catch (e) {
          return { ok: false, reason: (e as Error).message };
        }
      },
      [...TRIPLET]
    );
    if (!seededContacts.ok) {
      throw new Error(`Contact triplet seed failed: ${seededContacts.reason}`);
    }
    expect(seededContacts.value).toHaveLength(3);

    // ── Run detection for both entity types ─────────────────────────
    const detect = await mainWindow.evaluate(async (): Promise<IpcResult> => {
      const kg = (window as unknown as { kg?: any }).kg;
      try {
        const company = await kg.duplicate.findAll({ entityType: 'Company' });
        const contact = await kg.duplicate.findAll({ entityType: 'Contact' });
        return { ok: true, value: { company, contact } };
      } catch (e) {
        return { ok: false, reason: (e as Error).message };
      }
    });
    if (!detect.ok) {
      throw new Error(`duplicate.findAll failed: ${detect.reason}`);
    }

    // ── Assertion A: the two companies land in one Company group ─────
    const companyGroup = await findGroupContaining(mainWindow, 'Company', [
      companyAId,
      companyBId,
    ]);
    if (!companyGroup.ok) {
      throw new Error(`Company group lookup failed: ${companyGroup.reason}`);
    }
    expect(companyGroup.value.memberIds).toContain(companyAId);
    expect(companyGroup.value.memberIds).toContain(companyBId);

    // ── Assertion B: all three contacts land in ONE ≥3-member group ─
    const contactGroup = await findGroupContaining(
      mainWindow,
      'Contact',
      seededContacts.value
    );
    if (!contactGroup.ok) {
      throw new Error(`Transitive group lookup failed: ${contactGroup.reason}`);
    }
    // UnionFind invariant: three pairwise matches → a single cluster, not
    // three 2-member groups. `findGroupContaining` already required all
    // three IDs in ONE group, and membership must be ≥3.
    expect(contactGroup.value.memberIds.length).toBeGreaterThanOrEqual(3);

    // ── Assertion C: clicking the 3-member group renders NWayMergeView ─
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();
    await duplicatesPage.clickDuplicatesTab();

    const targetCard = mainWindow.locator(
      `[data-testid="duplicate-card-${contactGroup.value.id}"]`
    );
    await expect(targetCard).toBeVisible({ timeout: 10_000 });
    await targetCard.click();

    // 3+ members → NWayMergeView (NOT SideBySideComparisonView).
    const nwayView = mainWindow.locator('[data-testid="nway-merge-view"]');
    await expect(nwayView).toBeVisible({ timeout: 10_000 });
    await expect(
      mainWindow.locator('[data-testid="duplicates-comparison-container"]')
    ).toHaveCount(0);

    // The field-selection panels are the regression target — if
    // firstNameOptions / lastNameOptions / companyOptions had been
    // `undefined` (the original bug), FieldSelectionPanel would have crashed
    // at `options.length` BEFORE these testids hit the DOM.
    await expect(
      mainWindow.locator('[data-testid="field-selection-panel-first_name"]')
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      mainWindow.locator('[data-testid="field-selection-panel-last_name"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="field-selection-panel-company"]')
    ).toBeVisible();

    // The first_name panel must contain at least one selectable option,
    // proving `firstNameOptions` is a populated array. Three distinct first
    // names → ≥3 real options (the `-none` deselect affordance excluded).
    const firstNameOptions = mainWindow.locator(
      '[data-testid^="field-option-first_name-"]'
    );
    const firstNameRealOptions = mainWindow.locator(
      '[data-testid^="field-option-first_name-"]:not([data-testid="field-option-first_name-none"])'
    );
    await expect(firstNameOptions.first()).toBeVisible({ timeout: 5_000 });
    expect(await firstNameRealOptions.count()).toBeGreaterThanOrEqual(3);

    // The merge button must be reachable — confirms the full N-way view
    // rendered without bailing into an error state.
    await expect(
      mainWindow.locator('[data-testid="merge-execute-button"]')
    ).toBeVisible();
  });
});
