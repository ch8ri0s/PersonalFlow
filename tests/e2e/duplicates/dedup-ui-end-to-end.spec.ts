/**
 * Deduplication — end-to-end through the UI
 *
 * The older duplicate specs execute merges by calling
 * `window.kg.merge.executeWithSelections` directly (their comments blame a
 * "headed-only" overlay click). That bypass hid a real bug: every two-record
 * merge started from the Duplicates page failed in the preload bridge
 * ("duplicateEntityIds is not iterable"). This suite drives every USER action
 * through the screen — open the card, pick a value per conflict, preview,
 * confirm, dismiss, undo from history — and only uses IPC to seed data and to
 * read the persisted result back, so each test proves that the UI, the typed
 * IPC client, the preload bridge, the handler, the merge services and SQLite
 * work together.
 *
 * Scenarios:
 *  1. Contact pair: detected → conflict shown → loser's value picked →
 *     preview shows it → merged; survivor keeps the pick and gains the
 *     loser's email, phone and works_at; loser gone; list shrinks.
 *  2. Undo from Merge History restores both contacts and the old values.
 *  3. "Confirm & Merge" in the Review Match panel merges and clears the card.
 *  4. "Not a Duplicate" dismisses; re-detection does not resurface the pair.
 *  5. A non-duplicate pair is never suggested.
 *  6. A merge the backend rejects shows an error and keeps the review open.
 *  7. Company pair merged from the UI; its employee follows the survivor.
 *  8. Three-record group merged from the N-way view.
 *  9. Two contacts selected in the contacts table merged with the bulk
 *     Merge button, then undone from Merge History.
 * 10. The same merge undone from the Undo button on the success toast.
 *
 * Bulk/batch review is not reachable in the UI (`/batch-review/*` redirects
 * to the Duplicates page), so it is not covered here.
 *
 * Tags: @regression @duplicates @merge
 */
import type { Page } from '@playwright/test';
import { test, expect } from '../fixtures/electron-app.fixture';
import { CompaniesListPage, ContactsListPage, DuplicatesPage } from '../pages';
import {
  type ContactOwnership,
  contactOwnership,
  createCompany,
  createContact,
  deleteEntity,
  detectDuplicates,
  entityExists,
  groupContaining,
  linkWorksAt,
  listGroups,
  readContact,
  relationTargets,
  resolveShownId,
} from '../helpers/dedup';

const contactNameCells = (page: Page) =>
  page.locator('[data-testid^="virtualized-contact-table-name-"]');

const contactNameCell = (page: Page, id: string) =>
  page.locator(`[data-testid="virtualized-contact-table-name-${id}"]`);

/**
 * Seed the classic Bob/Robert pair. They share bob.smith@acme.com (a
 * high-confidence exact-email match) and differ on first_name. Each side
 * also owns something the other lacks — Bob a phone, Robert a second email
 * and a works_at to Acme Corp — so whichever record the review keeps, the
 * survivor must end up with the union.
 */
async function seedContactPair(page: Page) {
  const bob = await createContact(page, {
    first_name: 'Bob',
    last_name: 'Smith',
    email: 'bob.smith@acme.com',
    phone: '+41 21 555 01 01',
  });
  const robert = await createContact(page, {
    first_name: 'Robert',
    last_name: 'Smith',
    email: 'bob.smith@acme.com',
    emails: [{ address: 'robert.smith@acme.com', type: 'work' }],
    company: 'Acme Corp',
  });
  const companyId = robert.relations.find(
    (r) => r.relation_type === 'works_at'
  )?.to_entity_id;
  if (!companyId) throw new Error('seedContactPair: Robert has no works_at');
  const firstNameOf: Record<string, string> = {
    [bob.id]: 'Bob',
    [robert.id]: 'Robert',
  };
  return { bobId: bob.id, robertId: robert.id, companyId, firstNameOf };
}

/** The four ownership categories a merge moves and an undo gives back. */
const OWNERSHIP_KEYS: Array<keyof ContactOwnership> = [
  'emails',
  'phones',
  'hasEmail',
  'hasPhone',
  'worksAt',
];

/**
 * Snapshot both seeded contacts and pin the seed itself, so later
 * assertions about "the loser's items" are about known, distinct items:
 * Bob alone owns the phone; Robert alone owns robert.smith@acme.com and the
 * works_at to Acme Corp; both share bob.smith@acme.com.
 */
async function snapshotPair(
  page: Page,
  seed: { bobId: string; robertId: string; companyId: string }
): Promise<Record<string, ContactOwnership>> {
  const bob = await contactOwnership(page, seed.bobId);
  const robert = await contactOwnership(page, seed.robertId);
  expect(bob.phones, 'seed: Bob owns the phone').toEqual(['+41215550101']);
  expect(bob.hasPhone, 'seed: Bob has one phone relation').toHaveLength(1);
  expect(robert.phones, 'seed: Robert has no phone').toEqual([]);
  expect(bob.emails, 'seed: Bob has only the shared email').toEqual([
    'bob.smith@acme.com',
  ]);
  expect(
    robert.emails,
    'seed: Robert has the shared and his own email'
  ).toEqual(['bob.smith@acme.com', 'robert.smith@acme.com']);
  expect(robert.hasEmail, 'seed: Robert has two email relations').toHaveLength(
    2
  );
  expect(bob.worksAt, 'seed: Bob has no employer').toEqual([]);
  expect(robert.worksAt, 'seed: Robert works at Acme Corp').toEqual([
    seed.companyId,
  ]);
  return { [seed.bobId]: bob, [seed.robertId]: robert };
}

/** An unrelated contact that must never be pulled into a group. */
async function seedBystander(page: Page): Promise<string> {
  const { id } = await createContact(page, {
    first_name: 'Zelda',
    last_name: 'Quartermaine',
    email: 'zelda@northwind.io',
  });
  return id;
}

/**
 * Open the pair's review screen and read which record the UI keeps
 * (side A) and which it merges away (side B).
 */
async function openPair(
  duplicatesPage: DuplicatesPage,
  groupId: string,
  memberIds: string[]
): Promise<{ survivorId: string; loserId: string }> {
  await duplicatesPage.navigate();
  await duplicatesPage.clickDuplicatesTab();
  await expect(duplicatesPage.groupCard(groupId)).toBeVisible();
  await duplicatesPage.openGroup(groupId);
  const survivorId = resolveShownId(
    await duplicatesPage.comparisonEntityId('a').innerText(),
    memberIds
  );
  const loserId = resolveShownId(
    await duplicatesPage.comparisonEntityId('b').innerText(),
    memberIds
  );
  expect(survivorId).not.toBe(loserId);
  return { survivorId, loserId };
}

/** Merge through the side-by-side view, taking the loser's first_name. */
async function mergeTakingLoserFirstName(
  page: Page,
  duplicatesPage: DuplicatesPage,
  loserFirstName: string
): Promise<void> {
  await expect(duplicatesPage.diffIndicator('first_name')).toBeVisible();
  const loserChoice = duplicatesPage.fieldChoice('first_name', 'right');
  await loserChoice.click();
  await expect(loserChoice).toHaveAttribute('aria-checked', 'true');
  await expect(
    duplicatesPage.fieldChoice('first_name', 'left')
  ).toHaveAttribute('aria-checked', 'false');

  await duplicatesPage.reviewAndMergeButton.click();
  await expect(duplicatesPage.mergePreview).toBeVisible();
  await expect(duplicatesPage.mergePreviewField('first_name')).toContainText(
    loserFirstName
  );
  await duplicatesPage.mergePreviewConfirmButton.click();

  await expect(page.getByText('2 records merged successfully')).toBeVisible();
  await expect(duplicatesPage.mergePreview).toBeHidden();
  await expect(duplicatesPage.duplicatesContent).toBeVisible();
}

test.describe('Dedup end-to-end through the UI @regression @duplicates @merge', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('merges a detected contact pair from the comparison view: picked value wins, relations move, loser is gone', async ({
    mainWindow,
  }) => {
    const { bobId, robertId, companyId, firstNameOf } =
      await seedContactPair(mainWindow);
    const before = await snapshotPair(mainWindow, {
      bobId,
      robertId,
      companyId,
    });
    const bystanderId = await seedBystander(mainWindow);
    await detectDuplicates(mainWindow, 'Contact');
    const group = await groupContaining(mainWindow, 'Contact', [
      bobId,
      robertId,
    ]);
    expect(group.status).toBe('pending');
    expect(group.memberIds).not.toContain(bystanderId);

    const duplicatesPage = new DuplicatesPage(mainWindow);
    const { survivorId, loserId } = await openPair(duplicatesPage, group.id, [
      bobId,
      robertId,
    ]);
    const pickedFirstName = firstNameOf[loserId];

    await mergeTakingLoserFirstName(
      mainWindow,
      duplicatesPage,
      pickedFirstName
    );

    // The resolved group is no longer pending.
    await expect(
      duplicatesPage.groupStatusBadge(group.id, 'reviewed')
    ).toBeVisible();
    expect(
      (await listGroups(mainWindow, 'Contact')).find((g) => g.id === group.id)
        ?.status
    ).toBe('reviewed');

    // Persisted result: the survivor keeps the picked value...
    const survivor = await readContact(mainWindow, survivorId);
    expect(survivor?.firstName).toBe(pickedFirstName);
    expect(survivor?.lastName).toBe('Smith');

    // ...and owns every item the LOSER owned (each item checked by name, so
    // whichever side the review keeps, the moved items are proven), on top
    // of its own.
    const after = await contactOwnership(mainWindow, survivorId);
    for (const key of OWNERSHIP_KEYS) {
      for (const item of before[loserId][key]) {
        expect(after[key], `loser-owned ${key} "${item}" moved`).toContain(
          item
        );
      }
      for (const item of before[survivorId][key]) {
        expect(after[key], `survivor-owned ${key} "${item}" kept`).toContain(
          item
        );
      }
    }
    // The full union, spelled out (phones are stored normalized, E.164).
    expect(after.emails).toEqual([
      'bob.smith@acme.com',
      'robert.smith@acme.com',
    ]);
    expect(after.phones).toEqual(['+41215550101']);
    expect(after.worksAt).toEqual([companyId]);
    expect(await entityExists(mainWindow, loserId)).toBe(false);

    // What the user sees: one Smith row with the picked name, plus the
    // untouched bystander.
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    await expect(contactNameCells(mainWindow)).toHaveCount(2);
    await expect(contactNameCell(mainWindow, survivorId)).toContainText(
      `${pickedFirstName} Smith`
    );
    await expect(contactNameCell(mainWindow, loserId)).toHaveCount(0);
    await expect(contactNameCell(mainWindow, bystanderId)).toBeVisible();
  });

  test('undoes a UI merge from the Merge History tab and restores both contacts', async ({
    mainWindow,
  }) => {
    const { bobId, robertId, companyId, firstNameOf } =
      await seedContactPair(mainWindow);
    const before = await snapshotPair(mainWindow, {
      bobId,
      robertId,
      companyId,
    });
    await detectDuplicates(mainWindow, 'Contact');
    const group = await groupContaining(mainWindow, 'Contact', [
      bobId,
      robertId,
    ]);

    const duplicatesPage = new DuplicatesPage(mainWindow);
    const { survivorId, loserId } = await openPair(duplicatesPage, group.id, [
      bobId,
      robertId,
    ]);
    await mergeTakingLoserFirstName(
      mainWindow,
      duplicatesPage,
      firstNameOf[loserId]
    );
    expect(await entityExists(mainWindow, loserId)).toBe(false);

    await duplicatesPage.clickHistoryTab();
    await expect(duplicatesPage.historyItems).toHaveCount(1);
    const mergeId = await duplicatesPage.firstHistoryMergeId();
    await duplicatesPage.historyUndoButton(mergeId).click();
    await expect(duplicatesPage.undoDialog).toBeVisible();
    await duplicatesPage.undoDialogConfirmButton.click();

    await expect(mainWindow.getByText(/records? restored/)).toBeVisible();
    await expect(duplicatesPage.undoDialog).toBeHidden();
    await expect(duplicatesPage.historyUndoButton(mergeId)).toHaveCount(0);

    // Both records are back at their original ids, with their own names.
    expect(await entityExists(mainWindow, loserId)).toBe(true);
    expect((await readContact(mainWindow, survivorId))?.firstName).toBe(
      firstNameOf[survivorId]
    );
    expect((await readContact(mainWindow, loserId))?.firstName).toBe(
      firstNameOf[loserId]
    );

    // Every email, phone and works_at is back with its original owner: the
    // survivor gives back what it received, the loser gets its own back.
    for (const id of [survivorId, loserId]) {
      const restored = await contactOwnership(mainWindow, id);
      for (const key of OWNERSHIP_KEYS) {
        expect(restored[key], `${firstNameOf[id]}'s ${key} after undo`).toEqual(
          before[id][key]
        );
      }
    }

    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    await expect(contactNameCells(mainWindow)).toHaveCount(2);
    await expect(contactNameCell(mainWindow, bobId)).toContainText('Bob Smith');
    await expect(contactNameCell(mainWindow, robertId)).toContainText(
      'Robert Smith'
    );
  });

  test('merges two contacts selected in the contacts table, then undoes it from Merge History', async ({
    mainWindow,
  }) => {
    const { bobId, robertId, companyId, firstNameOf } =
      await seedContactPair(mainWindow);
    const before = await snapshotPair(mainWindow, {
      bobId,
      robertId,
      companyId,
    });

    // Select both rows: the Merge button shows only for exactly two.
    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    const mergeButton = mainWindow.getByTestId('bulk-actions-merge');
    await mainWindow
      .getByTestId(`virtualized-contact-table-select-${bobId}`)
      .check();
    await expect(mergeButton).toHaveCount(0);
    await mainWindow
      .getByTestId(`virtualized-contact-table-select-${robertId}`)
      .check();
    await expect(mergeButton).toBeVisible();
    await mergeButton.click();

    // The manual merge dialog hosts the same side-by-side review.
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await expect(duplicatesPage.comparisonEntityId('a')).toBeVisible();
    const memberIds = [bobId, robertId];
    const survivorId = resolveShownId(
      await duplicatesPage.comparisonEntityId('a').innerText(),
      memberIds
    );
    const loserId = resolveShownId(
      await duplicatesPage.comparisonEntityId('b').innerText(),
      memberIds
    );
    expect(survivorId).not.toBe(loserId);
    await duplicatesPage.reviewAndMergeButton.click();
    await expect(duplicatesPage.mergePreview).toBeVisible();
    await duplicatesPage.mergePreviewConfirmButton.click();
    await expect(
      mainWindow.getByText('2 records merged successfully')
    ).toBeVisible();

    // The table refreshes: the merged-away contact is gone from the list.
    expect(await entityExists(mainWindow, loserId)).toBe(false);
    await expect(contactNameCells(mainWindow)).toHaveCount(1);
    await expect(contactNameCell(mainWindow, loserId)).toHaveCount(0);

    // Undo from Merge History.
    await duplicatesPage.navigate();
    await duplicatesPage.clickHistoryTab();
    await expect(duplicatesPage.historyItems).toHaveCount(1);
    const mergeId = await duplicatesPage.firstHistoryMergeId();
    await duplicatesPage.historyUndoButton(mergeId).click();
    await expect(duplicatesPage.undoDialog).toBeVisible();
    await duplicatesPage.undoDialogConfirmButton.click();
    await expect(mainWindow.getByText(/records? restored/)).toBeVisible();
    await expect(duplicatesPage.historyUndoButton(mergeId)).toHaveCount(0);

    // Both records are back with their own names and owned items.
    expect(await entityExists(mainWindow, loserId)).toBe(true);
    for (const id of memberIds) {
      expect((await readContact(mainWindow, id))?.firstName).toBe(
        firstNameOf[id]
      );
      const restored = await contactOwnership(mainWindow, id);
      for (const key of OWNERSHIP_KEYS) {
        expect(restored[key], `${firstNameOf[id]}'s ${key} after undo`).toEqual(
          before[id][key]
        );
      }
    }

    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    await expect(contactNameCells(mainWindow)).toHaveCount(2);
    await expect(contactNameCell(mainWindow, bobId)).toContainText('Bob Smith');
    await expect(contactNameCell(mainWindow, robertId)).toContainText(
      'Robert Smith'
    );
  });

  test('undoes a contacts-table merge from the Undo button on the success toast', async ({
    mainWindow,
  }) => {
    const { bobId, robertId, companyId, firstNameOf } =
      await seedContactPair(mainWindow);
    const before = await snapshotPair(mainWindow, {
      bobId,
      robertId,
      companyId,
    });

    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    for (const id of [bobId, robertId]) {
      await mainWindow
        .getByTestId(`virtualized-contact-table-select-${id}`)
        .check();
    }
    await mainWindow.getByTestId('bulk-actions-merge').click();

    const duplicatesPage = new DuplicatesPage(mainWindow);
    await expect(duplicatesPage.comparisonEntityId('a')).toBeVisible();
    await duplicatesPage.reviewAndMergeButton.click();
    await duplicatesPage.mergePreviewConfirmButton.click();
    await expect(
      mainWindow.getByText('2 records merged successfully')
    ).toBeVisible();
    await expect(contactNameCells(mainWindow)).toHaveCount(1);

    await mainWindow.getByRole('button', { name: 'Undo', exact: true }).click();

    // Same wording as an undo from Merge History: the count is the records
    // the undo brought back (the merged-away one), not the pair.
    await expect(mainWindow.getByText(/records? restored/)).toBeVisible();
    for (const id of [bobId, robertId]) {
      expect(await entityExists(mainWindow, id)).toBe(true);
      expect((await readContact(mainWindow, id))?.firstName).toBe(
        firstNameOf[id]
      );
      const restored = await contactOwnership(mainWindow, id);
      for (const key of OWNERSHIP_KEYS) {
        expect(restored[key], `${firstNameOf[id]}'s ${key} after undo`).toEqual(
          before[id][key]
        );
      }
    }
    // The table reloads on its own: both rows are back without navigating.
    await expect(contactNameCells(mainWindow)).toHaveCount(2);
  });

  test('"Confirm & Merge" in the Review Match panel merges the pair and clears its card', async ({
    mainWindow,
  }) => {
    const { bobId, robertId } = await seedContactPair(mainWindow);
    await detectDuplicates(mainWindow, 'Contact');
    const group = await groupContaining(mainWindow, 'Contact', [
      bobId,
      robertId,
    ]);

    const duplicatesPage = new DuplicatesPage(mainWindow);
    const { survivorId, loserId } = await openPair(duplicatesPage, group.id, [
      bobId,
      robertId,
    ]);
    await duplicatesPage.reviewPanelConfirmButton.click();
    await expect(duplicatesPage.duplicatesContent).toBeVisible();

    expect(await entityExists(mainWindow, survivorId)).toBe(true);
    expect(await entityExists(mainWindow, loserId)).toBe(false);
    // Regression: this path never resolved the group, so the card stayed
    // "Pending" while pointing at a merged-away record.
    await expect(
      duplicatesPage.groupStatusBadge(group.id, 'reviewed')
    ).toBeVisible();
    expect(
      (await listGroups(mainWindow, 'Contact')).find((g) => g.id === group.id)
        ?.status
    ).toBe('reviewed');
  });

  test('"Not a Duplicate" dismisses the pair: both contacts stay and re-detection does not resurface it', async ({
    mainWindow,
  }) => {
    const { bobId, robertId } = await seedContactPair(mainWindow);
    await detectDuplicates(mainWindow, 'Contact');
    const group = await groupContaining(mainWindow, 'Contact', [
      bobId,
      robertId,
    ]);

    const duplicatesPage = new DuplicatesPage(mainWindow);
    await openPair(duplicatesPage, group.id, [bobId, robertId]);
    await duplicatesPage.notDuplicateButton.click();

    await expect(
      mainWindow.getByText('Marked as not duplicates')
    ).toBeVisible();
    await expect(
      duplicatesPage.groupStatusBadge(group.id, 'dismissed')
    ).toBeVisible();
    expect(await entityExists(mainWindow, bobId)).toBe(true);
    expect(await entityExists(mainWindow, robertId)).toBe(true);

    // The decision sticks: a new detection run suggests nothing new.
    await detectDuplicates(mainWindow, 'Contact');
    const groups = await listGroups(mainWindow, 'Contact');
    expect(groups.filter((g) => g.status === 'pending')).toEqual([]);
    expect(groups.find((g) => g.id === group.id)?.status).toBe('dismissed');
  });

  test('never suggests contacts that are not duplicates', async ({
    mainWindow,
  }) => {
    const zeldaId = await seedBystander(mainWindow);
    const { id: marcusId } = await createContact(mainWindow, {
      first_name: 'Marcus',
      last_name: 'Oyelaran',
      email: 'marcus@southwind.io',
    });
    await detectDuplicates(mainWindow, 'Contact');

    expect(await listGroups(mainWindow, 'Contact')).toEqual([]);
    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.clickDuplicatesTab();
    await expect(duplicatesPage.emptyState).toBeVisible();
    await expect(duplicatesPage.groupCards).toHaveCount(0);
    expect(await entityExists(mainWindow, zeldaId)).toBe(true);
    expect(await entityExists(mainWindow, marcusId)).toBe(true);
  });

  test('a merge the backend rejects shows an error and keeps the review open', async ({
    mainWindow,
    consoleMonitor,
  }) => {
    const { bobId, robertId } = await seedContactPair(mainWindow);
    await detectDuplicates(mainWindow, 'Contact');
    const group = await groupContaining(mainWindow, 'Contact', [
      bobId,
      robertId,
    ]);

    const duplicatesPage = new DuplicatesPage(mainWindow);
    const { survivorId, loserId } = await openPair(duplicatesPage, group.id, [
      bobId,
      robertId,
    ]);
    // The record under review disappears (e.g. deleted in another view)
    // before the user confirms.
    await deleteEntity(mainWindow, loserId);

    await duplicatesPage.reviewAndMergeButton.click();
    await expect(duplicatesPage.mergePreview).toBeVisible();
    await duplicatesPage.mergePreviewConfirmButton.click();

    await expect(
      mainWindow.getByText('Failed to merge records').first()
    ).toBeVisible();
    await expect(duplicatesPage.mergePreview).toBeVisible();
    await expect(duplicatesPage.mergePreviewConfirmButton).toBeEnabled();
    expect(await entityExists(mainWindow, survivorId)).toBe(true);

    // Nothing was resolved: the group is still pending, in the store and on
    // its card once the user backs out of the review.
    expect(
      (await listGroups(mainWindow, 'Contact')).find((g) => g.id === group.id)
        ?.status
    ).toBe('pending');
    await duplicatesPage.mergePreviewCancelButton.click();
    await expect(duplicatesPage.mergePreview).toBeHidden();
    await duplicatesPage.comparisonBackButton.click();
    await expect(
      duplicatesPage.groupStatusBadge(group.id, 'pending')
    ).toBeVisible();

    // The failure is expected here; keep afterEach strict for anything else.
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
      /Failed to execute merge/,
      /No duplicate entities found to merge/,
    ]);
    consoleMonitor.clear();
  });

  test('merges a duplicate company pair from the UI and its employee follows the survivor', async ({
    mainWindow,
  }) => {
    const acmeId = await createCompany(mainWindow, {
      name: 'Acme Corp',
      domain: 'acme.com',
    });
    const acmeIncId = await createCompany(mainWindow, {
      name: 'Acme Corporation',
      domain: 'acme.com',
    });
    const { id: employeeId } = await createContact(mainWindow, {
      first_name: 'Dana',
      last_name: 'Whitfield',
      email: 'dana@acme.com',
    });
    await linkWorksAt(mainWindow, employeeId, acmeIncId);
    await detectDuplicates(mainWindow, 'Company');
    const group = await groupContaining(mainWindow, 'Company', [
      acmeId,
      acmeIncId,
    ]);

    const duplicatesPage = new DuplicatesPage(mainWindow);
    const { survivorId, loserId } = await openPair(duplicatesPage, group.id, [
      acmeId,
      acmeIncId,
    ]);
    await duplicatesPage.reviewAndMergeButton.click();
    await expect(duplicatesPage.mergePreview).toBeVisible();
    await duplicatesPage.mergePreviewConfirmButton.click();
    await expect(
      mainWindow.getByText('2 records merged successfully')
    ).toBeVisible();
    await expect(
      duplicatesPage.groupStatusBadge(group.id, 'reviewed')
    ).toBeVisible();

    expect(await entityExists(mainWindow, survivorId)).toBe(true);
    expect(await entityExists(mainWindow, loserId)).toBe(false);
    // Dana worked at whichever company the merge consumed or kept; either
    // way her employment must now point at the survivor.
    expect(await relationTargets(mainWindow, employeeId, 'works_at')).toEqual([
      survivorId,
    ]);

    const companiesPage = new CompaniesListPage(mainWindow);
    await companiesPage.navigate();
    await expect(
      mainWindow.locator('[data-testid^="virtualized-companies-table-row-"]')
    ).toHaveCount(1);
    await expect(
      mainWindow.locator(
        `[data-testid="virtualized-companies-table-row-${survivorId}"]`
      )
    ).toBeVisible();
  });

  test('merges a three-record group from the N-way view', async ({
    mainWindow,
  }) => {
    const sharedEmail = 'alice.anderson@example.com';
    const ids: string[] = [];
    for (const first of ['Alice', 'Alicia', 'Allie']) {
      ids.push(
        (
          await createContact(mainWindow, {
            first_name: first,
            last_name: 'Anderson',
            email: sharedEmail,
          })
        ).id
      );
    }
    await detectDuplicates(mainWindow, 'Contact');
    const group = await groupContaining(mainWindow, 'Contact', ids);
    expect(group.memberIds).toHaveLength(3);

    const duplicatesPage = new DuplicatesPage(mainWindow);
    await duplicatesPage.navigate();
    await duplicatesPage.clickDuplicatesTab();
    await duplicatesPage.openGroup(group.id);
    await expect(mainWindow.getByTestId('nway-merge-view')).toBeVisible();

    // Three different first names: nothing is auto-selected, so merge
    // stays disabled until the user picks one.
    const mergeButton = mainWindow.getByTestId('merge-execute-button');
    await expect(mergeButton).toBeDisabled();
    const firstNameOption = mainWindow.getByTestId('field-option-first_name-1');
    const pickedFirstName = await firstNameOption.getAttribute('value');
    expect(['Alice', 'Alicia', 'Allie']).toContain(pickedFirstName);
    // The radio input is sr-only; the user clicks the option's name.
    await mainWindow
      .getByTestId('field-selection-panel-first_name')
      .getByText(pickedFirstName as string, { exact: true })
      .click();
    await expect(firstNameOption).toBeChecked();
    await expect(mergeButton).toBeEnabled();
    await mergeButton.click();

    await expect(duplicatesPage.duplicatesContent).toBeVisible();
    // Regression: the N-way completion never resolved the group, so it
    // stayed "Pending" with its merged members gone.
    await expect(
      duplicatesPage.groupStatusBadge(group.id, 'reviewed')
    ).toBeVisible();

    // Exactly one of the three survives, carrying the picked first name.
    const alive: string[] = [];
    for (const id of ids) {
      if (await entityExists(mainWindow, id)) alive.push(id);
    }
    expect(alive).toHaveLength(1);
    expect((await readContact(mainWindow, alive[0]))?.firstName).toBe(
      pickedFirstName
    );

    const contactsPage = new ContactsListPage(mainWindow);
    await contactsPage.navigate();
    await contactsPage.assertLoaded();
    await expect(contactNameCells(mainWindow)).toHaveCount(1);
    await expect(contactNameCell(mainWindow, alive[0])).toContainText(
      `${pickedFirstName} Anderson`
    );
  });
});
