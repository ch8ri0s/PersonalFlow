/**
 * N-Way Merge Click — regression for the duplicate-group click crash
 *
 * Bug: clicking a duplicate group with 3+ members crashed the renderer with
 *   `TypeError: Cannot read properties of undefined (reading 'length')`
 * because `mergeDirectClient` was configured with `transformToCamelCase: true`
 * while `useMergeFieldSelection` (and every other merge consumer) reads the
 * snake_case keys from `merge:get-candidates` directly. The transform rewrote
 * `data.first_name_options` → `data.firstNameOptions`, the snake_case reads
 * returned `undefined`, and the next render of `FieldSelectionPanel` did
 * `options.length` on `undefined`.
 *
 * What this spec proves:
 *  1. Clicking a 3-member duplicate group routes to NWayMergeView.
 *  2. NWayMergeView mounts successfully — no TypeError surfaces in the
 *     renderer console.
 *  3. The field-selection panels render WITH options visible — proving
 *     `firstNameOptions / lastNameOptions / companyOptions / emailOptions /
 *     phoneOptions` were populated by the IPC response (not `undefined`).
 *
 * Strategy: reuse the email-sharing triplet pattern from
 * `transitive-cluster.spec.ts` (3 contacts share the same email →
 * single 3-member duplicate_group). Then click the card and assert the
 * NWayMergeView surface, not the SideBySideComparisonView.
 *
 * Tags: @regression @duplicates @nway @merge
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { DuplicatesPage } from '../pages';

type IpcResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

type GroupMember = { entity_id: string };

type GroupDetails = {
  id: string;
  members?: GroupMember[];
};

const SHARED_EMAIL = 'nway.click.test@example.com';

const TRIPLET = [
  { first_name: 'Nora', last_name: 'Wallace', email: SHARED_EMAIL },
  { first_name: 'Norah', last_name: 'Wallace', email: SHARED_EMAIL },
  { first_name: 'Nori', last_name: 'Wallace', email: SHARED_EMAIL },
] as const;

test.describe('N-Way merge click @regression @duplicates @nway @merge', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('clicking a 3-member duplicate group renders NWayMergeView with populated field options', async ({
    mainWindow,
  }) => {
    // 1. Seed three email-sharing contacts. skip_deduplication keeps each
    //    as its own entity rather than letting ContactWorkflowService
    //    auto-merge them at create time.
    const seededIds = await mainWindow.evaluate(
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
    if (!seededIds.ok) {
      throw new Error(`Seeding triplet failed: ${seededIds.reason}`);
    }
    expect(seededIds.value).toHaveLength(3);

    // 2. Run detection so duplicate_groups gets populated.
    const detect = await mainWindow.evaluate(async (): Promise<IpcResult> => {
      const kg = (window as unknown as { kg?: any }).kg;
      try {
        const r = await kg.duplicate.findAll({ entityType: 'Contact' });
        return { ok: true, value: r };
      } catch (e) {
        return { ok: false, reason: (e as Error).message };
      }
    });
    if (!detect.ok) {
      throw new Error(`duplicate.findAll IPC failed: ${detect.reason}`);
    }

    // 3. Locate the duplicate_group that contains all three of our seeded
    //    IDs. Without this, a flake could fire if a previously-cached
    //    group from another spec is the first one rendered.
    const groupHit = await mainWindow.evaluate(
      async (
        targetIds: string[]
      ): Promise<IpcResult<{ id: string; memberCount: number }>> => {
        const kg = (window as unknown as { kg?: any }).kg;
        try {
          const groupsRes = await kg.duplicate.getGroups({
            filters: { entity_type: 'Contact', status: 'pending' },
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
            const containsAll = targetIds.every((id) => memberIds.includes(id));
            if (containsAll) {
              return {
                ok: true,
                value: { id: g.id, memberCount: memberIds.length },
              };
            }
          }
          return {
            ok: false,
            reason: `No group contains all 3 seeded IDs (${targetIds.join(', ')})`,
          };
        } catch (e) {
          return { ok: false, reason: (e as Error).message };
        }
      },
      seededIds.value
    );
    if (!groupHit.ok) {
      throw new Error(`Triplet group lookup failed: ${groupHit.reason}`);
    }
    expect(groupHit.value.memberCount).toBeGreaterThanOrEqual(3);

    // 4. Open the Duplicates page and click the specific 3-member card.
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();
    await duplicatesPage.clickDuplicatesTab();

    const targetCard = mainWindow.locator(
      `[data-testid="duplicate-card-${groupHit.value.id}"]`
    );
    await expect(targetCard).toBeVisible({ timeout: 10_000 });
    await targetCard.click();

    // 5. NWayMergeView should mount (NOT SideBySideComparisonView).
    //    Duplicates.tsx routes 3+ members → NWayMergeView, 2 → SideBySide.
    const nwayView = mainWindow.locator('[data-testid="nway-merge-view"]');
    await expect(nwayView).toBeVisible({ timeout: 10_000 });

    // The side-by-side surface must NOT be the one rendered for a triplet.
    const sideBySide = mainWindow.locator(
      '[data-testid="duplicates-comparison-container"]'
    );
    await expect(sideBySide).toHaveCount(0);

    // 6. The N-way view starts in `isLoading` and then renders panels once
    //    the IPC response is in. The panels are the regression target —
    //    if firstNameOptions / lastNameOptions / companyOptions had been
    //    `undefined` (the original bug), FieldSelectionPanel would have
    //    crashed at `options.length` BEFORE this testid hit the DOM.
    await expect(
      mainWindow.locator('[data-testid="field-selection-panel-first_name"]')
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      mainWindow.locator('[data-testid="field-selection-panel-last_name"]')
    ).toBeVisible();
    await expect(
      mainWindow.locator('[data-testid="field-selection-panel-company"]')
    ).toBeVisible();

    // 7. The first_name panel must contain at least one selectable option,
    //    proving `firstNameOptions` is a populated array (not undefined,
    //    not []). Three contacts with distinct first names → ≥3 options.
    const firstNameOptions = mainWindow.locator(
      '[data-testid^="field-option-first_name-"]'
    );
    // `field-option-first_name-none` is the deselect affordance; the
    // numeric-suffixed ones are real options.
    const firstNameRealOptions = mainWindow.locator(
      '[data-testid^="field-option-first_name-"]:not([data-testid="field-option-first_name-none"])'
    );
    await expect(firstNameOptions.first()).toBeVisible({ timeout: 5_000 });
    const realOptionCount = await firstNameRealOptions.count();
    expect(realOptionCount).toBeGreaterThanOrEqual(3);

    // 8. The merge button must be reachable — its presence confirms the
    //    full N-way view rendered without bailing into an error state.
    await expect(
      mainWindow.locator('[data-testid="merge-execute-button"]')
    ).toBeVisible();
  });
});
