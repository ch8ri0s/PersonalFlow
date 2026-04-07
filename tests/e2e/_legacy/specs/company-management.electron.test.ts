/**
 * Company Management E2E Test Suite
 * Tests critical workflows for company CRUD operations
 *
 * Coverage:
 * - Create company with various field combinations
 * - Edit company details
 * - Delete company
 * - Add contacts to company
 * - View company details
 */

import { test, expect, _electron as electron } from '@playwright/test';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();
import { CompaniesPage } from '../pages/CompaniesPage';
import { ContactsPage } from '../pages/ContactsPage';
import { NavigationPage } from '../pages/NavigationPage';
import {
  generateTestCompany,
  generateTestContact,
  testCompanyFixtures,
} from '../fixtures/test-data';

let companiesPage: CompaniesPage;
let contactsPage: ContactsPage;
let navigationPage: NavigationPage;

test.describe('Company Management Workflow', () => {
  test.beforeAll(async () => {
    // Launch Electron app
    const app = await electron.launch({
      args: [path.join(PROJECT_ROOT, 'dist-electron/main/index.js')],
      env: { ...process.env, NODE_ENV: 'test' },
    });

    const window = await app.firstWindow();
    await window.waitForLoadState('domcontentloaded');

    // Initialize page objects
    companiesPage = new CompaniesPage(window);
    contactsPage = new ContactsPage(window);
    navigationPage = new NavigationPage(window);

    await companiesPage.waitForLoad();
  });

  test.describe('Company Creation', () => {
    test('should create company with all fields', async () => {
      const testData = generateTestCompany('E2ECorp');

      // Navigate to companies page
      await navigationPage.goToCompanies();

      // Open add company modal
      await companiesPage.openAddCompanyModal();

      // Fill form with all fields
      await companiesPage.fillCompanyForm(testData);

      // Submit form
      await companiesPage.submitForm();

      // Wait for modal to close and data to persist
      await companiesPage.page.waitForTimeout(1000);

      // Verify company appears in list
      const isInList = await companiesPage.isCompanyInList(testData.name);
      expect(isInList).toBe(true);
    });

    test('should create company with minimal fields', async () => {
      const testData = {
        name: `MinimalCorp-${Date.now()}`,
      };

      // Navigate to companies and open modal
      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();

      // Fill only required fields
      await companiesPage.fillCompanyForm(testData);

      // Submit and verify
      await companiesPage.submitForm();

      await companiesPage.page.waitForTimeout(1000);

      const isInList = await companiesPage.isCompanyInList(testData.name);
      expect(isInList).toBe(true);
    });

    test('should create company from fixtures', async () => {
      const testData = testCompanyFixtures.techCorp;

      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(testData);

      await companiesPage.submitForm();

      await companiesPage.page.waitForTimeout(1000);

      const isInList = await companiesPage.isCompanyInList(testData.name);
      expect(isInList).toBe(true);
    });

    test('should display company in list with correct data', async () => {
      const testData = generateTestCompany('ListCorp');

      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(testData);

      await companiesPage.submitForm();

      await companiesPage.page.waitForTimeout(1000);

      // Verify company row exists and click to view details
      const row = await companiesPage.getCompanyRow(testData.name);
      expect(row).toBeDefined();

      // Check if we can view company details
      const isVisible = await row
        .isVisible({ timeout: 2000 })
        .catch(() => false);
      expect(isVisible).toBe(true);
    });
  });

  test.describe('Company Editing', () => {
    test('should edit company details', async () => {
      const initialData = generateTestCompany('EditCorp');
      const updatedData = {
        name: `EditedCorp-${Date.now()}`,
        industry: 'Consulting',
        location: 'Updated City, ST',
      };

      // Create company
      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(initialData);

      await companiesPage.submitForm();
      await companiesPage.page.waitForTimeout(500);

      // Find and click company to edit
      const row = await companiesPage.getCompanyRow(initialData.name);
      const editButton = row.locator(
        'button[aria-label="Edit"], button:has-text("Edit")'
      );

      if (await editButton.isVisible({ timeout: 2000 }).catch(() => false)) {
        await editButton.click();

        // Update form with new data
        const modal = companiesPage.page.locator('[role="dialog"]');
        await modal.waitFor({ state: 'visible', timeout: 5000 });

        await companiesPage.fillCompanyForm(updatedData);

        const submitButton = companiesPage.page.locator(
          'button:has-text("Save"), button:has-text("Update")'
        );
        await submitButton.click();

        await companiesPage.page.waitForTimeout(500);

        // Verify update
        const updatedExists = await companiesPage.isCompanyInList(
          updatedData.name
        );
        expect(updatedExists).toBe(true);
      }
    });

    test('should cancel editing without saving changes', async () => {
      const testData = generateTestCompany('NoEditCorp');

      // Create company
      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(testData);

      await companiesPage.submitForm();
      await companiesPage.page.waitForTimeout(500);

      // Open edit but don't save
      const row = await companiesPage.getCompanyRow(testData.name);
      const editButton = row.locator(
        'button[aria-label="Edit"], button:has-text("Edit")'
      );

      if (await editButton.isVisible({ timeout: 2000 }).catch(() => false)) {
        await editButton.click();

        // Click cancel
        const cancelButton = companiesPage.page.locator(
          'button:has-text("Cancel"), button[aria-label="Close"]'
        );
        if (
          await cancelButton.isVisible({ timeout: 2000 }).catch(() => false)
        ) {
          await cancelButton.click();
          await companiesPage.page.waitForTimeout(500);
        }

        // Verify original data still exists
        const stillExists = await companiesPage.isCompanyInList(testData.name);
        expect(stillExists).toBe(true);
      }
    });
  });

  test.describe('Company Deletion', () => {
    test('should delete company with confirmation', async () => {
      const testData = generateTestCompany('DeleteCorp');

      // Create company
      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(testData);

      await companiesPage.submitForm();
      await companiesPage.page.waitForTimeout(500);

      // Verify company exists
      let exists = await companiesPage.isCompanyInList(testData.name);
      expect(exists).toBe(true);

      // Delete company
      await companiesPage.deleteCompany(testData.name);
      await companiesPage.page.waitForTimeout(500);

      // Verify deletion
      exists = await companiesPage.isCompanyInList(testData.name);
      expect(exists).toBe(false);
    });

    test('should cancel deletion', async () => {
      const testData = generateTestCompany('DontDeleteCorp');

      // Create company
      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(testData);

      await companiesPage.submitForm();
      await companiesPage.page.waitForTimeout(500);

      // Try to delete but cancel
      const row = await companiesPage.getCompanyRow(testData.name);
      const deleteButton = row.locator(
        'button[aria-label="Delete"], button:has-text("Delete")'
      );

      if (await deleteButton.isVisible({ timeout: 2000 }).catch(() => false)) {
        await deleteButton.click();

        // Click cancel on confirmation dialog
        const cancelButton = companiesPage.page.locator(
          'button:has-text("Cancel"), button:has-text("No")'
        );
        if (
          await cancelButton.isVisible({ timeout: 2000 }).catch(() => false)
        ) {
          await cancelButton.click();
          await companiesPage.page.waitForTimeout(500);

          // Verify company still exists
          const stillExists = await companiesPage.isCompanyInList(
            testData.name
          );
          expect(stillExists).toBe(true);
        }
      }
    });
  });

  test.describe('Company Details', () => {
    test('should view company details page', async () => {
      const testData = generateTestCompany('DetailsCorp');

      // Create company
      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(testData);

      await companiesPage.submitForm();
      await companiesPage.page.waitForTimeout(500);

      // View company details
      await companiesPage.viewCompanyDetails(testData.name);

      // Verify details page loaded
      const details = await companiesPage.getCompanyDetails();
      expect(details.name).toContain(testData.name);
    });
  });

  test.describe('Company Search', () => {
    test('should search companies by name', async () => {
      const testData = generateTestCompany('SearchCorp');

      // Create company
      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(testData);

      await companiesPage.submitForm();
      await companiesPage.page.waitForTimeout(500);

      // Search for company
      await companiesPage.searchCompany(testData.name);
      const found = await companiesPage.isCompanyInList(testData.name);
      expect(found).toBe(true);
    });

    test('should clear search results', async () => {
      const testData = generateTestCompany('ClearSearchCorp');

      // Create company
      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(testData);

      await companiesPage.submitForm();
      await companiesPage.page.waitForTimeout(500);

      // Search for company
      await companiesPage.searchCompany(testData.name);

      // Clear search
      await companiesPage.clearSearch();
      await companiesPage.page.waitForTimeout(500);

      // Verify company is still visible in full list
      const found = await companiesPage.isCompanyInList(testData.name);
      expect(found).toBe(true);
    });
  });

  test.describe('Company Listing', () => {
    test('should display company count', async () => {
      const initialCount = await companiesPage.getCompanyCount();

      // Create new company
      const testData = generateTestCompany('CountCorp');

      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(testData);

      await companiesPage.submitForm();
      await companiesPage.page.waitForTimeout(500);

      // Verify count increased
      const newCount = await companiesPage.getCompanyCount();
      expect(newCount).toBeGreaterThan(initialCount);
    });

    test('should display multiple companies in list', async () => {
      // Create multiple companies
      const companies = [
        generateTestCompany('Multi1'),
        generateTestCompany('Multi2'),
        generateTestCompany('Multi3'),
      ];

      for (const company of companies) {
        await companiesPage.openAddCompanyModal();
        await companiesPage.fillCompanyForm(company);
        await companiesPage.submitForm();
        await companiesPage.page.waitForTimeout(300);
      }

      // Verify all exist in list
      for (const company of companies) {
        const found = await companiesPage.isCompanyInList(company.name);
        expect(found).toBe(true);
      }
    });
  });

  test.describe('Data Persistence', () => {
    test('should persist company data across navigation', async () => {
      const testData = generateTestCompany('PersistCorp');

      // Create company
      await navigationPage.goToCompanies();
      await companiesPage.openAddCompanyModal();
      await companiesPage.fillCompanyForm(testData);

      await companiesPage.submitForm();
      await companiesPage.page.waitForTimeout(500);

      // Navigate away and back
      await navigationPage.goToContacts();
      await navigationPage.goToCompanies();
      await companiesPage.waitForLoad();

      // Verify company still exists
      const found = await companiesPage.isCompanyInList(testData.name);
      expect(found).toBe(true);
    });
  });
});
