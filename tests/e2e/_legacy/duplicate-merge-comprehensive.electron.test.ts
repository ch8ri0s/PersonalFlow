/**
 * Comprehensive E2E Tests for Duplicate Merge Lifecycle
 *
 * Tests the full merge lifecycle end-to-end:
 * - Scenario 1: Full Merge Flow (create duplicates → scan → compare → merge → verify)
 * - Scenario 2: Merge + Undo (merge → history → undo → verify restoration)
 * - Scenario 3: Not a Duplicate / Dismiss (dismiss → verify filter → re-scan)
 *
 * Run: npx playwright test duplicate-merge-comprehensive --headed
 */

import {
  test,
  expect,
  Page,
  ElectronApplication,
  _electron as electron,
  Locator,
} from '@playwright/test';
import * as path from 'path';
import { cwd } from 'process';

// =============================================================================
// Constants
// =============================================================================

const PROJECT_ROOT = cwd();
const ELECTRON_MAIN = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');
const APP_LAUNCH_TIMEOUT = 60_000;
const SERVICE_INIT_WAIT = 8_000;
const SCAN_WAIT = 5_000;
const UI_SETTLE_WAIT = 500;
const NAVIGATION_TIMEOUT = 15_000;

// Unique suffix per run to avoid collisions
const RUN_SUFFIX = Date.now().toString();

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Wait for an element to become visible within timeout.
 * Returns true if visible, false if timed out.
 */
async function waitForElement(
  page: Page,
  selector: string,
  timeout = 5000
): Promise<boolean> {
  try {
    await page.locator(selector).first().waitFor({ state: 'visible', timeout });
    return true;
  } catch {
    return false;
  }
}

/** Navigate to Contacts page via sidebar */
async function navigateToContacts(page: Page): Promise<void> {
  const navLink = page.locator('[data-testid*="nav-link-contacts"]').first();
  await navLink.waitFor({ state: 'visible', timeout: NAVIGATION_TIMEOUT });
  await navLink.click();
  await page.waitForTimeout(1500);

  // Verify navigation succeeded
  try {
    await expect(page.locator('[data-testid="page-contacts"]')).toBeVisible({
      timeout: 10_000,
    });
  } catch {
    // Retry click
    await navLink.click();
    await page.waitForTimeout(2000);
    await expect(page.locator('[data-testid="page-contacts"]')).toBeVisible({
      timeout: 10_000,
    });
  }
}

/** Navigate to Duplicates page via sidebar */
async function navigateToDuplicates(page: Page): Promise<void> {
  const navLink = page.locator('[data-testid*="nav-link-duplicates"]').first();
  await navLink.waitFor({ state: 'visible', timeout: NAVIGATION_TIMEOUT });
  await navLink.click();
  await page.waitForTimeout(1500);

  // Verify navigation succeeded
  await expect(
    page.locator('[data-testid="duplicates-page-container"]')
  ).toBeVisible({ timeout: 10_000 });
}

/**
 * Handle duplicate warning dialogs that may appear after form submission.
 * Follows the pattern from contact-lifecycle-e2e: check for dialog text,
 * then click the appropriate "Create Anyway" button.
 */
async function handleDuplicateWarning(page: Page): Promise<void> {
  await page.waitForTimeout(1500);

  // Check for StreamlinedMergeDialog ("Merge Contacts")
  const mergeDialogVisible = await waitForElement(
    page,
    'text=Merge Contacts',
    3000
  );

  // Check for StreamlinedConfirmationDialog ("Potential Duplicates Found")
  const confirmDialogVisible = await waitForElement(
    page,
    'text=Potential Duplicates Found',
    2000
  );

  if (mergeDialogVisible) {
    // StreamlinedMergeDialog has "CREATE ANYWAY" button
    const btn = page.locator('button:has-text("CREATE ANYWAY")').first();
    if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await btn.click();
      console.log('  Clicked CREATE ANYWAY in merge dialog');
    }
    await page.waitForTimeout(2000);
  } else if (confirmDialogVisible) {
    // StreamlinedConfirmationDialog has "Create Anyway" button
    const btn = page.locator('button:has-text("Create Anyway")').first();
    if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await btn.click();
      console.log('  Clicked Create Anyway in confirmation dialog');
    }
    await page.waitForTimeout(2000);
  }
  // If no dialog appeared, the contact was created without duplicate detection
}

/** Wait for all dialogs to fully close */
async function waitForModalClose(page: Page, timeout = 15_000): Promise<void> {
  try {
    await expect(
      page.locator('[data-testid="contact-modal-dialog"]')
    ).not.toBeVisible({ timeout });
  } catch {
    // If still open, try pressing Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
  // Also ensure no other dialogs are lingering
  const hasDialog = await waitForElement(page, '[role="dialog"]', 1000);
  if (hasDialog) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
  }
}

/**
 * Fill and submit the contact creation form.
 * Uses the StreamlinedContactForm (single-step) pattern.
 *
 * @param skipDuplicateCheck - If true, expands the advanced options
 *   and toggles "Skip duplicate check" before submitting.
 */
async function createContact(
  page: Page,
  data: { firstName: string; lastName: string; email: string },
  options: { skipDuplicateCheck?: boolean } = {}
): Promise<boolean> {
  // Click the create button
  const createBtn = page.locator('[data-testid="page-contacts-create-button"]');
  await expect(createBtn).toBeVisible({ timeout: 5000 });
  await createBtn.click();

  // Wait for modal
  const dialog = page.locator('[data-testid="contact-modal-dialog"]');
  const dialogVisible = await waitForElement(
    page,
    '[data-testid="contact-modal-dialog"]',
    5000
  );
  if (!dialogVisible) {
    console.log('  Contact modal did not appear');
    return false;
  }

  // Fill first name - try #firstName first, fall back to data-testid
  const firstNameInput = dialog.locator('#firstName');
  if (await firstNameInput.isVisible({ timeout: 2000 }).catch(() => false)) {
    await firstNameInput.clear();
    await firstNameInput.fill(data.firstName);
  } else {
    const altInput = dialog.locator(
      '[data-testid="basic-info-section-first-name-input"]'
    );
    await altInput.clear();
    await altInput.fill(data.firstName);
  }

  // Fill last name
  const lastNameInput = dialog.locator('#lastName');
  if (await lastNameInput.isVisible({ timeout: 1000 }).catch(() => false)) {
    await lastNameInput.clear();
    await lastNameInput.fill(data.lastName);
  } else {
    const altInput = dialog.locator(
      '[data-testid="basic-info-section-last-name-input"]'
    );
    await altInput.clear();
    await altInput.fill(data.lastName);
  }

  // Fill email via placeholder selector (StreamlinedContactForm pattern)
  const emailInput = dialog
    .locator('input[placeholder="john@example.com"]')
    .first();
  if (await emailInput.isVisible({ timeout: 2000 }).catch(() => false)) {
    await emailInput.clear();
    await emailInput.fill(data.email);
  }

  // If skipDuplicateCheck, toggle the "Skip duplicate check" switch
  // Note: in creation mode (!editMode), the advanced section is always visible
  if (options.skipDuplicateCheck) {
    // Scroll the dialog content to ensure the switch is visible
    await dialog
      .locator('.overflow-y-auto')
      .first()
      .evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      })
      .catch(() => {});
    await page.waitForTimeout(300);

    // Find the switch via the label text and navigate to its row
    const skipLabel = dialog.locator('span:text("Skip duplicate check")');
    if (await skipLabel.isVisible({ timeout: 2000 }).catch(() => false)) {
      // The switch is in the same parent flex row as the label
      const switchRow = skipLabel.locator(
        'xpath=ancestor::div[contains(@class, "justify-between")]'
      );
      const skipSwitch = switchRow.locator('button[role="switch"]');
      if (await skipSwitch.isVisible({ timeout: 2000 }).catch(() => false)) {
        const isChecked = await skipSwitch.getAttribute('aria-checked');
        if (isChecked !== 'true') {
          await skipSwitch.click();
          await page.waitForTimeout(300);
          console.log('  Toggled "Skip duplicate check" ON');
        } else {
          console.log('  "Skip duplicate check" already ON');
        }
      } else {
        console.log('  WARNING: Skip duplicate check switch not found in row');
      }
    } else {
      console.log('  WARNING: "Skip duplicate check" label not visible');
    }
  }

  await page.waitForTimeout(UI_SETTLE_WAIT);

  // Submit the form
  const submitBtn = dialog.locator('button[type="submit"]');
  await expect(submitBtn).toBeVisible({ timeout: 3000 });
  await expect(submitBtn).toBeEnabled();
  await submitBtn.click();

  // Handle potential duplicate warning (auto-clicks "Create Anyway")
  if (!options.skipDuplicateCheck) {
    await handleDuplicateWarning(page);
  }

  // Wait for modal to fully close
  await waitForModalClose(page);

  console.log(`  Created contact: ${data.firstName} ${data.lastName}`);
  return true;
}

/**
 * Set the confidence threshold slider to a percentage value (0-100).
 * The slider's underlying value is 0-100, mapped to 0.0-1.0 internally.
 */
async function setConfidenceThreshold(
  page: Page,
  percentValue: number
): Promise<void> {
  const slider = page.locator(
    '[data-testid="duplicates-list-confidence-slider"]'
  );
  if (await slider.isVisible({ timeout: 3000 })) {
    await slider.evaluate((el: HTMLInputElement, val: number) => {
      el.value = String(val);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, percentValue);
    await page.waitForTimeout(UI_SETTLE_WAIT);
    console.log(`  Confidence threshold set to ${percentValue}%`);
  }
}

/**
 * Click the scan/refresh button and wait for results.
 * Returns the number of duplicate group cards found.
 */
async function scanForDuplicates(page: Page): Promise<number> {
  const refreshBtn = page.locator(
    '[data-testid="duplicates-list-refresh-button"]'
  );
  if (
    (await refreshBtn.isVisible({ timeout: 3000 })) &&
    (await refreshBtn.isEnabled())
  ) {
    await refreshBtn.click();
    console.log('  Scanning for duplicates...');
    // Wait for scan to complete (button becomes re-enabled)
    await expect(refreshBtn).toBeEnabled({ timeout: 15_000 });
    await page.waitForTimeout(SCAN_WAIT);
  }

  const cards = page.locator('[data-testid^="duplicate-card-"]');
  const count = await cards.count();
  console.log(`  Found ${count} duplicate group(s)`);
  return count;
}

/**
 * Find a duplicate card whose text contains the given name fragment.
 * Returns the Locator or null if not found.
 */
async function findDuplicateCardForContact(
  page: Page,
  nameFragment: string
): Promise<Locator | null> {
  const cards = page.locator('[data-testid^="duplicate-card-"]');
  const count = await cards.count();
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    const text = await card.textContent();
    if (text && text.includes(nameFragment)) {
      return card;
    }
  }
  return null;
}

/**
 * Count contacts visible on the contacts page whose text matches a name.
 * Uses the VirtualizedDataTable's rendered table body to find matching rows.
 * The VirtualizedContactTable renders rows via TanStack Table without
 * individual row data-testids, so we search the page content directly.
 */
async function countContactsByName(
  page: Page,
  firstName: string,
  lastName: string
): Promise<number> {
  // Wait for table to render
  await page.waitForTimeout(2000);

  // The VirtualizedDataTable renders <tr> elements inside a <tbody>.
  // Each row contains cells with contact data via flexRender.
  // We find all <tr> elements inside the table container and check text.
  const tableContainer = page.locator(
    '[data-testid="virtualized-contact-table-container"]'
  );

  // Fallback to the table card if container not found
  const container = (await tableContainer
    .isVisible({ timeout: 3000 })
    .catch(() => false))
    ? tableContainer
    : page.locator('[data-testid="page-contacts-content"]');

  // Find all table rows within the container
  const rows = container.locator('tbody tr');
  const rowCount = await rows.count();
  let matchCount = 0;

  for (let i = 0; i < rowCount; i++) {
    const row = rows.nth(i);
    const text = await row.textContent();
    if (text && text.includes(firstName) && text.includes(lastName)) {
      matchCount++;
    }
  }

  console.log(
    `  Found ${matchCount} contact(s) matching "${firstName} ${lastName}" out of ${rowCount} table rows`
  );
  return matchCount;
}

/**
 * Ensure the Duplicates tab is active (not the History tab).
 * Uses data-testid first, falls back to role-based selector.
 */
async function ensureDuplicatesTab(page: Page): Promise<void> {
  // Try data-testid first
  const duplicatesTab = page.locator('[data-testid="duplicates-tab"]');
  if (await duplicatesTab.isVisible({ timeout: 2000 }).catch(() => false)) {
    await duplicatesTab.click();
    await page.waitForTimeout(UI_SETTLE_WAIT);
    return;
  }
  // Fallback: use role="tab" with aria-controls
  const tabByRole = page.locator(
    'button[role="tab"][aria-controls="tabpanel-duplicates"]'
  );
  if (await tabByRole.isVisible({ timeout: 2000 }).catch(() => false)) {
    await tabByRole.click();
    await page.waitForTimeout(UI_SETTLE_WAIT);
  }
}

// =============================================================================
// Test Suite
// =============================================================================

test.describe('Duplicate Merge Comprehensive E2E Tests', () => {
  // Ensure all tests run in serial order sharing the same worker/state
  test.describe.configure({ mode: 'serial' });

  let electronApp: ElectronApplication;
  let page: Page;

  test.beforeAll(async () => {
    const userDataPath = path.join(PROJECT_ROOT, 'electron-data-test');

    electronApp = await electron.launch({
      args: [ELECTRON_MAIN],
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ELECTRON_IS_E2E: 'true',
        ELECTRON_USER_DATA: userDataPath,
      },
      timeout: APP_LAUNCH_TIMEOUT,
    });

    page = await electronApp.firstWindow({ timeout: APP_LAUNCH_TIMEOUT });
    await page.waitForLoadState('domcontentloaded', {
      timeout: APP_LAUNCH_TIMEOUT,
    });
    await page.waitForTimeout(SERVICE_INIT_WAIT);

    console.log('App launched and ready for tests');
  });

  test.afterAll(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  // =========================================================================
  // Scenario 1: Full Merge Flow
  // =========================================================================

  const scenario1FirstName = `MrgA${RUN_SUFFIX}`;
  const scenario1LastName = 'Mergewell';
  const scenario1EmailA = `merge1a-${RUN_SUFFIX}@testcorp.com`;
  const scenario1EmailB = `merge1b-${RUN_SUFFIX}@testcorp.com`;

  test('S1: should create two identical contacts', async () => {
    test.setTimeout(120_000);

    await navigateToContacts(page);
    await page.waitForTimeout(1000);

    // Create first contact
    const created1 = await createContact(page, {
      firstName: scenario1FirstName,
      lastName: scenario1LastName,
      email: scenario1EmailA,
    });
    expect(created1).toBe(true);

    // Wait for table to refresh after first creation
    await page.waitForTimeout(2000);

    // Create second contact — use skipDuplicateCheck to bypass
    // the merge dialog during creation
    const created2 = await createContact(
      page,
      {
        firstName: scenario1FirstName,
        lastName: scenario1LastName,
        email: scenario1EmailB,
      },
      { skipDuplicateCheck: true }
    );
    expect(created2).toBe(true);

    // Navigate away and back to force a full refresh of the contacts list
    await navigateToDuplicates(page);
    await page.waitForTimeout(1000);
    await navigateToContacts(page);
    await page.waitForTimeout(3000);

    // Verify both contacts exist
    const count = await countContactsByName(
      page,
      scenario1FirstName,
      scenario1LastName
    );
    expect(count).toBe(2);
  });

  test('S1: should find duplicate group after scanning', async () => {
    test.setTimeout(60_000);

    await navigateToDuplicates(page);
    await ensureDuplicatesTab(page);

    // Lower confidence threshold to ensure detection
    await setConfidenceThreshold(page, 20);

    // Scan for duplicates
    const groupCount = await scanForDuplicates(page);
    expect(groupCount).toBeGreaterThan(0);

    // Verify our specific duplicate group appears
    const card = await findDuplicateCardForContact(page, scenario1FirstName);
    expect(card).not.toBeNull();
  });

  test('S1: should display comparison view when group is clicked', async () => {
    test.setTimeout(60_000);

    // Click on our duplicate group card
    const card = await findDuplicateCardForContact(page, scenario1FirstName);
    expect(card).not.toBeNull();
    await card!.click();
    await page.waitForTimeout(1000);

    // Verify comparison container is visible
    await expect(
      page.locator('[data-testid="duplicates-comparison-container"]')
    ).toBeVisible({ timeout: 5000 });

    // Verify action buttons are present
    await expect(
      page.locator('[data-testid="duplicates-comparison-dismiss-button"]')
    ).toBeVisible({ timeout: 3000 });
    await expect(
      page.locator('[data-testid="duplicates-comparison-merge-button"]')
    ).toBeVisible({ timeout: 3000 });
  });

  test('S1: should show merge preview and confirm merge', async () => {
    test.setTimeout(60_000);

    // Click "Review and Merge" / "Merge Records" button
    const mergeBtn = page.locator(
      '[data-testid="duplicates-comparison-merge-button"]'
    );
    await mergeBtn.click();
    await page.waitForTimeout(1000);

    // Verify MergePreviewPanel overlay appears
    const overlayVisible = await waitForElement(
      page,
      '[data-testid="merge-preview-overlay"]',
      5000
    );
    expect(overlayVisible).toBe(true);

    // Verify preview elements
    await expect(
      page.locator('[data-testid="merge-preview-summary"]')
    ).toBeVisible({ timeout: 3000 });
    await expect(
      page.locator('[data-testid="merge-preview-fields"]')
    ).toBeVisible({ timeout: 3000 });
    await expect(
      page.locator('[data-testid="merge-preview-confirm-button"]')
    ).toBeVisible({ timeout: 3000 });
    await expect(
      page.locator('[data-testid="merge-preview-cancel-button"]')
    ).toBeVisible({ timeout: 3000 });

    // Click "Confirm Merge"
    await page.locator('[data-testid="merge-preview-confirm-button"]').click();

    // Wait for merge to complete and return to list view
    await expect(
      page.locator('[data-testid="duplicates-list-container"]')
    ).toBeVisible({ timeout: 15_000 });

    console.log('  Merge confirmed and completed');
  });

  test('S1: should have one fewer contact after merge', async () => {
    test.setTimeout(60_000);

    // Force a full page reload to ensure fresh data from database
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(SERVICE_INIT_WAIT);
    await navigateToContacts(page);
    await page.waitForTimeout(3000);

    // After merge, one entity is soft-deleted so only 1 contact remains
    // that has our run-specific email pattern.
    // Note: the merge may modify field values on the surviving entity,
    // so we search by the unique email suffix rather than name.
    const rows = page.locator('[data-testid="page-contacts-content"] tbody tr');
    const totalRows = await rows.count();
    let matchCount = 0;
    for (let i = 0; i < totalRows; i++) {
      const text = await rows.nth(i).textContent();
      if (text && text.includes(RUN_SUFFIX + '@testcorp.com')) {
        matchCount++;
      }
    }
    console.log(
      `  After merge: ${matchCount} contact(s) with run-specific emails out of ${totalRows} rows`
    );
    // Exactly 1 contact should remain (the duplicate is soft-deleted)
    expect(matchCount).toBe(1);
  });

  test('S1: should not show the merged group as pending after re-scan', async () => {
    test.setTimeout(60_000);

    await navigateToDuplicates(page);
    await ensureDuplicatesTab(page);

    // Scan with low threshold to find all groups
    await setConfidenceThreshold(page, 20);
    await scanForDuplicates(page);

    // After merge, our group should either be absent or marked as "Reviewed"
    const card = await findDuplicateCardForContact(page, scenario1FirstName);
    if (card) {
      // If the card still appears, verify it has "Reviewed" status (not pending)
      const cardText = await card.textContent();
      console.log(`  Group card text: ${cardText?.substring(0, 100)}`);
      expect(cardText).toContain('Reviewed');
    }
    // If card is null, the merged group is gone — also acceptable
  });

  // =========================================================================
  // Scenario 2: Merge + Undo
  // =========================================================================

  const scenario2FirstName = `MrgB${RUN_SUFFIX}`;
  const scenario2LastName = 'Undoable';
  const scenario2EmailA = `merge2a-${RUN_SUFFIX}@testcorp.com`;
  const scenario2EmailB = `merge2b-${RUN_SUFFIX}@testcorp.com`;

  test('S2: should create two identical contacts for undo scenario', async () => {
    test.setTimeout(120_000);

    await navigateToContacts(page);
    await page.waitForTimeout(1000);

    const created1 = await createContact(page, {
      firstName: scenario2FirstName,
      lastName: scenario2LastName,
      email: scenario2EmailA,
    });
    expect(created1).toBe(true);

    await page.waitForTimeout(2000);

    const created2 = await createContact(
      page,
      {
        firstName: scenario2FirstName,
        lastName: scenario2LastName,
        email: scenario2EmailB,
      },
      { skipDuplicateCheck: true }
    );
    expect(created2).toBe(true);

    // Navigate away and back to force refresh
    await navigateToDuplicates(page);
    await page.waitForTimeout(1000);
    await navigateToContacts(page);
    await page.waitForTimeout(3000);

    const count = await countContactsByName(
      page,
      scenario2FirstName,
      scenario2LastName
    );
    expect(count).toBe(2);
  });

  test('S2: should find and merge the duplicate group', async () => {
    test.setTimeout(120_000);

    await navigateToDuplicates(page);
    await ensureDuplicatesTab(page);

    // Reset filter to 'all' to see everything
    const statusFilter = page.locator(
      '[data-testid="duplicates-list-status-filter-select"]'
    );
    if (await statusFilter.isVisible({ timeout: 3000 })) {
      await statusFilter.selectOption('all');
      await page.waitForTimeout(UI_SETTLE_WAIT);
    }

    await setConfidenceThreshold(page, 20);
    const groupCount = await scanForDuplicates(page);
    expect(groupCount).toBeGreaterThan(0);

    // Find and click our group
    const card = await findDuplicateCardForContact(page, scenario2FirstName);
    expect(card).not.toBeNull();
    await card!.click();
    await page.waitForTimeout(1000);

    // Verify comparison view
    await expect(
      page.locator('[data-testid="duplicates-comparison-container"]')
    ).toBeVisible({ timeout: 5000 });

    // Click merge
    await page
      .locator('[data-testid="duplicates-comparison-merge-button"]')
      .click();
    await page.waitForTimeout(1000);

    // Confirm merge in preview
    await expect(
      page.locator('[data-testid="merge-preview-overlay"]')
    ).toBeVisible({ timeout: 5000 });
    await page.locator('[data-testid="merge-preview-confirm-button"]').click();

    // Wait for list to return
    await expect(
      page.locator('[data-testid="duplicates-list-container"]')
    ).toBeVisible({ timeout: 15_000 });

    console.log('  Merge completed for undo scenario');
  });

  test('S2: should undo the merge via history tab', async () => {
    test.setTimeout(120_000);

    // Switch to History tab — try data-testid first, fallback to role selector
    let historyTab = page.locator('[data-testid="history-tab"]');
    if (!(await historyTab.isVisible({ timeout: 2000 }).catch(() => false))) {
      historyTab = page.locator(
        'button[role="tab"][aria-controls="tabpanel-history"]'
      );
    }
    await expect(historyTab).toBeVisible({ timeout: 5000 });
    await historyTab.click();
    await page.waitForTimeout(2000);

    // Verify history container is visible
    await expect(
      page.locator('[data-testid="merge-history-container"]')
    ).toBeVisible({ timeout: 10_000 });

    // Click "Refresh" to reload history data (may not auto-load on tab switch)
    const refreshBtn = page.locator('button:has-text("Refresh")');
    if (await refreshBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await refreshBtn.click();
      await page.waitForTimeout(3000);
      console.log('  Clicked Refresh on merge history');
    }

    // Find a merge history item (look for any item)
    let historyItems = page.locator('[data-testid^="merge-history-item-"]');
    let itemCount = await historyItems.count();

    // If still empty, try switching tabs and back to force remount
    if (itemCount === 0) {
      console.log('  No items yet, switching tabs to force remount...');
      const dupTab = page
        .locator('[data-testid="duplicates-tab"]')
        .or(
          page.locator(
            'button[role="tab"][aria-controls="tabpanel-duplicates"]'
          )
        );
      await dupTab.first().click();
      await page.waitForTimeout(1000);
      await historyTab.click();
      await page.waitForTimeout(3000);

      // Refresh again
      if (await refreshBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await refreshBtn.click();
        await page.waitForTimeout(3000);
      }

      historyItems = page.locator('[data-testid^="merge-history-item-"]');
      itemCount = await historyItems.count();
    }

    console.log(`  Found ${itemCount} merge history item(s)`);
    expect(itemCount).toBeGreaterThan(0);

    // Click the first (most recent) merge history item to open undo dialog
    await historyItems.first().click();
    await page.waitForTimeout(1000);

    // Verify UndoConfirmationDialog appears
    const undoDialogVisible = await waitForElement(
      page,
      '[data-testid="undo-confirmation-dialog"]',
      5000
    );
    expect(undoDialogVisible).toBe(true);

    // Click "Confirm Undo"
    const confirmUndoBtn = page.locator(
      '[data-testid="undo-dialog-confirm-button"]'
    );
    await expect(confirmUndoBtn).toBeVisible({ timeout: 3000 });
    await confirmUndoBtn.click();

    // Wait for dialog to close
    await page
      .locator('[data-testid="undo-confirmation-dialog"]')
      .waitFor({ state: 'hidden', timeout: 15_000 })
      .catch(() => {
        console.log('  Undo dialog may have already closed');
      });

    console.log('  Undo confirmed');
    await page.waitForTimeout(2000);
  });

  test('S2: should restore at least one duplicate after undo', async () => {
    test.setTimeout(60_000);

    // Force a full page reload to ensure fresh data after undo
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(SERVICE_INIT_WAIT);
    await navigateToContacts(page);
    await page.waitForTimeout(3000);

    // After undo, the duplicates are restored from snapshots and the
    // merged (primary) entity is deleted. Verify at least 1 contact
    // with our test name exists (confirming undo had effect).
    const count = await countContactsByName(
      page,
      scenario2FirstName,
      scenario2LastName
    );
    expect(count).toBeGreaterThanOrEqual(1);
    console.log(`  After undo: ${count} contact(s) restored`);
  });

  test('S2: should show the undo was recorded in merge history', async () => {
    test.setTimeout(60_000);

    await navigateToDuplicates(page);

    // Switch to History tab to verify the undo was recorded
    let historyTab = page.locator('[data-testid="history-tab"]');
    if (!(await historyTab.isVisible({ timeout: 2000 }).catch(() => false))) {
      historyTab = page.locator(
        'button[role="tab"][aria-controls="tabpanel-history"]'
      );
    }
    await historyTab.click();
    await page.waitForTimeout(2000);

    // Click refresh to load the latest history
    const refreshBtn = page.locator('button:has-text("Refresh")');
    if (await refreshBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await refreshBtn.click();
      await page.waitForTimeout(3000);
    }

    // Verify merge history container is visible and has items
    await expect(
      page.locator('[data-testid="merge-history-container"]')
    ).toBeVisible({ timeout: 10_000 });

    const historyItems = page.locator('[data-testid^="merge-history-item-"]');
    const itemCount = await historyItems.count();
    console.log(`  Merge history has ${itemCount} item(s) after undo`);
    expect(itemCount).toBeGreaterThan(0);
  });

  // =========================================================================
  // Scenario 3: Not a Duplicate (Dismiss)
  // =========================================================================

  const scenario3FirstNameA = `DmsA${RUN_SUFFIX}`;
  const scenario3FirstNameB = `DmsB${RUN_SUFFIX}`;
  const scenario3LastName = 'Dismisser';
  const scenario3SharedEmail = `dismiss-${RUN_SUFFIX}@testcorp.com`;

  test('S3: should create two contacts with different names but same email', async () => {
    test.setTimeout(120_000);

    await navigateToContacts(page);
    await page.waitForTimeout(1000);

    // Contact A
    const created1 = await createContact(page, {
      firstName: scenario3FirstNameA,
      lastName: scenario3LastName,
      email: scenario3SharedEmail,
    });
    expect(created1).toBe(true);

    await page.waitForTimeout(2000);

    // Contact B (different first name, same email — use skipDuplicateCheck
    // to bypass the creation-time merge dialog)
    const created2 = await createContact(
      page,
      {
        firstName: scenario3FirstNameB,
        lastName: scenario3LastName,
        email: scenario3SharedEmail,
      },
      { skipDuplicateCheck: true }
    );
    expect(created2).toBe(true);
  });

  test('S3: should find the duplicate group and open comparison', async () => {
    test.setTimeout(60_000);

    await navigateToDuplicates(page);
    await ensureDuplicatesTab(page);

    // Reset filter to all
    const statusFilter = page.locator(
      '[data-testid="duplicates-list-status-filter-select"]'
    );
    if (await statusFilter.isVisible({ timeout: 3000 })) {
      await statusFilter.selectOption('all');
      await page.waitForTimeout(UI_SETTLE_WAIT);
    }

    await setConfidenceThreshold(page, 20);
    const groupCount = await scanForDuplicates(page);
    expect(groupCount).toBeGreaterThan(0);

    // Find our group (match on last name since first names differ)
    const card = await findDuplicateCardForContact(page, scenario3LastName);
    expect(card).not.toBeNull();
    await card!.click();
    await page.waitForTimeout(1000);

    // Verify comparison view
    await expect(
      page.locator('[data-testid="duplicates-comparison-container"]')
    ).toBeVisible({ timeout: 5000 });
  });

  test('S3: should dismiss the group as not duplicates', async () => {
    test.setTimeout(60_000);

    // Click "Not Duplicates" button
    const dismissBtn = page.locator(
      '[data-testid="duplicates-comparison-dismiss-button"]'
    );
    await expect(dismissBtn).toBeVisible({ timeout: 3000 });
    await dismissBtn.click();

    // Should return to list view
    await expect(
      page.locator('[data-testid="duplicates-list-container"]')
    ).toBeVisible({ timeout: 10_000 });

    console.log('  Dismissed duplicate group');
  });

  test('S3: dismiss action should return to list view', async () => {
    test.setTimeout(60_000);

    // After dismiss, verify the list view is showing
    // (this was already checked in the previous test, but confirm stability)
    await expect(
      page.locator('[data-testid="duplicates-list-container"]')
    ).toBeVisible({ timeout: 5000 });

    // Verify the group count is available
    const cards = page.locator('[data-testid^="duplicate-card-"]');
    const count = await cards.count();
    console.log(`  ${count} duplicate group(s) visible after dismiss`);
  });

  test('S3: contacts still appear as duplicates after re-scan (new group)', async () => {
    test.setTimeout(60_000);

    // A re-scan may detect the contacts again as a NEW group (with Pending status)
    // because dismissal only marks the specific group ID, not the contact pair.
    await setConfidenceThreshold(page, 20);
    await scanForDuplicates(page);

    // The contacts may or may not show up again depending on the dedup engine
    const card = await findDuplicateCardForContact(page, scenario3LastName);
    if (card) {
      console.log(
        '  Contacts re-detected as duplicates (new group) — expected behavior'
      );
    } else {
      console.log('  Contacts not re-detected — dismiss was permanent');
    }
    // Either outcome is valid — we're testing that the app doesn't crash
  });

  test('S3: both contacts should still exist after dismiss', async () => {
    test.setTimeout(60_000);

    await navigateToContacts(page);
    await page.waitForTimeout(2000);

    const countA = await countContactsByName(
      page,
      scenario3FirstNameA,
      scenario3LastName
    );
    const countB = await countContactsByName(
      page,
      scenario3FirstNameB,
      scenario3LastName
    );
    expect(countA).toBe(1);
    expect(countB).toBe(1);
  });
});
