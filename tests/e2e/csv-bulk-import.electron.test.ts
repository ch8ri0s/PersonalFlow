/**
 * Playwright E2E Tests for CSV Bulk Import Feature
 * Tests the complete CSV import workflow: Upload → Mapping → Validation → Options → Execution
 *
 * Feature: 001-csv-bulk-import
 * Test Coverage:
 * - Complete import workflow
 * - CSV file validation
 * - Column mapping (auto-detect and manual)
 * - Validation errors
 * - Import options configuration
 * - Import history
 */

import {
  test,
  expect,
  _electron as electron,
  ElectronApplication,
  Page,
} from '@playwright/test';
import path from 'path';
import fs from 'fs';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

test.describe('CSV Bulk Import - E2E Tests', () => {
  let electronApp: ElectronApplication;
  let page: Page;

  // Test fixture paths
  const FIXTURES_DIR = path.join(PROJECT_ROOT, 'tests/fixtures/csv');
  const VALID_CONTACTS_CSV = path.join(FIXTURES_DIR, 'valid-contacts.csv');
  const INVALID_EMAILS_CSV = path.join(FIXTURES_DIR, 'invalid-emails.csv');
  const MISSING_REQUIRED_CSV = path.join(FIXTURES_DIR, 'missing-required.csv');
  const UNICODE_DATA_CSV = path.join(FIXTURES_DIR, 'unicode-data.csv');
  const LARGE_DATASET_CSV = path.join(FIXTURES_DIR, 'large-dataset.csv');

  test.beforeAll(async () => {
    // Verify fixtures exist
    expect(fs.existsSync(VALID_CONTACTS_CSV)).toBe(true);
    expect(fs.existsSync(INVALID_EMAILS_CSV)).toBe(true);
    expect(fs.existsSync(MISSING_REQUIRED_CSV)).toBe(true);
    expect(fs.existsSync(UNICODE_DATA_CSV)).toBe(true);
    expect(fs.existsSync(LARGE_DATASET_CSV)).toBe(true);

    // Build path
    const mainPath = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');
    const userDataPath = path.join(PROJECT_ROOT, 'electron-data-test');

    // Launch Electron app
    electronApp = await electron.launch({
      args: [mainPath],
      env: {
        ...process.env,
        NODE_ENV: 'production',
        ELECTRON_IS_E2E: 'true',
        ELECTRON_USER_DATA: userDataPath,
      },
      timeout: 60000,
    });

    // Get first window
    page = await electronApp.firstWindow({ timeout: 15000 });
    await page.waitForLoadState('domcontentloaded', { timeout: 15000 });
    await page.waitForTimeout(8000); // Services initialization

    // Wait for React app
    await page.waitForSelector('nav, [class*="sidebar"], main', {
      timeout: 15000,
    });
  });

  test.afterAll(async () => {
    if (electronApp) {
      await electronApp.close();
    }
  });

  test.describe('Complete CSV Import Workflow', () => {
    test('should complete full CSV import workflow', async () => {
      // Step 1: Navigate to import page
      await page.click('text=Import'); // Or use specific selector for import menu
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      // Step 2: Upload CSV file
      const fileInput = await page.locator('input[type="file"]');
      await fileInput.setInputFiles(VALID_CONTACTS_CSV);

      // Wait for upload to complete
      await page.waitForSelector('text=Column Mapping', { timeout: 10000 });

      // Verify upload success
      await expect(page.locator('text=valid-contacts.csv')).toBeVisible();
      await expect(page.locator('text=10 rows')).toBeVisible();

      // Step 3: Auto-detect column mappings
      // The mappings should be automatically detected
      await expect(page.locator('text=firstName')).toBeVisible();
      await expect(page.locator('text=lastName')).toBeVisible();
      await expect(page.locator('text=email')).toBeVisible();

      // Verify mappings displayed
      const firstNameMapping = page
        .locator('[data-testid="mapping-firstName"]')
        .or(page.locator('text=firstName').locator('..'));
      await expect(firstNameMapping).toBeVisible();

      // Step 4: Click "Next" to validation
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Validation', { timeout: 5000 });

      // Step 5: Start validation
      await page.click('button:has-text("Start Validation")');

      // Wait for validation to complete
      await page.waitForSelector('text=Validation Complete', {
        timeout: 15000,
      });

      // Step 6: Verify validation results
      await expect(page.locator('text=10 valid')).toBeVisible();
      await expect(page.locator('text=0 errors')).toBeVisible();

      // Step 7: Configure import options
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Import Options', { timeout: 5000 });

      // Configure options
      await page.click('text=Duplicate Handling');
      await page.click('text=Skip duplicates'); // or 'Update existing'

      await page.click('text=Auto-create Companies');

      // Step 8: Execute import
      await page.click('button:has-text("Start Import")');

      // Wait for import to complete
      await page.waitForSelector('text=Import Complete', { timeout: 30000 });

      // Step 9: Verify import completion
      await expect(page.locator('text=10 contacts imported')).toBeVisible();
      await expect(page.locator('text=0 failed')).toBeVisible();

      // Step 10: Check imported contacts exist
      await page.click('text=View Contacts');
      await page.waitForSelector('[data-testid="contact-table"]', {
        timeout: 5000,
      });

      // Verify at least one imported contact is visible
      await expect(page.locator('text=John Doe')).toBeVisible();
      await expect(page.locator('text=Acme Corp')).toBeVisible();
    });
  });

  test.describe('CSV Upload Validation', () => {
    test('should validate CSV file requirements', async () => {
      // Navigate to import page
      await page.click('text=Import');
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      // Test 1: Valid CSV upload should succeed
      const fileInput = await page.locator('input[type="file"]');
      await fileInput.setInputFiles(VALID_CONTACTS_CSV);
      await page.waitForSelector('text=Column Mapping', { timeout: 10000 });
      await expect(page.locator('text=valid-contacts.csv')).toBeVisible();

      // Go back to upload
      await page.click('button:has-text("Back")');
      await page.waitForSelector('text=Upload CSV', { timeout: 5000 });

      // Test 2: Invalid file type should show error
      // (Playwright file upload validation would be handled by input accept attribute)
      const uploadZone = page
        .locator('[data-testid="csv-upload-zone"]')
        .or(page.locator('text=Drag and drop CSV file'));
      await expect(uploadZone).toBeVisible();

      // Test 3: Empty file validation
      // Create temporary empty CSV
      const emptyCSV = path.join(FIXTURES_DIR, 'temp-empty.csv');
      fs.writeFileSync(emptyCSV, '');

      await fileInput.setInputFiles(emptyCSV);

      // Verify error message
      await expect(
        page.locator('text=empty').or(page.locator('text=no data'))
      ).toBeVisible({
        timeout: 5000,
      });

      // Cleanup
      fs.unlinkSync(emptyCSV);

      // Test 4: File size limit (50MB) - would need large file
      // Skip in automated tests due to file size
    });

    test('should handle CSV parsing errors', async () => {
      // Navigate to import
      await page.click('text=Import');
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      // Create malformed CSV
      const malformedCSV = path.join(FIXTURES_DIR, 'temp-malformed.csv');
      fs.writeFileSync(
        malformedCSV,
        'firstName,lastName,email\n"Unclosed quote,test,test@example.com\n'
      );

      const fileInput = await page.locator('input[type="file"]');
      await fileInput.setInputFiles(malformedCSV);

      // Should show parsing error
      await expect(
        page.locator('text=parse error').or(page.locator('text=invalid format'))
      ).toBeVisible({ timeout: 5000 });

      // Cleanup
      fs.unlinkSync(malformedCSV);
    });
  });

  test.describe('Column Mapping', () => {
    test('should auto-detect and allow manual column mapping', async () => {
      // Navigate and upload
      await page.click('text=Import');
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      const fileInput = await page.locator('input[type="file"]');
      await fileInput.setInputFiles(VALID_CONTACTS_CSV);

      await page.waitForSelector('text=Column Mapping', { timeout: 10000 });

      // Verify auto-detection works
      await expect(
        page.locator('text=firstName').locator('..').locator('text=100%')
      ).toBeVisible();
      await expect(
        page.locator('text=lastName').locator('..').locator('text=100%')
      ).toBeVisible();
      await expect(
        page.locator('text=email').locator('..').locator('text=100%')
      ).toBeVisible();

      // Manually change a mapping
      // Find the dropdown for 'firstName' and change it
      const firstNameDropdown = page
        .locator('select[name*="firstName"]')
        .or(page.locator('[data-testid="mapping-dropdown-firstName"]'))
        .first();

      if (await firstNameDropdown.isVisible()) {
        await firstNameDropdown.selectOption('lastName'); // Change to lastName

        // Verify mapping changed
        await expect(
          page.locator('text=firstName').locator('..').locator('text=lastName')
        ).toBeVisible();

        // Change it back
        await firstNameDropdown.selectOption('firstName');
      }

      // Verify mapping saved (implicit by next step working)
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Validation', { timeout: 5000 });
    });

    test('should handle unmapped columns', async () => {
      // Upload file with extra columns
      await page.click('text=Import');
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      // Create CSV with extra columns
      const extraColumnsCSV = path.join(FIXTURES_DIR, 'temp-extra-columns.csv');
      fs.writeFileSync(
        extraColumnsCSV,
        'firstName,lastName,email,customField1,customField2\nJohn,Doe,john@example.com,value1,value2\n'
      );

      const fileInput = await page.locator('input[type="file"]');
      await fileInput.setInputFiles(extraColumnsCSV);

      await page.waitForSelector('text=Column Mapping', { timeout: 10000 });

      // Verify unmapped columns are shown
      await expect(page.locator('text=customField1')).toBeVisible();
      await expect(
        page.locator('text=Skip column').or(page.locator('text=Unmapped'))
      ).toBeVisible();

      // Cleanup
      fs.unlinkSync(extraColumnsCSV);
    });
  });

  test.describe('Validation Errors', () => {
    test('should display validation errors', async () => {
      // Navigate and upload file with invalid emails
      await page.click('text=Import');
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      const fileInput = await page.locator('input[type="file"]');
      await fileInput.setInputFiles(INVALID_EMAILS_CSV);

      await page.waitForSelector('text=Column Mapping', { timeout: 10000 });

      // Continue to validation
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Validation', { timeout: 5000 });

      // Start validation
      await page.click('button:has-text("Start Validation")');
      await page.waitForSelector('text=Validation Complete', {
        timeout: 15000,
      });

      // Verify errors displayed
      await expect(
        page.locator('text=5 errors').or(page.locator('text=invalid email'))
      ).toBeVisible();

      // Check specific error rows
      await expect(
        page.locator('text=Row 1').or(page.locator('text=invalid-email-format'))
      ).toBeVisible();
      await expect(
        page.locator('text=email').locator('..').locator('text=invalid')
      ).toBeVisible();
    });

    test('should allow filtering and downloading error report', async () => {
      // After validation with errors (from previous test or new session)
      await page.click('text=Import');
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      const fileInput = await page.locator('input[type="file"]');
      await fileInput.setInputFiles(MISSING_REQUIRED_CSV);

      await page.waitForSelector('text=Column Mapping', { timeout: 10000 });
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Validation', { timeout: 5000 });
      await page.click('button:has-text("Start Validation")');
      await page.waitForSelector('text=Validation Complete', {
        timeout: 15000,
      });

      // Filter by error type
      const filterDropdown = page
        .locator('select[name*="errorType"]')
        .or(page.locator('[data-testid="error-filter"]'));

      if (await filterDropdown.isVisible()) {
        await filterDropdown.selectOption('missing_required');

        // Verify filtered results
        await expect(page.locator('text=missing_required')).toBeVisible();
      }

      // Download error report
      const downloadButton = page
        .locator('button:has-text("Download")')
        .or(page.locator('[data-testid="download-errors"]'));

      if (await downloadButton.isVisible()) {
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          downloadButton.click(),
        ]);

        // Verify download
        expect(download.suggestedFilename()).toContain('errors');
        expect(download.suggestedFilename()).toContain('.csv');
      }
    });
  });

  test.describe('Import Options', () => {
    test('should allow configuring import options', async () => {
      // Upload valid CSV and proceed to options
      await page.click('text=Import');
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      const fileInput = await page.locator('input[type="file"]');
      await fileInput.setInputFiles(VALID_CONTACTS_CSV);

      await page.waitForSelector('text=Column Mapping', { timeout: 10000 });
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Validation', { timeout: 5000 });
      await page.click('button:has-text("Start Validation")');
      await page.waitForSelector('text=Validation Complete', {
        timeout: 15000,
      });

      // Navigate to options step
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Import Options', { timeout: 5000 });

      // Test 1: Change duplicate handling
      const duplicateHandlingSelect = page
        .locator('select[name*="duplicate"]')
        .or(page.locator('[data-testid="duplicate-handling"]'));

      if (await duplicateHandlingSelect.isVisible()) {
        await duplicateHandlingSelect.selectOption('update'); // Update existing

        // Verify option saved
        await expect(
          page.locator('option[value="update"][selected]')
        ).toBeVisible();
      }

      // Test 2: Toggle company creation
      const autoCreateCompaniesCheckbox = page
        .locator('input[type="checkbox"][name*="company"]')
        .or(page.locator('[data-testid="auto-create-companies"]'));

      if (await autoCreateCompaniesCheckbox.isVisible()) {
        const isChecked = await autoCreateCompaniesCheckbox.isChecked();
        await autoCreateCompaniesCheckbox.click();

        // Verify toggle
        expect(await autoCreateCompaniesCheckbox.isChecked()).toBe(!isChecked);
      }

      // Test 3: Configure auto-tagging
      const autoTagInput = page
        .locator('input[name*="tag"]')
        .or(page.locator('[data-testid="auto-tag-input"]'));

      if (await autoTagInput.isVisible()) {
        await autoTagInput.fill('imported-2024');

        // Verify tag entered
        await expect(autoTagInput).toHaveValue('imported-2024');
      }

      // Test 4: Change batch size
      const batchSizeInput = page
        .locator('input[name*="batch"]')
        .or(page.locator('[data-testid="batch-size"]'));

      if (await batchSizeInput.isVisible()) {
        await batchSizeInput.fill('50');

        // Verify batch size
        await expect(batchSizeInput).toHaveValue('50');
      }

      // Verify options saved by proceeding
      await page.click('button:has-text("Start Import")');
      await page.waitForSelector('text=Import', { timeout: 5000 });
    });
  });

  test.describe('Import History', () => {
    test('should display import history', async () => {
      // Complete an import first
      await page.click('text=Import');
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      const fileInput = await page.locator('input[type="file"]');
      await fileInput.setInputFiles(VALID_CONTACTS_CSV);

      await page.waitForSelector('text=Column Mapping', { timeout: 10000 });
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Validation', { timeout: 5000 });
      await page.click('button:has-text("Start Validation")');
      await page.waitForSelector('text=Validation Complete', {
        timeout: 15000,
      });
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Import Options', { timeout: 5000 });
      await page.click('button:has-text("Start Import")');
      await page.waitForSelector('text=Import Complete', { timeout: 30000 });

      // Click "View History"
      const historyButton = page
        .locator('button:has-text("History")')
        .or(page.locator('[data-testid="view-history"]'));

      if (await historyButton.isVisible()) {
        await historyButton.click();
        await page.waitForSelector('text=Import History', { timeout: 5000 });

        // Verify import listed
        await expect(page.locator('text=valid-contacts.csv')).toBeVisible();
        await expect(
          page.locator('text=10').locator('..').locator('text=imported')
        ).toBeVisible();

        // Check import statistics
        await expect(
          page.locator('text=Successful').locator('..').locator('text=10')
        ).toBeVisible();
        await expect(
          page.locator('text=Failed').locator('..').locator('text=0')
        ).toBeVisible();

        // Filter by status
        const statusFilter = page
          .locator('select[name*="status"]')
          .or(page.locator('[data-testid="status-filter"]'));

        if (await statusFilter.isVisible()) {
          await statusFilter.selectOption('completed');

          // Verify filtered results
          await expect(page.locator('text=Completed')).toBeVisible();
        }
      }
    });
  });

  test.describe('Unicode and Special Characters', () => {
    test('should handle Unicode characters correctly', async () => {
      // Upload Unicode data CSV
      await page.click('text=Import');
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      const fileInput = await page.locator('input[type="file"]');
      await fileInput.setInputFiles(UNICODE_DATA_CSV);

      await page.waitForSelector('text=Column Mapping', { timeout: 10000 });
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Validation', { timeout: 5000 });
      await page.click('button:has-text("Start Validation")');
      await page.waitForSelector('text=Validation Complete', {
        timeout: 15000,
      });

      // Verify Unicode names are displayed correctly
      await expect(page.locator('text=José García')).toBeVisible();
      await expect(page.locator('text=François Müller')).toBeVisible();
      await expect(page.locator('text=李 明')).toBeVisible();
      await expect(page.locator('text=Владимир Петров')).toBeVisible();

      // Continue import
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Import Options', { timeout: 5000 });
      await page.click('button:has-text("Start Import")');
      await page.waitForSelector('text=Import Complete', { timeout: 30000 });

      // Verify successful import
      await expect(page.locator('text=10 contacts imported')).toBeVisible();
    });
  });

  test.describe('Performance', () => {
    test('should handle large dataset efficiently', async () => {
      // Upload large dataset (100 contacts)
      await page.click('text=Import');
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      const fileInput = await page.locator('input[type="file"]');

      const startTime = Date.now();
      await fileInput.setInputFiles(LARGE_DATASET_CSV);

      await page.waitForSelector('text=Column Mapping', { timeout: 15000 });
      const uploadTime = Date.now() - startTime;

      // Verify upload completed in reasonable time (< 10 seconds)
      expect(uploadTime).toBeLessThan(10000);

      // Verify row count
      await expect(
        page.locator('text=100').or(page.locator('text=101'))
      ).toBeVisible(); // 100 rows + header

      // Proceed to validation
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Validation', { timeout: 5000 });

      const validationStartTime = Date.now();
      await page.click('button:has-text("Start Validation")');
      await page.waitForSelector('text=Validation Complete', {
        timeout: 30000,
      });
      const validationTime = Date.now() - validationStartTime;

      // Validation should complete in reasonable time (< 20 seconds for 100 rows)
      expect(validationTime).toBeLessThan(20000);

      // Proceed to import
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Import Options', { timeout: 5000 });

      const importStartTime = Date.now();
      await page.click('button:has-text("Start Import")');
      await page.waitForSelector('text=Import Complete', { timeout: 60000 });
      const importTime = Date.now() - importStartTime;

      // Import should complete in reasonable time (< 30 seconds for 100 rows)
      expect(importTime).toBeLessThan(30000);

      // Verify all contacts imported
      await expect(page.locator('text=100 contacts imported')).toBeVisible();
    });
  });

  test.describe('Error Recovery', () => {
    test('should allow restarting import after error', async () => {
      // Simulate import error by using invalid data
      await page.click('text=Import');
      await page.waitForSelector('text=Import Contacts', { timeout: 5000 });

      const fileInput = await page.locator('input[type="file"]');
      await fileInput.setInputFiles(INVALID_EMAILS_CSV);

      await page.waitForSelector('text=Column Mapping', { timeout: 10000 });
      await page.click('button:has-text("Next")');
      await page.waitForSelector('text=Validation', { timeout: 5000 });
      await page.click('button:has-text("Start Validation")');
      await page.waitForSelector('text=Validation Complete', {
        timeout: 15000,
      });

      // Should show validation errors
      await expect(page.locator('text=5 errors')).toBeVisible();

      // Go back and start over
      await page
        .click('button:has-text("Cancel")')
        .or(page.click('button:has-text("Back")'))
        .catch(() => {});
      await page
        .click('button:has-text("Start Over")')
        .or(page.click('text=Upload CSV'))
        .catch(() => {});

      // Verify back at upload step
      await expect(
        page.locator('text=Drag and drop').or(page.locator('text=Upload CSV'))
      ).toBeVisible();

      // Upload valid file
      await fileInput.setInputFiles(VALID_CONTACTS_CSV);
      await page.waitForSelector('text=Column Mapping', { timeout: 10000 });

      // Verify successful recovery
      await expect(page.locator('text=valid-contacts.csv')).toBeVisible();
    });
  });
});
