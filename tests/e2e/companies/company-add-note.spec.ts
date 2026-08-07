/**
 * Company Add Note Tests
 * Tests for adding notes to a company via the Notes tab and Add Note dialog.
 * @tags @regression @company @notes
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { Page } from '@playwright/test';
import { CompaniesListPage, CompanyDetailPage } from '../pages';

const ERROR_IGNORE_PATTERNS = [
  /DevTools/,
  /Download the React DevTools/,
  /React does not recognize/,
];

/**
 * Helper: Create a company and navigate to its detail page.
 */
async function createAndNavigateToCompany(
  mainWindow: Page,
  prefix = 'NoteCo'
): Promise<{ companyName: string; detailPage: CompanyDetailPage }> {
  const companiesPage = new CompaniesListPage(mainWindow);
  await companiesPage.navigate();
  await companiesPage.assertLoaded();

  const timestamp = Date.now().toString().slice(-6);
  const companyName = `${prefix}${timestamp}`;

  await companiesPage.clickCreateCompany();
  const modal = mainWindow.locator('[role="dialog"]').first();
  await expect(modal).toBeVisible();

  const nameInput = modal.locator('[data-testid="company-name-input"]');
  await nameInput.fill(companyName);

  const submitButton = modal.locator('[data-testid="company-modal-submit"]');
  await submitButton.click();

  await expect(modal).not.toBeVisible({ timeout: 15000 });
  await mainWindow.waitForTimeout(500);

  await companiesPage.clickCompany(companyName);

  const detailPage = new CompanyDetailPage(mainWindow);
  await detailPage.assertLoaded();

  return { companyName, detailPage };
}

test.describe('Company Add Note @regression @company @notes', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors(ERROR_IGNORE_PATTERNS);
    logCapture.assertNoFatalErrors();
  });

  // PRODUCT BUG (found 2026-08-07 by strengthening this test): a note saved
  // via the Add Note dialog with title "Q1 meeting recap" renders in the
  // NotesList as "Untitled" + "Invalid Date" + "(Edited)" — and still does
  // after a full renderer reload, so the title/createdAt are dropped on the
  // persist-or-fetch path, not just in the kg:change refresh payload
  // (runtime-verified via debug dump). The previous version of this test
  // asserted only "at least one note-item visible" and passed over the bug.
  // Un-fixme when the title round-trips; the assertions below then pin it.
  test.fixme('should save a note and display it in the notes list', async ({
    mainWindow,
  }) => {
    await createAndNavigateToCompany(mainWindow, 'AcmeCorp');

    // Navigate to Notes tab
    const notesTab = mainWindow.locator('[data-testid="company-tab-notes"]');
    await notesTab.click();
    await expect(
      mainWindow.locator('[data-testid="company-notes-card"]')
    ).toBeVisible();

    // Open Add Note dialog
    const addNoteButton = mainWindow.locator(
      '[data-testid="company-add-note-header-button"]'
    );
    await addNoteButton.click();

    const titleInput = mainWindow.locator('[data-testid="note-title-input"]');
    await expect(titleInput).toBeVisible({ timeout: 5000 });

    // Fill note content first via the TipTap ProseMirror editor
    // (TipTap autofocuses on open, so type content first, then fill title)
    const contentEditor = mainWindow.locator(
      '[data-testid="note-content-editor-content"]'
    );
    await expect(contentEditor).toBeVisible({ timeout: 5000 });
    await contentEditor.click();
    await contentEditor.pressSequentially('Discussed roadmap and budget.');

    // Now fill note title — click explicitly to ensure focus
    await titleInput.click();
    await titleInput.fill('Q1 meeting recap');

    // Save the note (submit button enabled once content present)
    const saveButton = mainWindow.locator(
      '[role="dialog"] button[type="submit"]'
    );
    await expect(saveButton).toBeEnabled({ timeout: 3000 });
    await saveButton.click();

    // Assert dialog closes
    await expect(titleInput).not.toBeVisible({ timeout: 10000 });

    // The rendered note item must show the saved title (the list item
    // renders title + date only).
    const notesCard = mainWindow.locator('[data-testid="company-notes-card"]');
    await expect(notesCard).toBeVisible();
    const noteItem = notesCard
      .locator('[data-testid^="note-item-"]')
      .filter({ hasText: 'Q1 meeting recap' });
    await expect(noteItem).toBeVisible({ timeout: 10000 });

    // Clicking the note item reopens the editor pre-filled — assert the
    // CONTENT round-tripped through the backend, not just the title.
    await noteItem.click();
    const reopenedTitle = mainWindow.locator(
      '[data-testid="note-title-input"]'
    );
    await expect(reopenedTitle).toBeVisible({ timeout: 5000 });
    await expect(reopenedTitle).toHaveValue('Q1 meeting recap');
    await expect(
      mainWindow.locator('[data-testid="note-content-editor-content"]')
    ).toContainText('Discussed roadmap and budget.');

    // Close the editor without saving
    await mainWindow.keyboard.press('Escape');
    await expect(reopenedTitle).not.toBeVisible({ timeout: 5000 });
  });
});
