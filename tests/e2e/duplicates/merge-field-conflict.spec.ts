/**
 * Merge Field-Conflict + Relation Transfer — end-to-end journey
 *
 * The merge:execute-with-selections IPC carries a fixed field_selections
 * shape: { first_name, last_name, company_id, selected_email_ids,
 * selected_phone_ids, selected_meeting_ids }. For first_name and last_name
 * the value is the *literal string* the user picked from the candidate
 * options (see src/types/merge.ts: "Selected first name value"). For
 * company_id it's an entity ID. For the relation arrays it's the Email /
 * Phone entity IDs to keep.
 *
 * Seeding (local to this spec — richer than helpers/seedDuplicates):
 * the Bob/Robert pair shares the email bob.smith@acme.com (exact-email
 * match makes it a high-confidence duplicate group), and the DUPLICATE
 * additionally carries a second, distinct email (robert.smith@acme.com,
 * its own Email entity) plus a works_at relation to an implicitly-created
 * "Acme Corp" Company entity.
 *
 * What we assert (post-merge):
 *  1. merge:execute-with-selections returns success.
 *  2. kg.entity.get(primaryId) → firstName === "Robert" (duplicate-side
 *     literal wins the field conflict), lastName === "Smith".
 *  3. Relation transfer: the survivor now has a has_email relation to the
 *     duplicate's distinct Email entity (kg.relation.query), and the
 *     projected contact's emails include robert.smith@acme.com.
 *  4. Company selection: the survivor's companyId equals the selected
 *     company entity ID. NOTE: executeWithSelections conveys the company
 *     via the company_id PROPERTY on the survivor (buildFieldUpdateData in
 *     EntityMergeService); mergeRelationsSelectively transfers
 *     has_email/has_phone/has_meeting_id relations — no works_at row
 *     is re-created.
 *  5. The loser is soft-deleted: kg.entity.get(duplicateId) returns no
 *     data (deleted_at is set by the merge's soft delete).
 *
 * Tags: @regression @duplicates @merge @field-conflict
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/electron-app.fixture';
import { DuplicatesPage } from '../pages';

type IpcResult<T = unknown> =
  | { ok: true; value: T }
  | { ok: false; reason: string };

type CreatedRelation = { relation_type: string; to_entity_id: string };

/**
 * Create one contact via window.kg.workflow.createContact (same envelope
 * handling as tests/e2e/helpers/seeders.ts — kept local because this spec
 * needs the full created_relations list, not just works_at company IDs).
 */
async function createContactViaIpc(
  window: Page,
  contactData: Record<string, unknown>
): Promise<{ contactId: string; createdRelations: CreatedRelation[] }> {
  const result = await window.evaluate(async (data): Promise<IpcResult> => {
    const kg = (window as unknown as { kg?: any }).kg;
    if (!kg?.workflow?.createContact) {
      return { ok: false, reason: 'window.kg.workflow.createContact missing' };
    }
    try {
      const r = await kg.workflow.createContact({ data });
      return { ok: true, value: r };
    } catch (e) {
      return { ok: false, reason: (e as Error).message };
    }
  }, contactData);
  if (!result.ok) {
    throw new Error(
      `seedConflictPair: createContact IPC failed: ${result.reason}`
    );
  }

  const envelope = result.value as {
    success: boolean;
    data?: {
      contact: { id: string };
      created_relations: CreatedRelation[];
    };
    error?: string;
  };
  if (!envelope?.success || !envelope.data?.contact?.id) {
    throw new Error(
      `seedConflictPair: createContact returned failure: ${envelope?.error ?? 'no error message'}`
    );
  }
  return {
    contactId: envelope.data.contact.id,
    createdRelations: envelope.data.created_relations ?? [],
  };
}

/**
 * Seed the Bob/Robert conflict pair with relations on the duplicate:
 * - Both share bob.smith@acme.com (one shared Email entity — Email
 *   entities are upserted by address, see ContactRelationsOrchestrator
 *   findOrCreateEmailEntity) so detection stays high-confidence.
 * - The duplicate also gets its own robert.smith@acme.com Email entity
 *   (has_email) and a works_at relation to "Acme Corp".
 * Then runs kg.duplicate.findAll so duplicate_groups is populated.
 */
async function seedConflictPair(window: Page): Promise<{
  primaryId: string;
  duplicateId: string;
  sharedEmailEntityId: string;
  extraEmailEntityId: string;
  companyEntityId: string;
}> {
  const primary = await createContactViaIpc(window, {
    first_name: 'Bob',
    last_name: 'Smith',
    email: 'bob.smith@acme.com',
    // Disable auto-deduplication so both records land in the DB and can
    // be surfaced by the duplicate-detection workflow under test.
    skip_deduplication: true,
  });
  const sharedEmailEntityId = primary.createdRelations.find(
    (r) => r.relation_type === 'has_email'
  )?.to_entity_id;
  if (!sharedEmailEntityId) {
    throw new Error('seedConflictPair: primary has no has_email relation');
  }

  const duplicate = await createContactViaIpc(window, {
    first_name: 'Robert',
    last_name: 'Smith',
    // Legacy single-email field: shared address → reuses the primary's
    // Email entity, keeping the pair an exact-email duplicate match.
    email: 'bob.smith@acme.com',
    // Modern array field: a second, DISTINCT Email entity that only the
    // duplicate is linked to — the relation-transfer subject.
    emails: [{ address: 'robert.smith@acme.com', type: 'work' }],
    // Implicit Company upsert + works_at relation (same mechanism the
    // shared seeders rely on for seedMinimal).
    company: 'Acme Corp',
    skip_deduplication: true,
  });
  const dupEmailIds = duplicate.createdRelations
    .filter((r) => r.relation_type === 'has_email')
    .map((r) => r.to_entity_id);
  const extraEmailEntityId = dupEmailIds.find(
    (id) => id !== sharedEmailEntityId
  );
  const companyEntityId = duplicate.createdRelations.find(
    (r) => r.relation_type === 'works_at'
  )?.to_entity_id;
  if (!extraEmailEntityId) {
    throw new Error(
      'seedConflictPair: duplicate has no distinct has_email relation'
    );
  }
  if (!companyEntityId) {
    throw new Error('seedConflictPair: duplicate has no works_at relation');
  }

  // Run full duplicate detection so duplicate_groups is populated.
  const detectResult = await window.evaluate(async (): Promise<IpcResult> => {
    const kg = (window as unknown as { kg?: any }).kg;
    if (!kg?.duplicate?.findAll) {
      return { ok: false, reason: 'window.kg.duplicate.findAll missing' };
    }
    try {
      const r = await kg.duplicate.findAll({ entityType: 'Contact' });
      return { ok: true, value: r };
    } catch (e) {
      return { ok: false, reason: (e as Error).message };
    }
  });
  if (!detectResult.ok) {
    throw new Error(
      `seedConflictPair: duplicate.findAll IPC failed: ${detectResult.reason}`
    );
  }

  return {
    primaryId: primary.contactId,
    duplicateId: duplicate.contactId,
    sharedEmailEntityId,
    extraEmailEntityId,
    companyEntityId,
  };
}

test.describe('Merge field-conflict @regression @duplicates @merge @field-conflict', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('should adopt the duplicate-side value for a conflicting scalar field and transfer its relations', async ({
    mainWindow,
  }) => {
    // 1. Seed the Bob/Robert conflict pair — the duplicate carries a
    //    distinct email and a works_at company relation (see helper).
    const {
      primaryId,
      duplicateId,
      sharedEmailEntityId,
      extraEmailEntityId,
      companyEntityId,
    } = await seedConflictPair(mainWindow);

    // Sanity: pre-merge the primary's firstName is "Bob".
    // Note: kg.entity.get goes through a projection that flattens the
    // Entity into a Contact-shaped object with camelCase keys
    // (firstName, lastName, companyId, emails, ...) — not raw properties.
    const beforeFirstName = await mainWindow.evaluate(
      async (id: string): Promise<string | undefined> => {
        const kg = (window as unknown as { kg?: any }).kg;
        const r = await kg.entity.get({ id });
        const e = r?.data ?? r;
        return e?.firstName;
      },
      primaryId
    );
    expect(beforeFirstName).toBe('Bob');

    // 2. Resolve the duplicate group ID for the Bob/Robert pair.
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.assertLoaded();
    await duplicatesPage.clickDuplicatesTab();

    const duplicateCards = mainWindow.locator(
      '[data-testid^="duplicate-card-"]'
    );
    await expect(duplicateCards.first()).toBeVisible({ timeout: 10_000 });

    const groupId = await mainWindow.evaluate(
      async (targetIds: string[]): Promise<string> => {
        const kg = (window as unknown as { kg?: any }).kg;
        const groupsRes = await kg.duplicate.getGroups({
          filters: { entity_type: 'Contact', status: 'pending' },
          pagination: { limit: 50, offset: 0 },
          include_members: true,
        });
        const groups: Array<{ id: string }> =
          groupsRes?.data?.groups ?? groupsRes?.groups ?? [];
        for (const g of groups) {
          const detailsRes = await kg.duplicate.getGroup(g.id);
          const details = detailsRes?.data ?? detailsRes;
          const memberIds = (details?.members ?? []).map(
            (m: { entity_id: string }) => m.entity_id
          );
          if (targetIds.every((id) => memberIds.includes(id))) {
            return g.id;
          }
        }
        return '';
      },
      [primaryId, duplicateId]
    );
    if (!groupId) {
      throw new Error(
        'No duplicate_group found containing the Bob/Robert pair'
      );
    }

    // 3. Execute merge with first_name pinned to the *duplicate* (Robert),
    //    keeping BOTH email entities and the duplicate's company.
    const mergeResult = await mainWindow.evaluate(
      async (params): Promise<IpcResult> => {
        const kg = (window as unknown as { kg?: any }).kg;
        try {
          const r = await kg.merge.executeWithSelections({
            duplicate_group_id: params.groupId,
            representative_entity_id: params.primaryId,
            duplicate_entity_ids: [params.duplicateId],
            field_selections: {
              // Field-conflict resolution: pick the duplicate's literal
              // first_name value over the primary's. Both rows agree on
              // last_name, so either value works there.
              first_name: 'Robert',
              last_name: 'Smith',
              company_id: params.companyEntityId,
              selected_email_ids: [
                params.sharedEmailEntityId,
                params.extraEmailEntityId,
              ],
              selected_phone_ids: [],
              selected_meeting_ids: [],
            },
          });
          return { ok: true, value: r };
        } catch (e) {
          return { ok: false, reason: (e as Error).message };
        }
      },
      {
        groupId,
        primaryId,
        duplicateId,
        sharedEmailEntityId,
        extraEmailEntityId,
        companyEntityId,
      }
    );
    if (!mergeResult.ok) {
      throw new Error(`merge IPC failed: ${mergeResult.reason}`);
    }
    const envelope = mergeResult.value as {
      success?: boolean;
      error?: string;
    };
    if (envelope?.success === false) {
      throw new Error(`merge returned failure: ${envelope.error ?? 'unknown'}`);
    }

    // 4. Read back the surviving primary and assert the field-conflict
    //    resolution + company selection wired through to the persisted row.
    const after = await mainWindow.evaluate(
      async (
        id: string
      ): Promise<
        | {
            firstName?: string;
            lastName?: string;
            companyId?: string | null;
            emailAddresses: string[];
          }
        | undefined
      > => {
        const kg = (window as unknown as { kg?: any }).kg;
        const r = await kg.entity.get({ id });
        const e = r?.data ?? r;
        if (!e) return undefined;
        return {
          firstName: e.firstName,
          lastName: e.lastName,
          companyId: e.companyId,
          emailAddresses: (e.emails ?? []).map(
            (em: { email?: string }) => em.email
          ),
        };
      },
      primaryId
    );

    expect(
      after?.firstName,
      'merged primary should adopt duplicate-side first_name'
    ).toBe('Robert');
    expect(after?.lastName, 'last_name was congruent — kept as Smith').toBe(
      'Smith'
    );
    expect(
      after?.companyId,
      'company selection persists as the survivor company_id'
    ).toBe(companyEntityId);
    expect(
      after?.emailAddresses,
      'survivor carries the duplicate-only email after relation transfer'
    ).toContain('robert.smith@acme.com');

    // 5. Relation-level proof of the transfer: the survivor now owns a
    //    has_email relation to the duplicate's distinct Email entity.
    const survivorEmailTargets = await mainWindow.evaluate(
      async (id: string): Promise<string[]> => {
        const kg = (window as unknown as { kg?: any }).kg;
        const r = await kg.relation.query({
          from_entity_id: id,
          relation_type: 'has_email',
        });
        const relations: Array<{ to_entity_id: string }> = r?.data ?? [];
        return relations.map((rel) => rel.to_entity_id);
      },
      primaryId
    );
    expect(
      survivorEmailTargets,
      'has_email relation to the duplicate-only Email entity moved to the survivor'
    ).toContain(extraEmailEntityId);

    // 6. The loser is soft-deleted: entity get returns no data because
    //    the merge's soft delete sets deleted_at (and is_current=0).
    const loserStillReadable = await mainWindow.evaluate(
      async (id: string): Promise<boolean> => {
        const kg = (window as unknown as { kg?: any }).kg;
        const r = await kg.entity.get({ id });
        return Boolean(r?.data);
      },
      duplicateId
    );
    expect(
      loserStillReadable,
      'merged duplicate must be soft-deleted (entity get returns no data)'
    ).toBe(false);
  });
});
