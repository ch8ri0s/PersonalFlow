/**
 * Transitive Cluster — end-to-end journey
 *
 * Validates that the deduplication pipeline groups 3+ entities into a single
 * duplicate_group when they pairwise satisfy the similarity threshold.
 *
 * Background: ClusteringService uses UnionFind over the pairwise candidate
 * matches produced by ComparisonService. A pair (A,B) and (B,C) both above
 * threshold should yield a single cluster {A,B,C}, not two 2-member groups.
 *
 * Strategy here: seed three contacts that all share the same email
 * (skip_deduplication=true so they actually land in the DB). Every pair
 * matches at ~1.0 on email, so all three are pairwise above the default
 * 0.85 threshold and UnionFind merges them.
 *
 * What we assert:
 *  1. A duplicate_group surfaces on the Duplicates page after detection.
 *  2. getGroupDetails for the group containing all three seeded IDs
 *     returns >=3 members — proving UnionFind merged the pairwise matches
 *     into a single cluster (rather than producing three 2-member groups).
 *
 * The card-click → NWayMergeView UI path is already covered by
 * duplicate-detection-and-merge.spec.ts; we don't re-assert it here.
 *
 * Tags: @regression @duplicates @transitive
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import { DuplicatesPage } from '../pages';

type IpcResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

type GroupMember = {
  entity_id: string;
};

type GroupDetails = {
  id: string;
  members?: GroupMember[];
};

const SHARED_EMAIL = 'transitive.test@example.com';

const CONTACTS = [
  { first_name: 'Alice', last_name: 'Anderson', email: SHARED_EMAIL },
  { first_name: 'Alicia', last_name: 'Anderson', email: SHARED_EMAIL },
  { first_name: 'Allie', last_name: 'Anderson', email: SHARED_EMAIL },
] as const;

test.describe('Transitive cluster @regression @duplicates @transitive', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should group 3 email-sharing contacts into a single duplicate_group', async ({
    mainWindow,
  }) => {
    // 1. Seed 3 contacts that all share the same email. skip_deduplication
    //    keeps each as its own entity; without it ContactWorkflowService
    //    would auto-merge into a single record at create time.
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
      [...CONTACTS]
    );
    if (!seededIds.ok) {
      throw new Error(`Seeding 3 contacts failed: ${seededIds.reason}`);
    }
    expect(seededIds.value).toHaveLength(3);
    const seededIdSet = new Set(seededIds.value);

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

    // 3. Open the Duplicates page and confirm a card is rendered.
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();
    await duplicatesPage.clickDuplicatesTab();

    const duplicateCards = mainWindow.locator(
      '[data-testid^="duplicate-card-"]'
    );
    await expect(duplicateCards.first()).toBeVisible({ timeout: 10_000 });

    // 4. Look up the duplicate group(s) for Contact entities and find the
    //    one that contains all three of our seeded IDs. We don't assume
    //    "the only group is ours" because previously-seeded data isn't
    //    guaranteed to be absent.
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
            const containsAllTargets = targetIds.every((id) =>
              memberIds.includes(id)
            );
            if (containsAllTargets) {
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
      Array.from(seededIdSet)
    );

    if (!groupHit.ok) {
      throw new Error(`Transitive group lookup failed: ${groupHit.reason}`);
    }

    // 5. The transitive cluster invariant: ALL 3 seeded contacts ended up in
    //    a SINGLE duplicate_group (UnionFind succeeded). If grouping were
    //    pairwise-only, we'd see two 2-member groups instead — the
    //    `containsAllTargets` filter above already eliminates that case.
    expect(groupHit.value.memberCount).toBeGreaterThanOrEqual(3);

    // 6. The card for this group is rendered in the duplicates list.
    //    We don't click into the comparison surface here — that's covered
    //    by duplicate-detection-and-merge.spec.ts; this test's invariant
    //    is the cluster grouping, not the routing decision.
    const targetCard = mainWindow.locator(
      `[data-testid="duplicate-card-${groupHit.value.id}"]`
    );
    await expect(targetCard).toBeVisible({ timeout: 10_000 });
  });
});
