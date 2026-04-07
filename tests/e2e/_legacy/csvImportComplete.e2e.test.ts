/**
 * End-to-End CSV Import Tests
 * Tests the complete user workflow from file selection to import completion
 * Including modal validation, preview, and user confirmations
 */

import { test, expect, ElectronApplication, Page } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { realWorldScenarios } from '../fixtures/csvTestData';

// Extend Window interface for electron API
declare global {
  interface Window {
    electronAPI: {
      selectCsvFile: () => Promise<{ success: boolean; filePath: string }>;
    };
  }
}

test.describe('CSV Import Complete Workflow', () => {
  let tempDir: string;
  let electronApp: ElectronApplication;

  test.beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv-e2e-test-'));
  });

  test.afterAll(async () => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test.beforeEach(async ({ playwright }) => {
    electronApp = await playwright._electron.launch({
      args: ['src/main/index.ts'],
    });
  });

  test.afterEach(async () => {
    await electronApp.close();
  });

  test('should complete full Outlook CSV import workflow', async () => {
    const page = await electronApp.firstWindow();

    // Create test CSV file
    const csvContent = realWorldScenarios.perfectData;
    const filePath = path.join(tempDir, 'outlook_contacts.csv');
    fs.writeFileSync(filePath, csvContent);

    // Step 1: Navigate to import section
    await page.click('[data-testid="contacts-nav"]');
    await page.click('[data-testid="import-contacts-btn"]');

    // Step 2: File selection dialog
    await page.click('[data-testid="select-csv-file-btn"]');

    // Mock file dialog (in real test, this would be handled by Electron)
    await page.evaluate((filePath: string) => {
      (window as any).electronAPI = {
        selectCsvFile: () =>
          Promise.resolve({
            success: true,
            filePath: filePath,
          }),
      };
    }, filePath);

    // Step 3: CSV validation and preview modal
    await page.waitForSelector('[data-testid="csv-preview-modal"]');

    // Verify preview shows correct data
    const previewTable = page.locator('[data-testid="csv-preview-table"]');
    await expect(previewTable).toBeVisible();

    const firstRowCells = previewTable.locator('tbody tr:first-child td');
    await expect(firstRowCells.nth(0)).toContainText('John');
    await expect(firstRowCells.nth(1)).toContainText('Doe');
    await expect(firstRowCells.nth(2)).toContainText('john.doe@techcorp.com');

    // Step 4: Field mapping configuration
    const mappingSection = page.locator(
      '[data-testid="field-mapping-section"]'
    );
    await expect(mappingSection).toBeVisible();

    // Verify suggested mappings
    const firstNameMapping = page.locator('[data-testid="mapping-First Name"]');
    await expect(firstNameMapping).toHaveValue('firstName');

    const emailMapping = page.locator('[data-testid="mapping-Email Address"]');
    await expect(emailMapping).toHaveValue('email');

    // Step 5: Import confirmation
    await page.click('[data-testid="confirm-import-btn"]');

    // Step 6: Progress tracking
    const progressModal = page.locator('[data-testid="import-progress-modal"]');
    await expect(progressModal).toBeVisible();

    const progressBar = progressModal.locator('[data-testid="progress-bar"]');
    await expect(progressBar).toBeVisible();

    // Wait for import completion
    await page.waitForSelector('[data-testid="import-complete-modal"]', {
      timeout: 10000,
    });

    // Step 7: Verify results
    const completionModal = page.locator(
      '[data-testid="import-complete-modal"]'
    );
    const successMessage = completionModal.locator(
      '[data-testid="success-message"]'
    );
    await expect(successMessage).toContainText(
      '5 contacts imported successfully'
    );

    // Step 8: Verify contacts appear in the list
    await page.click('[data-testid="close-modal-btn"]');

    const contactsList = page.locator('[data-testid="contacts-table"]');
    await expect(contactsList).toBeVisible();

    // Verify imported contacts are visible
    await expect(contactsList.locator('tbody tr')).toHaveCount(5);
    await expect(contactsList.locator('text=John Doe')).toBeVisible();
    await expect(
      contactsList.locator('text=jane.smith@designstudio.com')
    ).toBeVisible();
  });

  test('should handle CSV validation errors in modal', async () => {
    const page = await electronApp.firstWindow();

    // Create invalid CSV file
    const invalidCsv = 'Random,Columns,Here\nValue1,Value2,Value3';
    const filePath = path.join(tempDir, 'invalid.csv');
    fs.writeFileSync(filePath, invalidCsv);

    // Navigate to import
    await page.click('[data-testid="contacts-nav"]');
    await page.click('[data-testid="import-contacts-btn"]');

    // Select invalid file
    await page.evaluate((filePath: string) => {
      (window as any).electronAPI = {
        selectCsvFile: () =>
          Promise.resolve({
            success: true,
            filePath: filePath,
          }),
      };
    }, filePath);

    await page.click('[data-testid="select-csv-file-btn"]');

    // Verify error modal appears
    await page.waitForSelector('[data-testid="csv-validation-error-modal"]');

    const errorModal = page.locator(
      '[data-testid="csv-validation-error-modal"]'
    );
    const errorMessage = errorModal.locator('[data-testid="error-message"]');
    await expect(errorMessage).toContainText(
      'No recognizable contact fields found'
    );

    // Verify suggestions are provided
    const suggestions = errorModal.locator('[data-testid="suggestions-list"]');
    await expect(suggestions).toBeVisible();
    await expect(suggestions.locator('li')).toHaveCount(2); // Add required columns, Check column naming
  });

  test('should handle mixed data quality with user confirmation', async () => {
    const page = await electronApp.firstWindow();

    // Create mixed quality CSV
    const mixedCsv = realWorldScenarios.mixedQuality;
    const filePath = path.join(tempDir, 'mixed_quality.csv');
    fs.writeFileSync(filePath, mixedCsv);

    // Navigate and select file
    await page.click('[data-testid="contacts-nav"]');
    await page.click('[data-testid="import-contacts-btn"]');
    await page.click('[data-testid="select-csv-file-btn"]');

    await page.evaluate((filePath: string) => {
      (window as any).electronAPI = {
        selectCsvFile: () =>
          Promise.resolve({
            success: true,
            filePath: filePath,
          }),
      };
    }, filePath);

    // Preview modal should show quality warnings
    await page.waitForSelector('[data-testid="csv-preview-modal"]');

    const qualityWarnings = page.locator('[data-testid="quality-warnings"]');
    await expect(qualityWarnings).toBeVisible();

    // Use standard count check instead of toHaveCountGreaterThan
    const warningItems = qualityWarnings.locator(
      '[data-testid="warning-item"]'
    );
    expect(await warningItems.count()).toBeGreaterThan(0);

    // Should show estimated success rate
    const successRate = page.locator('[data-testid="estimated-success-rate"]');
    await expect(successRate).toBeVisible();
    await expect(successRate).toContainText('%');

    // User can still proceed with confirmation
    await page.click('[data-testid="proceed-with-warnings-btn"]');
    await page.click('[data-testid="confirm-import-btn"]');

    // Should complete with partial success
    await page.waitForSelector('[data-testid="import-complete-modal"]');
    const results = page.locator('[data-testid="import-results"]');
    await expect(
      results.locator('[data-testid="imported-count"]')
    ).toContainText('5'); // Some success
    await expect(results.locator('[data-testid="failed-count"]')).toContainText(
      '3'
    ); // Some failures
  });

  test('should support import cancellation', async () => {
    const page = await electronApp.firstWindow();

    // Create large CSV for cancellation test
    const largeCsv = realWorldScenarios.largeDataset(1000);
    const filePath = path.join(tempDir, 'large_import.csv');
    fs.writeFileSync(filePath, largeCsv);

    // Start import process
    await page.click('[data-testid="contacts-nav"]');
    await page.click('[data-testid="import-contacts-btn"]');
    await page.click('[data-testid="select-csv-file-btn"]');

    await page.evaluate((filePath: string) => {
      (window as any).electronAPI = {
        selectCsvFile: () =>
          Promise.resolve({
            success: true,
            filePath: filePath,
          }),
      };
    }, filePath);

    await page.waitForSelector('[data-testid="csv-preview-modal"]');
    await page.click('[data-testid="confirm-import-btn"]');

    // Wait for progress modal and cancel
    await page.waitForSelector('[data-testid="import-progress-modal"]');

    // Cancel after a brief moment
    await page.waitForTimeout(1000);
    await page.click('[data-testid="cancel-import-btn"]');

    // Verify cancellation confirmation
    const cancelModal = page.locator(
      '[data-testid="cancel-confirmation-modal"]'
    );
    await expect(cancelModal).toBeVisible();
    await page.click('[data-testid="confirm-cancel-btn"]');

    // Should show cancellation result
    await page.waitForSelector('[data-testid="import-cancelled-modal"]');
    const cancelledMessage = page.locator('[data-testid="cancelled-message"]');
    await expect(cancelledMessage).toContainText('Import cancelled');

    // Should offer rollback option if partial import occurred
    const rollbackOption = page.locator('[data-testid="rollback-option"]');
    if (await rollbackOption.isVisible()) {
      await page.click('[data-testid="rollback-btn"]');
      await expect(
        page.locator('[data-testid="rollback-success"]')
      ).toBeVisible();
    }
  });

  test('should handle special characters and international data', async () => {
    const page = await electronApp.firstWindow();

    // Create international CSV
    const internationalCsv = realWorldScenarios.internationalData;
    const filePath = path.join(tempDir, 'international.csv');
    fs.writeFileSync(filePath, internationalCsv, 'utf8');

    // Complete import workflow
    await page.click('[data-testid="contacts-nav"]');
    await page.click('[data-testid="import-contacts-btn"]');
    await page.click('[data-testid="select-csv-file-btn"]');

    await page.evaluate((filePath: string) => {
      (window as any).electronAPI = {
        selectCsvFile: () =>
          Promise.resolve({
            success: true,
            filePath: filePath,
          }),
      };
    }, filePath);

    await page.waitForSelector('[data-testid="csv-preview-modal"]');

    // Verify international characters are displayed correctly
    const previewTable = page.locator('[data-testid="csv-preview-table"]');
    await expect(previewTable.locator('text=José')).toBeVisible();
    await expect(previewTable.locator('text=García')).toBeVisible();
    await expect(previewTable.locator('text=田中')).toBeVisible();
    await expect(previewTable.locator('text=太郎')).toBeVisible();

    // Complete import
    await page.click('[data-testid="confirm-import-btn"]');
    await page.waitForSelector('[data-testid="import-complete-modal"]');

    // Verify international contacts in final list
    await page.click('[data-testid="close-modal-btn"]');
    const contactsList = page.locator('[data-testid="contacts-table"]');
    await expect(contactsList.locator('text=José García')).toBeVisible();
    await expect(contactsList.locator('text=田中 太郎')).toBeVisible();
  });

  test('should provide detailed error reporting for failed imports', async () => {
    const page = await electronApp.firstWindow();

    // Create CSV with various validation issues
    const problematicCsv = realWorldScenarios.problematicData;
    const filePath = path.join(tempDir, 'problematic.csv');
    fs.writeFileSync(filePath, problematicCsv);

    // Complete import workflow
    await page.click('[data-testid="contacts-nav"]');
    await page.click('[data-testid="import-contacts-btn"]');
    await page.click('[data-testid="select-csv-file-btn"]');

    await page.evaluate((filePath: string) => {
      (window as any).electronAPI = {
        selectCsvFile: () =>
          Promise.resolve({
            success: true,
            filePath: filePath,
          }),
      };
    }, filePath);

    await page.waitForSelector('[data-testid="csv-preview-modal"]');
    await page.click('[data-testid="confirm-import-btn"]');
    await page.waitForSelector('[data-testid="import-complete-modal"]');

    // Check for error details button
    const errorDetailsBtn = page.locator(
      '[data-testid="view-error-details-btn"]'
    );
    await expect(errorDetailsBtn).toBeVisible();
    await errorDetailsBtn.click();

    // Verify error details modal
    const errorDetailsModal = page.locator(
      '[data-testid="error-details-modal"]'
    );
    await expect(errorDetailsModal).toBeVisible();

    // Should show specific errors for each failed row
    const errorList = errorDetailsModal.locator('[data-testid="error-list"]');
    const errorItems = errorList.locator('[data-testid="error-item"]');
    expect(await errorItems.count()).toBeGreaterThan(0);

    // Each error should show row number, field, and specific issue
    const firstError = errorItems.first();
    await expect(firstError.locator('[data-testid="error-row"]')).toBeVisible();
    await expect(
      firstError.locator('[data-testid="error-field"]')
    ).toBeVisible();
    await expect(
      firstError.locator('[data-testid="error-message"]')
    ).toBeVisible();
  });

  test('should generate and display import summary', async () => {
    const page = await electronApp.firstWindow();

    // Use perfect data for clean summary
    const csvContent = realWorldScenarios.perfectData;
    const filePath = path.join(tempDir, 'summary_test.csv');
    fs.writeFileSync(filePath, csvContent);

    // Complete import
    await page.click('[data-testid="contacts-nav"]');
    await page.click('[data-testid="import-contacts-btn"]');
    await page.click('[data-testid="select-csv-file-btn"]');

    await page.evaluate((filePath: string) => {
      (window as any).electronAPI = {
        selectCsvFile: () =>
          Promise.resolve({
            success: true,
            filePath: filePath,
          }),
      };
    }, filePath);

    await page.waitForSelector('[data-testid="csv-preview-modal"]');
    await page.click('[data-testid="confirm-import-btn"]');
    await page.waitForSelector('[data-testid="import-complete-modal"]');

    // Verify summary information
    const summary = page.locator('[data-testid="import-summary"]');
    await expect(summary).toBeVisible();

    // Check summary stats
    await expect(
      summary.locator('[data-testid="total-processed"]')
    ).toContainText('5');
    await expect(
      summary.locator('[data-testid="success-count"]')
    ).toContainText('5');
    await expect(
      summary.locator('[data-testid="failure-count"]')
    ).toContainText('0');
    await expect(summary.locator('[data-testid="success-rate"]')).toContainText(
      '100%'
    );

    // Check duration is reasonable
    const duration = summary.locator('[data-testid="import-duration"]');
    await expect(duration).toBeVisible();
    await expect(duration).toContainText(/\d+\.\d+s/); // Should show seconds

    // Check field mapping summary
    const fieldMapping = summary.locator('[data-testid="field-mapping-used"]');
    await expect(fieldMapping).toBeVisible();
    await expect(
      fieldMapping.locator('text=First Name → firstName')
    ).toBeVisible();
    await expect(
      fieldMapping.locator('text=Email Address → email')
    ).toBeVisible();
  });
});
