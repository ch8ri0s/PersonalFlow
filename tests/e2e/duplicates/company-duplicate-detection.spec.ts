/**
 * Company Duplicate Detection — end-to-end journey
 *
 * The deduplication pipeline supports two entity strategies — Contact (default)
 * and Company. CompanyDeduplicationStrategy weights:
 *   - domain (exact match after normalizeDomain)
 *   - name   (fuzzy token_set_ratio after normalizeCompanyName)
 *
 * "Acme Corp" + "Acme Corporation" sharing domain "acme.com" exercise both:
 *   - domain: 1.0 (identical after normalization)
 *   - name:   ~0.85+ (token_set_ratio handles the Corp/Corporation suffix)
 *
 * We deliberately bypass the contact-workflow upsert (which collapses
 * same-domain contacts onto a single Company entity) by creating the two
 * Company entities directly via kg.entity.create. Contact-workflow
 * implicit-creation gives you ONE Company entity, not the two duplicates
 * needed here.
 *
 * What we assert:
 *  1. After kg.duplicate.findAll({entityType:'Company'}), getGroups returns
 *     at least one Company-typed group.
 *  2. The group's members include both seeded Company IDs.
 *  3. The Duplicates page surfaces the company group when the Companies
 *     filter / tab is active (or via getGroups with entity_type filter).
 *
 * Tags: @regression @duplicates @company
 */
import { test, expect } from '../fixtures/electron-app.fixture';

type IpcResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

type GroupMember = { entity_id: string };
type GroupDetails = { id: string; members?: GroupMember[] };

const COMPANY_A = { name: 'Acme Corp', domain: 'acme.com' };
const COMPANY_B = { name: 'Acme Corporation', domain: 'acme.com' };

test.describe('Company duplicate detection @regression @duplicates @company', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should detect two Company entities sharing a domain as duplicates', async ({
    mainWindow,
  }) => {
    // 1. Create two Company entities directly. We bypass the contact
    //    workflow because it upserts companies by normalized name+domain,
    //    which would collapse our two seeds into a single entity and leave
    //    nothing to deduplicate.
    const seeded = await mainWindow.evaluate(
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

    if (!seeded.ok) {
      throw new Error(`Company seed failed: ${seeded.reason}`);
    }
    const [companyAId, companyBId] = seeded.value;
    expect(companyAId).toBeTruthy();
    expect(companyBId).toBeTruthy();
    expect(companyAId).not.toBe(companyBId);

    // 2. Run detection scoped to Company. The IPC default is Contact, so
    //    we must explicitly pass entityType.
    const detect = await mainWindow.evaluate(async (): Promise<IpcResult> => {
      const kg = (window as unknown as { kg?: any }).kg;
      try {
        const r = await kg.duplicate.findAll({ entityType: 'Company' });
        return { ok: true, value: r };
      } catch (e) {
        return { ok: false, reason: (e as Error).message };
      }
    });
    if (!detect.ok) {
      throw new Error(`Company duplicate.findAll failed: ${detect.reason}`);
    }

    // 3. Locate a duplicate_group containing both seeded Company IDs.
    const groupHit = await mainWindow.evaluate(
      async (
        targetIds: string[]
      ): Promise<IpcResult<{ id: string; memberIds: string[] }>> => {
        const kg = (window as unknown as { kg?: any }).kg;
        try {
          const groupsRes = await kg.duplicate.getGroups({
            filters: { entity_type: 'Company', status: 'pending' },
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
            reason: `No Company duplicate_group contains both seeded IDs (${targetIds.join(', ')})`,
          };
        } catch (e) {
          return { ok: false, reason: (e as Error).message };
        }
      },
      [companyAId, companyBId]
    );

    if (!groupHit.ok) {
      throw new Error(`Company group lookup failed: ${groupHit.reason}`);
    }

    expect(groupHit.value.memberIds).toContain(companyAId);
    expect(groupHit.value.memberIds).toContain(companyBId);
  });
});
