import { test, expect } from '@playwright/test';

test.describe('Company Intelligence Panel E2E', () => {
  test.beforeEach(async ({ page }) => {
    // Navigate to the application
    await page.goto('http://localhost:3000');

    // Wait for the application to load
    await page.waitForLoadState('networkidle');

    // Open Company Intelligence Panel (assuming there's a way to trigger it)
    // This might need to be adjusted based on your actual UI flow
    await page.click('[data-testid="company-intelligence-trigger"]');

    // Wait for panel to be visible
    await expect(page.locator('text=Company Intelligence')).toBeVisible();
  });

  test('should display Update Companies button and execute refresh workflow', async ({
    page,
  }) => {
    // Verify the Update Companies button is visible
    const updateButton = page.locator('button:has-text("Update Companies")');
    await expect(updateButton).toBeVisible();

    // Click the Update Companies button
    await updateButton.click();

    // Should show processing state
    await expect(page.locator('text=Processing...')).toBeVisible();

    // Should show progress bar
    await expect(
      page.locator('[role="progressbar"], .bg-gradient-to-r')
    ).toBeVisible();

    // Wait for processing to complete (with timeout)
    await expect(page.locator('text=Update Companies')).toBeVisible({
      timeout: 30000,
    });

    // Verify processing state is gone
    await expect(page.locator('text=Processing...')).not.toBeVisible();
  });

  test('should show company list and allow individual company analysis', async ({
    page,
  }) => {
    // Wait for companies to load
    await page.waitForSelector('text=companies', { timeout: 10000 });

    // Look for company cards
    const companyCards = page.locator(
      '[data-testid="company-card"], .hover\\:shadow-md'
    );

    if ((await companyCards.count()) > 0) {
      // Click on first company's analyze button
      const analyzeButton = companyCards
        .first()
        .locator('button:has-text("Analyze")');
      await analyzeButton.click();

      // Verify some action occurred (company was processed)
      // This depends on your implementation - might show loading state or updated data
    }
  });

  test('should allow filtering companies by search term', async ({ page }) => {
    // Wait for companies to load
    await page.waitForSelector('text=companies', { timeout: 10000 });

    // Find the search input
    const searchInput = page.locator('input[placeholder*="Search companies"]');
    await expect(searchInput).toBeVisible();

    // Type in search term
    await searchInput.fill('Acme');

    // Wait for filtering to take effect
    await page.waitForTimeout(500);

    // Verify search results (this depends on your test data)
    // You might want to verify specific companies are shown/hidden
  });

  test('should allow filtering companies by industry', async ({ page }) => {
    // Wait for companies to load
    await page.waitForSelector('text=companies', { timeout: 10000 });

    // Find and click the industry select
    const industrySelect = page.locator('[role="combobox"]').first();
    await industrySelect.click();

    // Wait for dropdown to open
    await page.waitForSelector('[role="option"]');

    // Select a specific industry (if available)
    const technologyOption = page.locator('text=Technology');
    if (await technologyOption.isVisible()) {
      await technologyOption.click();

      // Wait for filtering to take effect
      await page.waitForTimeout(500);

      // Verify the selection is active
      await expect(industrySelect).toContainText('Technology');
    }
  });

  test('should execute bulk enrichment workflow', async ({ page }) => {
    // Find and click Bulk Enhance button
    const bulkButton = page.locator('button:has-text("Bulk Enhance")');
    await expect(bulkButton).toBeVisible();
    await bulkButton.click();

    // Should open bulk enrichment dialog
    await expect(
      page.locator('[data-testid="bulk-enrichment-dialog"]')
    ).toBeVisible();

    // Close dialog
    await page
      .locator('button:has-text("Close"), [data-testid="close-dialog"]')
      .click();

    // Dialog should be closed
    await expect(
      page.locator('[data-testid="bulk-enrichment-dialog"]')
    ).not.toBeVisible();
  });

  test('should execute company extraction from contacts', async ({ page }) => {
    // Find and click Extract from Contacts button
    const extractButton = page.locator(
      'button:has-text("Extract from Contacts")'
    );
    await expect(extractButton).toBeVisible();
    await extractButton.click();

    // Should show processing state
    await expect(page.locator('text=Processing...')).toBeVisible({
      timeout: 5000,
    });

    // Wait for completion
    await expect(page.locator('text=Update Companies')).toBeVisible({
      timeout: 30000,
    });
  });

  test('should execute duplicate scan workflow', async ({ page }) => {
    // Find and click Scan Duplicates button
    const scanButton = page.locator('button:has-text("Scan Duplicates")');
    await expect(scanButton).toBeVisible();
    await scanButton.click();

    // Should show processing state
    await expect(page.locator('text=Processing...')).toBeVisible({
      timeout: 5000,
    });

    // Wait for completion
    await expect(page.locator('text=Update Companies')).toBeVisible({
      timeout: 30000,
    });
  });

  test('should display company statistics correctly', async ({ page }) => {
    // Wait for stats to load
    await page.waitForSelector('text=Total Companies', { timeout: 10000 });

    // Verify stats are displayed
    await expect(page.locator('text=Total Companies')).toBeVisible();
    await expect(page.locator('text=Analyzed')).toBeVisible();
    await expect(page.locator('text=Strong Health')).toBeVisible();
    await expect(page.locator('text=Industries')).toBeVisible();

    // Verify numbers are displayed (should be numeric)
    const totalCompaniesNum = page
      .locator('text=Total Companies')
      .locator('xpath=..//*[1]');
    await expect(totalCompaniesNum).toBeVisible();
  });

  test('should handle duplicates workflow when duplicates exist', async ({
    page,
  }) => {
    // This test assumes there are duplicates in the system
    const duplicatesButton = page.locator('button:has-text("Duplicates")');

    if (await duplicatesButton.isVisible()) {
      await duplicatesButton.click();

      // Should open smart merge dialog
      await expect(
        page.locator('[data-testid="smart-merge-dialog"]')
      ).toBeVisible();

      // Close dialog
      await page
        .locator('button:has-text("Close"), [data-testid="close-dialog"]')
        .click();

      // Dialog should be closed
      await expect(
        page.locator('[data-testid="smart-merge-dialog"]')
      ).not.toBeVisible();
    }
  });

  test('should open external company websites', async ({ page }) => {
    // Wait for companies to load
    await page.waitForSelector('text=companies', { timeout: 10000 });

    // Look for external link buttons (companies with domains)
    const externalLinkButton = page
      .locator('button')
      .filter({ hasText: '' })
      .first();

    if (await externalLinkButton.isVisible()) {
      // Listen for new page/tab opening
      const [newPage] = await Promise.all([
        page.context().waitForEvent('page'),
        externalLinkButton.click(),
      ]);

      // Verify the new page opened with a company domain
      const url = newPage.url();
      expect(url).toMatch(/^https?:\/\/.+/);

      await newPage.close();
    }
  });

  test('should handle panel close functionality', async ({ page }) => {
    // Find close button (X)
    const closeButton = page
      .locator('button[aria-label="Close"], button:has-text("×")')
      .first();

    if (await closeButton.isVisible()) {
      await closeButton.click();

      // Panel should be closed/hidden
      await expect(page.locator('text=Company Intelligence')).not.toBeVisible({
        timeout: 5000,
      });
    }
  });

  test('should maintain state during long running operations', async ({
    page,
  }) => {
    // Start a long operation
    const updateButton = page.locator('button:has-text("Update Companies")');
    await updateButton.click();

    // Verify processing state
    await expect(page.locator('text=Processing...')).toBeVisible();

    // Try to interact with other elements while processing
    const searchInput = page.locator('input[placeholder*="Search companies"]');

    // Search should still work during processing
    if (await searchInput.isVisible()) {
      await searchInput.fill('test');
      await expect(searchInput).toHaveValue('test');
    }

    // But action buttons should be disabled
    await expect(
      page.locator('button:has-text("Bulk Enhance")')
    ).toBeDisabled();
    await expect(
      page.locator('button:has-text("Scan Duplicates")')
    ).toBeDisabled();

    // Wait for completion
    await expect(page.locator('text=Update Companies')).toBeVisible({
      timeout: 30000,
    });
  });
});
