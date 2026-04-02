/**
 * E2E Tests: Contact Search and Filtering
 * Tests search functionality, company filtering, and result accuracy
 */
import {
  test,
  expect,
  Page,
  ElectronApplication,
  _electron as electron,
} from '@playwright/test';
import { NavigationPage } from '../pages/NavigationPage';
import { ContactsPage } from '../pages/ContactsPage';
import {
  generateTestContact,
  generateTestContacts,
} from '../fixtures/test-data';

let app: ElectronApplication;
let page: Page;
let navigation: NavigationPage;
let contactsPage: ContactsPage;

test.describe('Contact Search and Filtering', () => {
  test.beforeAll(async () => {
    app = await electron.launch({
      args: ['.'],
      env: {
        ...process.env,
        NODE_ENV: 'test',
        TESTING: 'true',
      },
      timeout: 30000,
    });

    page = await app.firstWindow();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2000);

    navigation = new NavigationPage(page);
    contactsPage = new ContactsPage(page);

    // Navigate to contacts
    await navigation.navigateToContacts();

    // Create test contacts for searching
    const searchContacts = [
      { ...generateTestContact('SearchAlice'), company: 'SearchCorp' },
      { ...generateTestContact('SearchBob'), company: 'SearchCorp' },
      { ...generateTestContact('SearchCarol'), company: 'DifferentCorp' },
      { ...generateTestContact('UniqueJohn'), company: 'UniqueCorp' },
    ];

    for (const contact of searchContacts) {
      await contactsPage.createContact(contact);
    }

    await page.waitForTimeout(1000);
  });

  test.afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  test('should search contacts by first name', async () => {
    await contactsPage.searchContacts('SearchAlice');

    // Should show search results
    await expect(page.locator('text=SearchAlice')).toBeVisible();

    // Clear search
    await contactsPage.clearSearch();
  });

  test('should search contacts by last name', async () => {
    await contactsPage.searchContacts('User');

    // Should show multiple results with "User" in last name
    const contactCount = await contactsPage.getContactCount();
    expect(contactCount).toBeGreaterThan(0);

    await contactsPage.clearSearch();
  });

  test('should search contacts by email', async () => {
    // Create a contact with a unique email
    const uniqueContact = generateTestContact('EmailSearch');
    await contactsPage.createContact(uniqueContact);

    if (uniqueContact.email) {
      await contactsPage.searchContacts(uniqueContact.email);

      // Should show the contact with matching email
      await expect(page.locator(`text=${uniqueContact.email}`)).toBeVisible();
    }

    await contactsPage.clearSearch();
  });

  test('should search contacts by company name', async () => {
    await contactsPage.searchContacts('SearchCorp');

    // Should show contacts from SearchCorp
    await expect(page.locator('text=SearchCorp')).toBeVisible();

    // Verify multiple results from same company
    const searchCorpMatches = await page.locator('text=SearchCorp').count();
    expect(searchCorpMatches).toBeGreaterThanOrEqual(2);

    await contactsPage.clearSearch();
  });

  test('should return no results for non-existent search term', async () => {
    await contactsPage.searchContacts('NonExistentContact12345');

    // Should show empty state or "no results" message
    const noResultsMessage = page.locator(
      'text=No contacts found, text=No results, text=0 contacts'
    );

    await expect(noResultsMessage.first()).toBeVisible({ timeout: 3000 });

    await contactsPage.clearSearch();
  });

  test('should clear search and show all contacts', async () => {
    // Search for something specific
    await contactsPage.searchContacts('SearchAlice');

    const searchResultCount = await contactsPage.getContactCount();

    // Clear search
    await contactsPage.clearSearch();

    // Should show more contacts now
    const allContactsCount = await contactsPage.getContactCount();
    expect(allContactsCount).toBeGreaterThanOrEqual(searchResultCount);
  });

  test('should filter contacts by company', async () => {
    // This test assumes there's a company filter dropdown
    const companyFilter = page
      .locator('[data-testid="company-filter"], select[name="company"]')
      .first();

    if (await companyFilter.isVisible({ timeout: 2000 }).catch(() => false)) {
      await contactsPage.filterByCompany('SearchCorp');

      // Verify filtered results
      const searchCorpContacts = await page.locator('text=SearchCorp').count();
      expect(searchCorpContacts).toBeGreaterThan(0);

      // Verify other companies are not shown
      const differentCorpVisible = await page
        .locator('text=DifferentCorp')
        .isVisible({ timeout: 1000 })
        .catch(() => false);
      expect(differentCorpVisible).toBe(false);
    } else {
      test.skip();
    }
  });

  test('should handle special characters in search', async () => {
    const specialContact = {
      ...generateTestContact('Special'),
      email: 'test+special@example.com',
    };

    await contactsPage.createContact(specialContact);

    if (specialContact.email) {
      await contactsPage.searchContacts('test+special');

      await expect(page.locator(`text=${specialContact.email}`)).toBeVisible();
    }

    await contactsPage.clearSearch();
  });

  test('should search with partial matches', async () => {
    await contactsPage.searchContacts('Search');

    // Should show multiple contacts with "Search" prefix
    const searchMatches = await page.locator('text=Search').count();
    expect(searchMatches).toBeGreaterThanOrEqual(3);

    await contactsPage.clearSearch();
  });

  test('should be case-insensitive in search', async () => {
    await contactsPage.searchContacts('searchalice');

    // Should still find SearchAlice contact
    await expect(page.locator('text=SearchAlice')).toBeVisible();

    await contactsPage.clearSearch();

    // Try uppercase
    await contactsPage.searchContacts('SEARCHALICE');

    await expect(page.locator('text=SearchAlice')).toBeVisible();

    await contactsPage.clearSearch();
  });

  test('should update search results in real-time', async () => {
    const searchInput = page
      .locator('input[type="search"], input[placeholder*="search" i]')
      .first();

    if (await searchInput.isVisible({ timeout: 2000 }).catch(() => false)) {
      // Type progressively
      await searchInput.fill('S');
      await page.waitForTimeout(800);

      let resultsCount = await contactsPage.getContactCount();

      await searchInput.fill('Se');
      await page.waitForTimeout(800);

      let newResultsCount = await contactsPage.getContactCount();

      // Results should be refined (less or equal)
      expect(newResultsCount).toBeLessThanOrEqual(resultsCount);

      await contactsPage.clearSearch();
    } else {
      test.skip();
    }
  });
});
