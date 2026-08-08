/**
 * Bulk Tag Add/Remove Tests
 *
 * Closes gap-review item #12 (deferred-work.md, 2026-08-08 MED section):
 * bulk tag add/remove had ZERO e2e coverage. The behavior class pinned here
 * is SELECTION SCOPE — a bulk tag operation must touch exactly the selected
 * contacts and nothing else (the historical bug class was row-index-keyed
 * selection applying bulk actions to the wrong contacts, audit finding "f").
 *
 * Persistence contract under test (all verified against handler source):
 * - Toolbar `bulk-actions-add-tags` opens BulkAddTagsDialog
 *   (`bulk-add-tags-dialog`); confirm calls contactClient.bulkUpdateTags →
 *   channel `contact:bulkUpdateTags` (snake_case `contact_ids` at the
 *   boundary — schemas.workflow.bulkUpdateTags). The handler
 *   (contactBulkOperationsHandlers.ts) dual-writes: `properties.tags` on
 *   each entity via updateEntity, then tagged_with relations via
 *   TagNormalizationService.normalizeEntityTags.
 * - Toolbar `bulk-actions-remove-tags` opens BulkRemoveTagsDialog
 *   (`bulk-remove-tags-dialog`), whose available badges come from
 *   `contact:getAvailableTags` (SQL over properties.tags of ALL contacts).
 * - Read-back channels: `kg:entity:getByType` (Contact projection returns
 *   flat `tags: string[]` — transformEntityToContact:163) and
 *   `kg:relation:query` (defaults to is_current=1 rows —
 *   RelationQueryRepository.queryRelations).
 *
 * Success signal (no sampling): the dialog closes AND the bulk toolbar
 * unmounts — handleBulkUpdateTags/handleBulkRemoveTags clear the selection
 * ONLY when the IPC result is successful, so toolbar disappearance is a
 * genuine completion gate, not a timeout race.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Locator, Page } from '@playwright/test';
import { ContactsListPage } from '../pages';
import { seedMinimal } from '../helpers/seeders';

const ROW_SELECT_PREFIX = 'virtualized-contact-table-select-';
const SELECT_ALL_TESTID = 'virtualized-contact-table-select-all';

/** The per-row checkbox for a specific seeded contact id. */
function rowCheckbox(window: Page, contactId: string): Locator {
  return window.locator(`[data-testid="${ROW_SELECT_PREFIX}${contactId}"]`);
}

/** Every per-row checkbox, excluding the header select-all. */
function rowCheckboxes(window: Page): Locator {
  return window.locator(
    `[data-testid^="${ROW_SELECT_PREFIX}"]:not([data-testid="${SELECT_ALL_TESTID}"])`
  );
}

/** The tags cell for a contact row (only rendered when the contact has tags). */
function tagsCell(window: Page, contactId: string): Locator {
  return window.locator(
    `[data-testid="virtualized-contact-table-tags-${contactId}"]`
  );
}

/**
 * Read back every Contact's flat `tags` array from the DB via the same
 * channel the contacts page uses. Raw kg.invoke does NO key transform, so
 * this sees the projected backend shape (flat camelCase contact with
 * `tags: string[]` — transformEntityToContact).
 */
async function readContactTags(window: Page): Promise<Map<string, string[]>> {
  const rows = (await window.evaluate(async () => {
    const result = await globalThis.kg.invoke('kg:entity:getByType', {
      type: 'Contact',
      limit: 200,
      lightweight: false,
    });
    const data = result?.data as { entities?: unknown[] } | undefined;
    const entities = (data?.entities ?? []) as Array<Record<string, unknown>>;
    return entities.map((e) => ({
      id: e.id as string,
      tags: (e.tags ?? []) as string[],
    }));
  })) as Array<{ id: string; tags: string[] }>;
  return new Map(rows.map((r) => [r.id, r.tags]));
}

/**
 * Read back each given contact's ACTIVE (is_current=1) tagged_with
 * relations, resolved to the target Tag entity's name. kg:relation:query
 * filters is_current=1 by default (RelationQueryRepository.queryRelations),
 * so a soft-deleted relation correctly disappears from this read.
 */
async function readTaggedWithByContact(
  window: Page,
  contactIds: string[]
): Promise<Map<string, string[]>> {
  const result = (await window.evaluate(async (ids) => {
    // Resolve Tag entity id → tag name first (raw entities, no projection).
    const tagResult = await globalThis.kg.invoke('kg:entity:getByType', {
      type: 'Tag',
      limit: 200,
    });
    const tagData = tagResult?.data as { entities?: unknown[] } | undefined;
    const tagEntities = (tagData?.entities ?? []) as Array<
      Record<string, unknown>
    >;
    const tagNameById = new Map<string, string>();
    for (const t of tagEntities) {
      const props = (t.properties ?? {}) as Record<string, unknown>;
      const name = (props.name as string) ?? (t.name as string) ?? '';
      tagNameById.set(t.id as string, name);
    }

    const out: Array<{ id: string; tagNames: string[] }> = [];
    for (const id of ids) {
      const relResult = await globalThis.kg.invoke('kg:relation:query', {
        from_entity_id: id,
        relation_type: 'tagged_with',
      });
      const rels = (relResult?.data ?? []) as Array<Record<string, unknown>>;
      out.push({
        id,
        tagNames: rels.map(
          (r) =>
            tagNameById.get(r.to_entity_id as string) ??
            `<unknown tag entity ${String(r.to_entity_id)}>`
        ),
      });
    }
    return out;
  }, contactIds)) as Array<{ id: string; tagNames: string[] }>;
  return new Map(result.map((r) => [r.id, r.tagNames]));
}

/** Reload the window and re-land on the contacts list (DB-state assertion). */
async function reloadContactsPage(
  window: Page,
  contactsPage: ContactsListPage
): Promise<void> {
  await window.reload();
  await window.locator('#root:not(:empty)').waitFor({ timeout: 15_000 });
  await contactsPage.navigate();
  await contactsPage.assertLoaded();
}

test.describe('Bulk Tag Operations @regression @workflows', () => {
  let contactsPage: ContactsListPage;
  let seededContactIds: string[];

  test.beforeEach(async ({ mainWindow }) => {
    // 10 seeded contacts (none carries any tag — SEED_CONTACTS has no tags
    // field, so every tag observed below was written by this spec).
    const seeded = await seedMinimal(mainWindow);
    seededContactIds = seeded.contactIds;
    contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
  });

  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
      // Playwright's page.evaluate after a reload trips the app's CSP
      // violation reporter with blockedURI "eval" — test-harness noise from
      // raw kg.invoke probes post-reload, not a product CSP regression.
      /CSP Violation Detected.*blockedURI: eval/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('bulk add applies a new tag to exactly the 2 selected contacts (DB + relation read-back)', async ({
    mainWindow,
  }) => {
    const TAG = 'e2e-vip';
    const tagged = seededContactIds.slice(0, 2);
    const untagged = seededContactIds.slice(2);

    // Select exactly 2 contacts by id.
    for (const id of tagged) {
      await rowCheckbox(mainWindow, id).check();
    }
    await expect(
      mainWindow.locator('[data-testid="bulk-actions-count"]')
    ).toContainText('2');

    // Toolbar → Add Tags dialog.
    await mainWindow.locator('[data-testid="bulk-actions-add-tags"]').click();
    const dialog = mainWindow.locator('[data-testid="bulk-add-tags-dialog"]');
    await expect(dialog).toBeVisible({ timeout: 5000 });

    // Type a NEW tag and stage it. The default operation is 'add'
    // (BulkAddTagsDialog resets operation to 'add' on open).
    await dialog.locator('[data-testid="tag-input"]').fill(TAG);
    await dialog.locator('[data-testid="add-tag-button"]').click();
    await expect(
      dialog.locator('[data-testid="selected-tags"]').getByText(TAG, {
        exact: true,
      })
    ).toBeVisible();

    await dialog.locator('[data-testid="bulk-tags-confirm"]').click();
    await expect(dialog).not.toBeVisible({ timeout: 15_000 });
    // Selection is cleared ONLY on a successful IPC result
    // (handleBulkUpdateTags) — toolbar unmount is the success gate.
    await expect(
      mainWindow.locator('[data-testid="bulk-actions-toolbar"]')
    ).toHaveCount(0, { timeout: 10_000 });

    // DB read-back layer 1 — properties.tags (projected flat `tags`):
    // exactly the 2 selected contacts carry EXACTLY ['e2e-vip']; the other
    // 8 keep an empty tag list. Exact-value asserts, not containment.
    const tagsById = await readContactTags(mainWindow);
    expect(tagsById.size).toBe(10);
    for (const id of tagged) {
      expect(tagsById.get(id), `selected contact ${id}`).toEqual([TAG]);
    }
    for (const id of untagged) {
      expect(tagsById.get(id), `unselected contact ${id}`).toEqual([]);
    }

    // DB read-back layer 2 — tagged_with graph relations: each selected
    // contact has exactly one ACTIVE tagged_with relation and it points at
    // a Tag entity named 'e2e-vip'; every unselected contact has zero.
    // (Asserted per-contact by tag NAME, not by a shared Tag-entity id:
    // the handler builds one TagNormalizationService per contact inside a
    // Promise.all batch, so two selected contacts may race findOrCreateTag.)
    const relationsById = await readTaggedWithByContact(
      mainWindow,
      seededContactIds
    );
    for (const id of tagged) {
      expect(relationsById.get(id), `tagged_with of ${id}`).toEqual([TAG]);
    }
    for (const id of untagged) {
      expect(relationsById.get(id), `tagged_with of ${id}`).toEqual([]);
    }

    // UI layer after reload (DB state, not renderer state): the table's
    // tags column renders the tag badge for the 2 tagged contacts and no
    // tags cell at all for the untagged 8 (cell testid only renders when
    // the contact has tags — useContactTableColumns).
    await reloadContactsPage(mainWindow, contactsPage);
    await expect(rowCheckboxes(mainWindow)).toHaveCount(10, {
      timeout: 10_000,
    });
    for (const id of tagged) {
      await expect(tagsCell(mainWindow, id)).toContainText(TAG);
    }
    for (const id of untagged) {
      await expect(tagsCell(mainWindow, id)).toHaveCount(0);
    }
  });

  test('bulk remove strips the tag from ONLY the selected contacts (scope-bleed pin)', async ({
    mainWindow,
  }) => {
    const SCOPE_TAG = 'e2e-scope';
    const KEEPER_TAG = 'e2e-keeper';
    // A and B get the tag and are selected for removal; C shares the same
    // tag but is NOT selected — the scope-bleed pin is that C keeps it.
    const [contactA, contactB, contactC] = seededContactIds;
    const others = seededContactIds.slice(3);

    // Seed tags via the same channels the UI uses (raw kg.invoke — no key
    // transform, snake_case at the boundary). Hard-assert the seeding took:
    // a silent seed failure must fail the test here, not downstream.
    const seedRes = (await mainWindow.evaluate(
      async (args) => {
        const bulk = await globalThis.kg.invoke('contact:bulkUpdateTags', {
          contact_ids: args.scopeIds,
          tags: [args.scopeTag],
          operation: 'add',
        });
        const single = await globalThis.kg.invoke('contact:updateTags', {
          contact_id: args.keeperId,
          tags: [args.keeperTag],
          operation: 'add',
        });
        return { bulk, single };
      },
      {
        scopeIds: [contactA, contactB, contactC],
        scopeTag: SCOPE_TAG,
        keeperId: contactC,
        keeperTag: KEEPER_TAG,
      }
    )) as {
      bulk: { success: boolean; data?: { successful?: number } };
      single: { success: boolean; data?: { tags?: string[] } };
    };
    expect(seedRes.bulk.success).toBe(true);
    expect(seedRes.bulk.data?.successful).toBe(3);
    expect(seedRes.single.success).toBe(true);
    expect(seedRes.single.data?.tags).toEqual([SCOPE_TAG, KEEPER_TAG]);

    // Select exactly A and B (NOT C).
    await rowCheckbox(mainWindow, contactA).check();
    await rowCheckbox(mainWindow, contactB).check();
    await expect(
      mainWindow.locator('[data-testid="bulk-actions-count"]')
    ).toContainText('2');

    // Toolbar → Remove Tags dialog. Available badges are fed by
    // contact:getAvailableTags (aggregated over ALL contacts' tags), so
    // both seeded tags must appear.
    await mainWindow
      .locator('[data-testid="bulk-actions-remove-tags"]')
      .click();
    const dialog = mainWindow.locator(
      '[data-testid="bulk-remove-tags-dialog"]'
    );
    await expect(dialog).toBeVisible({ timeout: 5000 });
    const available = dialog.locator('[data-testid="available-remove-tags"]');
    await expect(available.getByText(SCOPE_TAG, { exact: true })).toBeVisible({
      timeout: 5000,
    });
    await expect(
      available.getByText(KEEPER_TAG, { exact: true })
    ).toBeVisible();

    // Stage ONLY the scope tag for removal, then confirm.
    await available.getByText(SCOPE_TAG, { exact: true }).click();
    await expect(
      dialog
        .locator('[data-testid="selected-remove-tags"]')
        .getByText(SCOPE_TAG, { exact: true })
    ).toBeVisible();
    await dialog.locator('[data-testid="bulk-remove-tags-confirm"]').click();
    await expect(dialog).not.toBeVisible({ timeout: 15_000 });
    // Success gate — selection cleared only on success (handleBulkRemoveTags).
    await expect(
      mainWindow.locator('[data-testid="bulk-actions-toolbar"]')
    ).toHaveCount(0, { timeout: 10_000 });

    // DB read-back: A and B lost the tag entirely; C (same tag, NOT
    // selected) keeps BOTH its tags untouched; the other 7 stay untagged.
    // This is the scope-bleed pin — a remove that leaks past the selection
    // (e.g. "remove from every contact carrying the tag") fails on C.
    const tagsById = await readContactTags(mainWindow);
    expect(tagsById.size).toBe(10);
    expect(tagsById.get(contactA), 'selected contact A').toEqual([]);
    expect(tagsById.get(contactB), 'selected contact B').toEqual([]);
    expect(tagsById.get(contactC), 'UNSELECTED contact C').toEqual([
      SCOPE_TAG,
      KEEPER_TAG,
    ]);
    for (const id of others) {
      expect(tagsById.get(id), `untouched contact ${id}`).toEqual([]);
    }

    // UI after reload: C still renders both tag badges; A and B render no
    // tags cell at all.
    await reloadContactsPage(mainWindow, contactsPage);
    await expect(rowCheckboxes(mainWindow)).toHaveCount(10, {
      timeout: 10_000,
    });
    await expect(tagsCell(mainWindow, contactC)).toContainText(SCOPE_TAG);
    await expect(tagsCell(mainWindow, contactC)).toContainText(KEEPER_TAG);
    await expect(tagsCell(mainWindow, contactA)).toHaveCount(0);
    await expect(tagsCell(mainWindow, contactB)).toHaveCount(0);
  });

  /**
   * PRODUCT BUG (2026-08-09, gap #12 follow-up) — bulk tag REMOVE leaves the
   * tagged_with graph relation alive (dual-write asymmetry).
   *
   * Evidence (static — e2e runs are deferred to the sequential Playwright
   * phase, but the code path is unambiguous):
   * - The `contact:bulkUpdateTags` remove branch updates `properties.tags`
   *   and then calls TagNormalizationService.normalizeEntityTags for the
   *   relation "sync"
   *   (src/electron/handlers/migrated/contact/contactBulkOperationsHandlers.ts:221-262).
   * - normalizeEntityTags is CREATE-ONLY: it early-returns when
   *   properties.tags is empty and only ever calls ensureTaggedWithRelation
   *   for tags still present — it never soft-deletes a tagged_with relation
   *   for a tag that was just removed
   *   (src/services/kg/workflows/TagNormalizationService.ts:187-224).
   * - Repo-wide grep: no other writer retires tagged_with relations on tag
   *   removal (the single-contact `contact:updateTags` handler shares the
   *   same create-only sync — contactTagHandlers.ts:134-150).
   *
   * Consequence: after a bulk remove, graph tag views (tagged_with edges,
   * e.g. tagLinked seed mode), NodeDetailOverlay's tagged-contact lists, and
   * tag usage counts (EntityTagRepository counts ACTIVE tagged_with rows)
   * keep reporting the removed tag. properties.tags (list UI) and the graph
   * layer permanently disagree.
   *
   * Suspected fix location: the remove/set branches of
   * contactBulkOperationsHandlers.ts:221-231 (and contactTagHandlers.ts
   * :101-110) must soft-delete tagged_with relations for tags no longer in
   * newTags — normalizeEntityTags needs a retire pass, not just ensure.
   */
  test.fixme('bulk tag remove also retires the tagged_with graph relation', async ({
    mainWindow,
  }) => {
    const TAG = 'e2e-stale';
    const pair = seededContactIds.slice(0, 2);

    // Seed: add the tag via the bulk channel (dual-writes properties.tags
    // AND tagged_with relations).
    const addRes = (await mainWindow.evaluate(
      async (args) =>
        await globalThis.kg.invoke('contact:bulkUpdateTags', {
          contact_ids: args.ids,
          tags: [args.tag],
          operation: 'add',
        }),
      { ids: pair, tag: TAG }
    )) as { success: boolean; data?: { successful?: number } };
    expect(addRes.success).toBe(true);
    expect(addRes.data?.successful).toBe(2);

    // Precondition: both contacts carry an ACTIVE tagged_with relation.
    const before = await readTaggedWithByContact(mainWindow, pair);
    for (const id of pair) {
      expect(before.get(id), `pre-remove tagged_with of ${id}`).toEqual([TAG]);
    }

    // Remove the tag through the same bulk channel the UI uses.
    const removeRes = (await mainWindow.evaluate(
      async (args) =>
        await globalThis.kg.invoke('contact:bulkUpdateTags', {
          contact_ids: args.ids,
          tags: [args.tag],
          operation: 'remove',
        }),
      { ids: pair, tag: TAG }
    )) as { success: boolean; data?: { successful?: number } };
    expect(removeRes.success).toBe(true);
    expect(removeRes.data?.successful).toBe(2);

    // properties.tags is correctly emptied...
    const tagsById = await readContactTags(mainWindow);
    for (const id of pair) {
      expect(tagsById.get(id), `properties.tags of ${id}`).toEqual([]);
    }

    // ...and the graph layer must agree: zero ACTIVE tagged_with
    // relations. CURRENTLY FAILS — the relation survives with
    // is_current=1 (see PRODUCT BUG block above).
    const after = await readTaggedWithByContact(mainWindow, pair);
    for (const id of pair) {
      expect(after.get(id), `post-remove tagged_with of ${id}`).toEqual([]);
    }
  });

  /**
   * PRODUCT BUG (2026-08-09, gap #12 follow-up) — the contacts list does NOT
   * refresh live after a bulk tag update; the new tags only appear after a
   * manual reload.
   *
   * Evidence (static — same caveat as above):
   * - `contact:bulkUpdateTags` broadcasts NO `kg:change` event — contrast
   *   `contact:bulkDelete` (broadcast per deleted contact,
   *   contactBulkOperationsHandlers.ts:129-137, added as the 2026-08-08
   *   live-refresh bug fix) and `contact:bulkRestore` (:490-497). The tag
   *   handler returns at :297-306 without any broadcast, and the underlying
   *   EntityService.updateEntity does not broadcast either (repo grep:
   *   broadcastKgChange is only called from handler files).
   * - The renderer's fallback path is also dead: VirtualizedContactTable
   *   calls `onBulkOperationComplete?.()` after a successful tag update, but
   *   the contacts page never passes that prop
   *   (src/renderer/src/pages/contacts/index.tsx:279-290 — the spread
   *   `serverTableProps` only carries pagination/sort props, :189-196).
   * - Per src/renderer/CLAUDE.md: "Live views must react to kg:change
   *   broadcasts. If a mutation doesn't refresh a view, the handler probably
   *   forgot to broadcast — fix the broadcast, don't poll."
   *
   * Suspected fix: broadcast `kg:change` ({entityType:'contact',
   * operation:'updated', entityId}) per successfully updated contact in the
   * bulkUpdateTags handler, mirroring the bulkDelete fix.
   */
  test.fixme('contacts list shows the new tags immediately after a bulk tag add (no reload)', async ({
    mainWindow,
  }) => {
    const TAG = 'e2e-live';
    const tagged = seededContactIds.slice(0, 2);

    for (const id of tagged) {
      await rowCheckbox(mainWindow, id).check();
    }
    await mainWindow.locator('[data-testid="bulk-actions-add-tags"]').click();
    const dialog = mainWindow.locator('[data-testid="bulk-add-tags-dialog"]');
    await expect(dialog).toBeVisible({ timeout: 5000 });
    await dialog.locator('[data-testid="tag-input"]').fill(TAG);
    await dialog.locator('[data-testid="add-tag-button"]').click();
    await dialog.locator('[data-testid="bulk-tags-confirm"]').click();
    await expect(dialog).not.toBeVisible({ timeout: 15_000 });
    await expect(
      mainWindow.locator('[data-testid="bulk-actions-toolbar"]')
    ).toHaveCount(0, { timeout: 10_000 });

    // NO reload: the live list must render the new tag badges on exactly
    // the 2 updated rows. CURRENTLY FAILS — no kg:change broadcast and no
    // onBulkOperationComplete wiring, so the rows keep their pre-update
    // (tagless) render until a manual reload.
    for (const id of tagged) {
      await expect(tagsCell(mainWindow, id)).toContainText(TAG, {
        timeout: 10_000,
      });
    }
  });
});
