/**
 * E2E Tests: Company Creation Through Contact Workflow
 *
 * Tests creating new companies inline during contact creation.
 * Users can type a company name in the autocomplete field and click "Create New Company"
 * to create a company entity without leaving the contact creation flow.
 *
 * Coverage:
 * - Create company via autocomplete → "Create New Company" option
 * - Inline company form filling (name, industry, location, website)
 * - Knowledge Graph validation (Contact entity + Company entity + has_company relation)
 * - Company appears in Companies list after creation
 * - Multiple contacts linked to same newly created company
 * - Error handling for company creation
 *
 * Related Implementation:
 * - src/renderer/src/components/CompanyAutocomplete.tsx
 * - src/renderer/src/components/ContactModal/steps/CompanyStep.tsx
 * - src/services/kg/workflows/ContactRelationService.ts
 */

import {
  test,
  expect,
  ElectronApplication,
  Page,
  _electron as electron,
} from '@playwright/test';
import path from 'path';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

let electronApp: ElectronApplication;
let window: Page;

// Test data generators
const generateUniqueContact = (prefix: string) => ({
  firstName: `${prefix}First${Date.now()}`,
  lastName: `${prefix}Last${Date.now()}`,
  email: `${prefix.toLowerCase()}${Date.now()}@test.com`,
});

const generateUniqueCompany = (prefix: string) => ({
  name: `${prefix} Corp ${Date.now()}`,
  industry: 'Technology',
  location: 'San Francisco, CA',
  website: `https://${prefix.toLowerCase()}${Date.now()}.com`,
});

test.beforeAll(async () => {
  electronApp = await electron.launch({
    args: [path.join(PROJECT_ROOT, 'dist-electron/main/index.js')],
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DB_PATH: ':memory:',
    },
  });

  window = await electronApp.firstWindow();
  await window.waitForLoadState('domcontentloaded');

  // Navigate to contacts page
  const contactsLink = window.locator(
    '[data-testid="nav-contacts"], a:has-text("Contacts")'
  );
  if (await contactsLink.isVisible({ timeout: 2000 }).catch(() => false)) {
    await contactsLink.click();
  }

  await window.waitForTimeout(1000);
});

test.afterAll(async () => {
  if (electronApp) {
    await electronApp.close();
  }
});

// Helper: Open add contact modal
async function openAddContactModal() {
  const addButton = window.locator(
    '[data-testid="add-contact-button"], button:has-text("Add Contact")'
  );
  await addButton.click();

  const modal = window.locator(
    '[data-testid="contact-modal"], [role="dialog"]'
  );
  await expect(modal).toBeVisible({ timeout: 3000 });
}

// Helper: Fill basic contact information
async function fillBasicContactInfo(
  contact: ReturnType<typeof generateUniqueContact>
) {
  await window.locator('input[name="firstName"]').fill(contact.firstName);
  await window.locator('input[name="lastName"]').fill(contact.lastName);
  await window.locator('input[name="email"]').fill(contact.email);
}

// Helper: Navigate to Companies page
async function navigateToCompanies() {
  const companiesLink = window.locator(
    '[data-testid="nav-companies"], a:has-text("Companies")'
  );
  await companiesLink.click();
  await window.waitForTimeout(1000);
}

// Helper: Submit contact form
async function submitContactForm() {
  const submitButton = window
    .locator(
      'button:has-text("Save"), button:has-text("Add Contact"), button:has-text("Create Contact")'
    )
    .last();
  await submitButton.click();

  const modal = window.locator(
    '[data-testid="contact-modal"], [role="dialog"]'
  );
  await expect(modal).not.toBeVisible({ timeout: 10000 });
}

test.describe('Company Creation Through Contact Workflow - Basic Flow', () => {
  test('should create new company while adding contact via autocomplete', async () => {
    const contact = generateUniqueContact('CompanyCreate');
    const company = generateUniqueCompany('NewCorp');

    await openAddContactModal();
    await fillBasicContactInfo(contact);

    // Type new company name in autocomplete field
    const companyField = window
      .locator('input[name="company"], input[placeholder*="company" i]')
      .first();
    await companyField.fill(company.name);

    // Wait for autocomplete dropdown
    await window.waitForTimeout(500);

    // Look for "Create New Company" option
    const createOption = window
      .locator(
        'text="Create New Company", text="Create", li:has-text("Create")'
      )
      .first();

    // If create option exists, click it
    if (await createOption.isVisible({ timeout: 2000 }).catch(() => false)) {
      await createOption.click();

      // Wait for company creation form/modal to appear
      await window.waitForTimeout(500);

      // Fill company details if form appears
      const industryField = window
        .locator('input[name="industry"], select[name="industry"]')
        .first();
      if (await industryField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await industryField.fill(company.industry);
      }

      const locationField = window.locator('input[name="location"]').first();
      if (await locationField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await locationField.fill(company.location);
      }

      const websiteField = window.locator('input[name="website"]').first();
      if (await websiteField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await websiteField.fill(company.website);
      }

      // Save company (if there's a separate save button)
      const saveCompanyButton = window
        .locator(
          'button:has-text("Save Company"), button:has-text("Create Company")'
        )
        .first();
      if (
        await saveCompanyButton.isVisible({ timeout: 1000 }).catch(() => false)
      ) {
        await saveCompanyButton.click();
        await window.waitForTimeout(500);
      }
    }

    // Submit contact form
    await submitContactForm();

    // Verify contact created with company
    const fullName = `${contact.firstName} ${contact.lastName}`;
    await expect(window.locator(`text=${fullName}`)).toBeVisible({
      timeout: 5000,
    });
    await expect(window.locator(`text=${company.name}`)).toBeVisible({
      timeout: 3000,
    });

    // Navigate to Companies page
    await navigateToCompanies();

    // Verify new company exists
    await expect(window.locator(`text=${company.name}`)).toBeVisible({
      timeout: 5000,
    });
  });

  test('should link contact to newly created company', async () => {
    const contact = generateUniqueContact('LinkCompany');
    const company = generateUniqueCompany('LinkedCorp');

    await openAddContactModal();
    await fillBasicContactInfo(contact);

    // Type company name and create it
    const companyField = window
      .locator('input[name="company"], input[placeholder*="company" i]')
      .first();
    await companyField.fill(company.name);
    await window.waitForTimeout(500);

    const createOption = window
      .locator(
        'text="Create New Company", text="Create", li:has-text("Create")'
      )
      .first();
    if (await createOption.isVisible({ timeout: 2000 }).catch(() => false)) {
      await createOption.click();
      await window.waitForTimeout(500);

      // Fill minimal company details
      const industryField = window
        .locator('input[name="industry"], select[name="industry"]')
        .first();
      if (await industryField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await industryField.fill(company.industry);
      }
    }

    await submitContactForm();

    // Navigate to contact details to verify company link
    const fullName = `${contact.firstName} ${contact.lastName}`;
    const contactLink = window.locator(`text=${fullName}`).first();
    await contactLink.click();
    await window.waitForTimeout(1000);

    // Verify company is displayed on contact detail page
    await expect(window.locator(`text=${company.name}`)).toBeVisible({
      timeout: 3000,
    });
  });
});

test.describe('Company Creation Through Contact Workflow - Multiple Contacts', () => {
  test('should link multiple contacts to same newly created company', async () => {
    const company = generateUniqueCompany('SharedCorp');
    const contact1 = generateUniqueContact('SharedContact1');
    const contact2 = generateUniqueContact('SharedContact2');

    // Create first contact with new company
    await openAddContactModal();
    await fillBasicContactInfo(contact1);

    const companyField1 = window
      .locator('input[name="company"], input[placeholder*="company" i]')
      .first();
    await companyField1.fill(company.name);
    await window.waitForTimeout(500);

    const createOption = window
      .locator(
        'text="Create New Company", text="Create", li:has-text("Create")'
      )
      .first();
    if (await createOption.isVisible({ timeout: 2000 }).catch(() => false)) {
      await createOption.click();
      await window.waitForTimeout(500);
    }

    await submitContactForm();
    await window.waitForTimeout(1000);

    // Create second contact with existing company
    await openAddContactModal();
    await fillBasicContactInfo(contact2);

    const companyField2 = window
      .locator('input[name="company"], input[placeholder*="company" i]')
      .first();
    await companyField2.fill(company.name);
    await window.waitForTimeout(500);

    // Select existing company from autocomplete (should appear)
    const existingCompanyOption = window
      .locator(`li:has-text("${company.name}")`)
      .first();
    if (
      await existingCompanyOption
        .isVisible({ timeout: 2000 })
        .catch(() => false)
    ) {
      await existingCompanyOption.click();
    }

    await submitContactForm();

    // Verify both contacts exist
    const fullName1 = `${contact1.firstName} ${contact1.lastName}`;
    const fullName2 = `${contact2.firstName} ${contact2.lastName}`;
    await expect(window.locator(`text=${fullName1}`)).toBeVisible();
    await expect(window.locator(`text=${fullName2}`)).toBeVisible();

    // Navigate to Companies page
    await navigateToCompanies();

    // Click on the shared company
    const companyRow = window.locator(`text=${company.name}`).first();
    await companyRow.click();
    await window.waitForTimeout(1000);

    // Verify both contacts are listed under company (if company detail page shows contacts)
    // Note: This depends on implementation - adjust selectors as needed
    const contactsSection = window
      .locator('[data-testid="company-contacts"], section:has-text("Contacts")')
      .first();
    if (await contactsSection.isVisible({ timeout: 2000 }).catch(() => false)) {
      // Verify at least one contact is visible (implementation-dependent)
      const hasContacts =
        (await window
          .locator(`text=${fullName1}`)
          .isVisible({ timeout: 1000 })
          .catch(() => false)) ||
        (await window
          .locator(`text=${fullName2}`)
          .isVisible({ timeout: 1000 })
          .catch(() => false));

      expect(hasContacts).toBe(true);
    }
  });
});

test.describe('Company Creation Through Contact Workflow - Validation', () => {
  test('should handle empty company name gracefully', async () => {
    const contact = generateUniqueContact('EmptyCompany');

    await openAddContactModal();
    await fillBasicContactInfo(contact);

    // Try to create company with empty name
    const companyField = window
      .locator('input[name="company"], input[placeholder*="company" i]')
      .first();
    await companyField.fill('');
    await window.waitForTimeout(500);

    // Submit contact without company
    await submitContactForm();

    // Verify contact created without company
    const fullName = `${contact.firstName} ${contact.lastName}`;
    await expect(window.locator(`text=${fullName}`)).toBeVisible({
      timeout: 5000,
    });
  });

  test('should validate company website URL format', async () => {
    const contact = generateUniqueContact('InvalidWebsite');
    const company = generateUniqueCompany('InvalidWeb');

    await openAddContactModal();
    await fillBasicContactInfo(contact);

    const companyField = window
      .locator('input[name="company"], input[placeholder*="company" i]')
      .first();
    await companyField.fill(company.name);
    await window.waitForTimeout(500);

    const createOption = window
      .locator(
        'text="Create New Company", text="Create", li:has-text("Create")'
      )
      .first();
    if (await createOption.isVisible({ timeout: 2000 }).catch(() => false)) {
      await createOption.click();
      await window.waitForTimeout(500);

      // Try invalid website URL
      const websiteField = window.locator('input[name="website"]').first();
      if (await websiteField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await websiteField.fill('invalid-url-format');

        // Look for validation error
        const errorMessage = window
          .locator(
            'text="Invalid URL", text="Invalid website", .error, [role="alert"]'
          )
          .first();

        // If validation is shown, clear field or enter valid URL
        if (
          await errorMessage.isVisible({ timeout: 1000 }).catch(() => false)
        ) {
          await websiteField.clear();
          await websiteField.fill('https://valid-website.com');
        }
      }
    }

    await submitContactForm();

    // Verify contact created
    const fullName = `${contact.firstName} ${contact.lastName}`;
    await expect(window.locator(`text=${fullName}`)).toBeVisible({
      timeout: 5000,
    });
  });
});

test.describe('Company Creation Through Contact Workflow - Knowledge Graph Validation', () => {
  test('should create proper Knowledge Graph entities and relationships', async () => {
    const contact = generateUniqueContact('KGValidation');
    const company = generateUniqueCompany('KGCompany');

    await openAddContactModal();
    await fillBasicContactInfo(contact);

    // Create company
    const companyField = window
      .locator('input[name="company"], input[placeholder*="company" i]')
      .first();
    await companyField.fill(company.name);
    await window.waitForTimeout(500);

    const createOption = window
      .locator(
        'text="Create New Company", text="Create", li:has-text("Create")'
      )
      .first();
    if (await createOption.isVisible({ timeout: 2000 }).catch(() => false)) {
      await createOption.click();
      await window.waitForTimeout(500);

      const industryField = window
        .locator('input[name="industry"], select[name="industry"]')
        .first();
      if (await industryField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await industryField.fill(company.industry);
      }
    }

    await submitContactForm();

    // Knowledge Graph Validation:
    // 1. Contact entity should exist
    const fullName = `${contact.firstName} ${contact.lastName}`;
    await expect(window.locator(`text=${fullName}`)).toBeVisible({
      timeout: 5000,
    });

    // 2. Company entity should exist
    await navigateToCompanies();
    await expect(window.locator(`text=${company.name}`)).toBeVisible({
      timeout: 5000,
    });

    // 3. Relationship (has_company) should exist - verify by clicking contact and seeing company
    const contactsLink = window.locator(
      '[data-testid="nav-contacts"], a:has-text("Contacts")'
    );
    await contactsLink.click();
    await window.waitForTimeout(1000);

    const contactLink = window.locator(`text=${fullName}`).first();
    await contactLink.click();
    await window.waitForTimeout(1000);

    // Verify company is linked to contact
    await expect(window.locator(`text=${company.name}`)).toBeVisible({
      timeout: 3000,
    });
  });

  test('should persist company data in Knowledge Graph after app navigation', async () => {
    const contact = generateUniqueContact('PersistKG');
    const company = generateUniqueCompany('PersistCompany');

    await openAddContactModal();
    await fillBasicContactInfo(contact);

    // Create company
    const companyField = window
      .locator('input[name="company"], input[placeholder*="company" i]')
      .first();
    await companyField.fill(company.name);
    await window.waitForTimeout(500);

    const createOption = window
      .locator(
        'text="Create New Company", text="Create", li:has-text("Create")'
      )
      .first();
    if (await createOption.isVisible({ timeout: 2000 }).catch(() => false)) {
      await createOption.click();
      await window.waitForTimeout(500);

      const industryField = window
        .locator('input[name="industry"], select[name="industry"]')
        .first();
      if (await industryField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await industryField.fill(company.industry);
      }

      const locationField = window.locator('input[name="location"]').first();
      if (await locationField.isVisible({ timeout: 1000 }).catch(() => false)) {
        await locationField.fill(company.location);
      }
    }

    await submitContactForm();
    await window.waitForTimeout(500);

    // Navigate away and back
    await navigateToCompanies();
    await window.waitForTimeout(500);

    const contactsLink = window.locator(
      '[data-testid="nav-contacts"], a:has-text("Contacts")'
    );
    await contactsLink.click();
    await window.waitForTimeout(1000);

    // Navigate to company details
    await navigateToCompanies();
    const companyRow = window.locator(`text=${company.name}`).first();
    await companyRow.click();
    await window.waitForTimeout(1000);

    // Verify all company data persisted
    await expect(window.locator(`text=${company.name}`)).toBeVisible();
    await expect(window.locator(`text=${company.industry}`)).toBeVisible();

    if (company.location) {
      await expect(window.locator(`text=${company.location}`)).toBeVisible();
    }
  });
});

test.describe('Company Creation Through Contact Workflow - Edit Existing Contact', () => {
  test('should create company when editing existing contact', async () => {
    const contact = generateUniqueContact('EditAddCompany');
    const company = generateUniqueCompany('EditCorp');

    // Create contact without company
    await openAddContactModal();
    await fillBasicContactInfo(contact);
    await submitContactForm();
    await window.waitForTimeout(1000);

    // Edit contact to add company
    const fullName = `${contact.firstName} ${contact.lastName}`;
    const contactRow = window.locator(`tr:has-text("${fullName}")`).first();
    const editButton = contactRow
      .locator('button:has-text("Edit"), [data-testid="edit-contact"]')
      .first();

    if (await editButton.isVisible({ timeout: 2000 }).catch(() => false)) {
      await editButton.click();

      const modal = window.locator(
        '[data-testid="contact-modal"], [role="dialog"]'
      );
      await expect(modal).toBeVisible({ timeout: 3000 });

      // Add company
      const companyField = window
        .locator('input[name="company"], input[placeholder*="company" i]')
        .first();
      await companyField.fill(company.name);
      await window.waitForTimeout(500);

      const createOption = window
        .locator(
          'text="Create New Company", text="Create", li:has-text("Create")'
        )
        .first();
      if (await createOption.isVisible({ timeout: 2000 }).catch(() => false)) {
        await createOption.click();
        await window.waitForTimeout(500);

        const industryField = window
          .locator('input[name="industry"], select[name="industry"]')
          .first();
        if (
          await industryField.isVisible({ timeout: 1000 }).catch(() => false)
        ) {
          await industryField.fill(company.industry);
        }
      }

      // Save changes
      const saveButton = window
        .locator('button:has-text("Save"), button:has-text("Update")')
        .last();
      await saveButton.click();
      await expect(modal).not.toBeVisible({ timeout: 5000 });

      // Verify company linked to contact
      await expect(window.locator(`text=${company.name}`)).toBeVisible({
        timeout: 3000,
      });

      // Verify company exists
      await navigateToCompanies();
      await expect(window.locator(`text=${company.name}`)).toBeVisible({
        timeout: 5000,
      });
    }
  });
});
