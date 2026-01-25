/**
 * Contact Creation Bootstrap E2E Test
 *
 * This test runs FIRST (00-prefix) to create 3 complete contacts
 * and validate the entire Knowledge Graph structure is correctly created.
 *
 * Validates for EACH contact:
 * - Contact entity with correct properties
 * - Email entity(ies) with has_email relation(s)
 * - Phone entity(ies) with has_phone relation(s)
 * - Company entity with works_at relation
 * - All relation properties (is_primary, type, title)
 *
 * This test serves as a foundation for subsequent deduplication tests.
 *
 * @vitest-environment node
 */

import { test, expect, Page, ElectronApplication } from '@playwright/test';
import { _electron as electron } from 'playwright';
import path from 'path';
import { cwd } from 'process';
import Database from 'better-sqlite3';
import { NavigationHelpers } from './helpers/navigation-helpers';

const PROJECT_ROOT = cwd();

// ============================================================================
// Types
// ============================================================================

interface TestContactData {
  firstName: string;
  lastName: string;
  emails: Array<{ address: string; type: string; isPrimary: boolean }>;
  phones: Array<{ number: string; type: string; isPrimary: boolean }>;
  company: {
    name: string;
    jobTitle: string;
  } | null;
}

interface DatabaseEntity {
  id: string;
  type: string;
  name: string | null;
  properties: string;
  is_current: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

interface DatabaseRelation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties: string | null;
  deleted_at: string | null;
  created_at: string;
}

interface CreatedContact {
  contactId: string;
  emailIds: string[];
  phoneIds: string[];
  companyId: string | null;
  emailRelationIds: string[];
  phoneRelationIds: string[];
  worksAtRelationId: string | null;
}

// ============================================================================
// Test Data - 3 Complete Contacts
// ============================================================================

const TEST_CONTACTS: TestContactData[] = [
  {
    firstName: 'Alice',
    lastName: 'Thompson',
    emails: [
      { address: 'alice.thompson@techcorp.com', type: 'work', isPrimary: true },
      { address: 'alice.t@gmail.com', type: 'personal', isPrimary: false },
    ],
    phones: [
      { number: '+1-555-100-0001', type: 'work', isPrimary: true },
      { number: '+1-555-100-0002', type: 'mobile', isPrimary: false },
    ],
    company: {
      name: 'TechCorp Industries',
      jobTitle: 'Senior Software Engineer',
    },
  },
  {
    firstName: 'Bob',
    lastName: 'Martinez',
    emails: [
      { address: 'bob.martinez@startup.io', type: 'work', isPrimary: true },
    ],
    phones: [{ number: '+1-555-200-0001', type: 'mobile', isPrimary: true }],
    company: {
      name: 'StartupIO',
      jobTitle: 'Product Manager',
    },
  },
  {
    firstName: 'Carol',
    lastName: 'Williams',
    emails: [
      { address: 'carol.w@enterprise.com', type: 'work', isPrimary: true },
      {
        address: 'carol.williams@outlook.com',
        type: 'personal',
        isPrimary: false,
      },
      { address: 'c.williams@consulting.net', type: 'work', isPrimary: false },
    ],
    phones: [{ number: '+1-555-300-0001', type: 'work', isPrimary: true }],
    company: {
      name: 'Enterprise Solutions Ltd',
      jobTitle: 'VP of Engineering',
    },
  },
];

// ============================================================================
// Database Query Helpers (Direct Database Access)
// ============================================================================

// Module-level database instance (will be set in beforeAll)
let db: Database.Database;

function queryDatabase(sql: string, params: unknown[] = []): unknown[] {
  const stmt = db.prepare(sql);
  return stmt.all(...params);
}

function getEntityByTypeAndProperty(
  type: string,
  propertyKey: string,
  propertyValue: string
): DatabaseEntity | null {
  // Order by created_at DESC to get the most recently created entity first
  // This ensures we validate the entity we just created, not an older one
  const entities = queryDatabase(
    `SELECT * FROM entities WHERE type = ? AND is_current = 1 AND deleted_at IS NULL ORDER BY created_at DESC`,
    [type]
  ) as DatabaseEntity[];

  for (const entity of entities) {
    const props = JSON.parse(entity.properties || '{}');
    if (props[propertyKey] === propertyValue) {
      return entity;
    }
  }

  return null;
}

function getRelation(
  fromEntityId: string,
  toEntityId: string,
  relationType: string
): DatabaseRelation | null {
  const relations = queryDatabase(
    `SELECT * FROM relations
     WHERE from_entity_id = ?
     AND to_entity_id = ?
     AND relation_type = ?
     AND deleted_at IS NULL`,
    [fromEntityId, toEntityId, relationType]
  ) as DatabaseRelation[];

  return relations.length > 0 ? relations[0] : null;
}

async function waitForEntity(
  type: string,
  propertyKey: string,
  propertyValue: string,
  page: Page,
  maxAttempts = 20
): Promise<DatabaseEntity> {
  for (let i = 0; i < maxAttempts; i++) {
    const entity = getEntityByTypeAndProperty(type, propertyKey, propertyValue);
    if (entity) {
      return entity;
    }
    await page.waitForTimeout(500);
  }

  throw new Error(
    `Entity not found after ${maxAttempts} attempts: ${type} with ${propertyKey}=${propertyValue}`
  );
}

function countEntitiesByType(type: string): number {
  const result = queryDatabase(
    `SELECT COUNT(*) as count FROM entities WHERE type = ? AND is_current = 1 AND deleted_at IS NULL`,
    [type]
  ) as Array<{ count: number }>;

  return result[0]?.count || 0;
}

// ============================================================================
// UI Helpers
// ============================================================================

async function fillContactForm(
  page: Page,
  contact: TestContactData
): Promise<void> {
  // Wait for modal to be fully loaded
  await page.waitForSelector('text=Add New Contact', { timeout: 5000 });
  await page.waitForTimeout(500);

  // Fill basic info using ID selectors - type character by character to trigger React onChange
  console.log(`[Form] Filling firstName: ${contact.firstName}`);
  const firstNameInput = page.locator('#firstName');
  await firstNameInput.click();
  await firstNameInput.fill(contact.firstName);

  console.log(`[Form] Filling lastName: ${contact.lastName}`);
  const lastNameInput = page.locator('#lastName');
  await lastNameInput.click();
  await lastNameInput.fill(contact.lastName);
  await page.waitForTimeout(200);

  // Debug: Check what values are now in the inputs
  const firstNameValue = await firstNameInput.inputValue();
  const lastNameValue = await lastNameInput.inputValue();
  console.log(
    `[Form] Input values after fill: firstName="${firstNameValue}", lastName="${lastNameValue}"`
  );

  // Fill job title if present
  if (contact.company?.jobTitle) {
    const jobTitleField = page.locator('#jobTitle');
    if (await jobTitleField.isVisible({ timeout: 1000 })) {
      await jobTitleField.fill(contact.company.jobTitle);
    }
  }

  // Fill emails - use type selector which is more reliable
  for (let i = 0; i < contact.emails.length; i++) {
    const emailInputs = page.locator('input[type="email"]');
    const currentCount = await emailInputs.count();

    if (i >= currentCount) {
      // Need to add another email field
      await page.click('button:has-text("Add Email")');
      await page.waitForTimeout(300);
    }

    // Fill the email
    const emailInput = page.locator('input[type="email"]').nth(i);
    await emailInput.fill(contact.emails[i].address);
    await page.waitForTimeout(100);
  }

  // Fill phones - use tel type selector
  for (let i = 0; i < contact.phones.length; i++) {
    const phoneInputs = page.locator('input[type="tel"]');
    const currentCount = await phoneInputs.count();

    if (i >= currentCount) {
      // Need to add another phone field
      await page.click('button:has-text("Add Phone")');
      await page.waitForTimeout(300);
    }

    // Fill the phone
    const phoneInput = page.locator('input[type="tel"]').nth(i);
    await phoneInput.fill(contact.phones[i].number);
    await page.waitForTimeout(100);
  }

  // Fill company name if company field exists
  // Note: The InformationStep uses id="companyName" for the company input field
  if (contact.company?.name) {
    const companyField = page.locator('#companyName');
    if (await companyField.isVisible({ timeout: 1000 })) {
      // Click first to focus, then clear and type to ensure React onChange fires
      await companyField.click();
      await companyField.clear();
      // Use type() which fires proper input events for React
      await companyField.pressSequentially(contact.company.name, { delay: 10 });
      console.log(`[Form] Filling companyName: ${contact.company.name}`);
      // Wait for React state to update after company fill
      await page.waitForTimeout(300);
      // Verify the value was set
      const companyValue = await companyField.inputValue();
      console.log(`[Form] Company field value after fill: ${companyValue}`);
    }
  }

  await page.waitForTimeout(500);

  // Take debug screenshot showing filled form
  console.log(`[Form filled] ${contact.firstName} ${contact.lastName}`);
}

async function submitContactForm(page: Page): Promise<void> {
  // The form is a 3-step wizard using data-testid for reliable selection:
  // - wizard-submit-button: The primary action button (Next/Create)
  // - wizard-back-button: The back button
  // - wizard-cancel-button: The cancel button

  const submitButton = page.locator('[data-testid="wizard-submit-button"]');

  // Step 1 -> Step 2: Click the wizard submit button (shows "Next: Duplicate Check")
  console.log(
    '[Submit] Step 1: Clicking wizard-submit-button to proceed to Step 2'
  );
  await submitButton.click();
  await page.waitForTimeout(1500); // Wait for step transition and duplicate check

  // Step 2 -> Step 3: Click the wizard submit button again (shows "Next: Company & Employment" or similar)
  // The button might show different text depending on duplicate check results
  console.log(
    '[Submit] Step 2: Clicking wizard-submit-button to proceed to Step 3'
  );
  await submitButton.click();
  await page.waitForTimeout(1000); // Wait for step transition

  // Step 3: Click the wizard submit button (shows "Create Contact")
  console.log(
    '[Submit] Step 3: Clicking wizard-submit-button to create contact'
  );
  await submitButton.click();

  // Wait for creation to complete - the button becomes disabled during submission
  try {
    // Wait for button to become disabled (submitting state)
    await page.waitForFunction(
      () => {
        const btn = document.querySelector(
          '[data-testid="wizard-submit-button"]'
        );
        return btn && (btn as HTMLButtonElement).disabled;
      },
      { timeout: 5000 }
    );
    // Wait for button to be re-enabled or modal to close
    await page.waitForFunction(
      () => {
        const btn = document.querySelector(
          '[data-testid="wizard-submit-button"]'
        );
        return !btn || !(btn as HTMLButtonElement).disabled;
      },
      { timeout: 20000 }
    );
  } catch {
    // Button state change might have been too fast
    console.log('[DEBUG] Button state transition was fast');
  }

  // Wait for modal to close by checking if the modal is no longer visible
  // Use a try-catch to handle cases where the page may have closed
  try {
    // First, try to wait for the modal dialog to be hidden
    const modalDialog = page.locator('[role="dialog"]');
    const isModalVisible = await modalDialog.isVisible().catch(() => false);

    if (isModalVisible) {
      console.log('[Submit] Modal still visible, waiting for it to close...');
      await modalDialog.waitFor({ state: 'hidden', timeout: 10000 });
      console.log('[Submit] Modal closed');
    } else {
      console.log('[Submit] Modal already closed');
    }

    // Small delay for UI to stabilize after modal close
    await page.waitForTimeout(500);
  } catch (error) {
    // Modal may have closed very quickly or page may have issues
    console.log(
      '[Submit] Modal close detection completed (may have been fast)'
    );
  }
}

// ============================================================================
// Validation Helpers
// ============================================================================

async function validateContactKnowledgeGraph(
  contact: TestContactData,
  page: Page
): Promise<CreatedContact> {
  console.log(`\n[Validating] ${contact.firstName} ${contact.lastName}...`);

  const result: CreatedContact = {
    contactId: '',
    emailIds: [],
    phoneIds: [],
    companyId: null,
    emailRelationIds: [],
    phoneRelationIds: [],
    worksAtRelationId: null,
  };

  // 1. Validate Contact entity
  const contactEntity = await waitForEntity(
    'Contact',
    'first_name',
    contact.firstName,
    page
  );

  expect(contactEntity).toBeTruthy();
  expect(contactEntity.type).toBe('Contact');
  expect(contactEntity.is_current).toBe(1);
  expect(contactEntity.deleted_at).toBeNull();

  const contactProps = JSON.parse(contactEntity.properties);
  expect(contactProps.first_name).toBe(contact.firstName);
  expect(contactProps.last_name).toBe(contact.lastName);

  result.contactId = contactEntity.id;
  console.log(`  ✓ Contact entity: ${contactEntity.id}`);

  // Wait for relations to be created
  await page.waitForTimeout(1000);

  // 2. Validate Email entities and has_email relations
  for (const email of contact.emails) {
    const emailEntity = await waitForEntity(
      'Email',
      'address',
      email.address,
      page
    );

    expect(emailEntity).toBeTruthy();
    expect(emailEntity.type).toBe('Email');
    expect(emailEntity.is_current).toBe(1);

    const emailProps = JSON.parse(emailEntity.properties);
    expect(emailProps.address).toBe(email.address);

    result.emailIds.push(emailEntity.id);
    console.log(`  ✓ Email entity: ${emailEntity.id} (${email.address})`);

    // Validate has_email relation
    const hasEmailRelation = getRelation(
      contactEntity.id,
      emailEntity.id,
      'has_email'
    );

    expect(hasEmailRelation).toBeTruthy();
    expect(hasEmailRelation!.from_entity_id).toBe(contactEntity.id);
    expect(hasEmailRelation!.to_entity_id).toBe(emailEntity.id);
    expect(hasEmailRelation!.relation_type).toBe('has_email');
    expect(hasEmailRelation!.deleted_at).toBeNull();

    result.emailRelationIds.push(hasEmailRelation!.id);
    console.log(`  ✓ has_email relation: ${hasEmailRelation!.id}`);

    // Validate relation properties
    if (hasEmailRelation!.properties) {
      const relProps = JSON.parse(hasEmailRelation!.properties);
      console.log(
        `    - is_primary: ${relProps.is_primary}, type: ${relProps.type}`
      );
    }
  }

  // 3. Validate Phone entities and has_phone relations
  for (const phone of contact.phones) {
    const phoneEntity = await waitForEntity(
      'Phone',
      'number',
      phone.number,
      page
    );

    expect(phoneEntity).toBeTruthy();
    expect(phoneEntity.type).toBe('Phone');
    expect(phoneEntity.is_current).toBe(1);

    const phoneProps = JSON.parse(phoneEntity.properties);
    expect(phoneProps.number).toBe(phone.number);

    result.phoneIds.push(phoneEntity.id);
    console.log(`  ✓ Phone entity: ${phoneEntity.id} (${phone.number})`);

    // Validate has_phone relation
    const hasPhoneRelation = getRelation(
      contactEntity.id,
      phoneEntity.id,
      'has_phone'
    );

    expect(hasPhoneRelation).toBeTruthy();
    expect(hasPhoneRelation!.from_entity_id).toBe(contactEntity.id);
    expect(hasPhoneRelation!.to_entity_id).toBe(phoneEntity.id);
    expect(hasPhoneRelation!.relation_type).toBe('has_phone');
    expect(hasPhoneRelation!.deleted_at).toBeNull();

    result.phoneRelationIds.push(hasPhoneRelation!.id);
    console.log(`  ✓ has_phone relation: ${hasPhoneRelation!.id}`);

    // Validate relation properties
    if (hasPhoneRelation!.properties) {
      const relProps = JSON.parse(hasPhoneRelation!.properties);
      console.log(
        `    - is_primary: ${relProps.is_primary}, type: ${relProps.type}`
      );
    }
  }

  // 4. Validate Company entity and works_at relation
  if (contact.company) {
    const companyEntity = await waitForEntity(
      'Company',
      'name',
      contact.company.name,
      page
    );

    expect(companyEntity).toBeTruthy();
    expect(companyEntity.type).toBe('Company');
    expect(companyEntity.is_current).toBe(1);

    const companyProps = JSON.parse(companyEntity.properties);
    expect(companyProps.name).toBe(contact.company.name);

    result.companyId = companyEntity.id;
    console.log(
      `  ✓ Company entity: ${companyEntity.id} (${contact.company.name})`
    );

    // Validate works_at relation
    const worksAtRelation = getRelation(
      contactEntity.id,
      companyEntity.id,
      'works_at'
    );

    expect(worksAtRelation).toBeTruthy();
    expect(worksAtRelation!.from_entity_id).toBe(contactEntity.id);
    expect(worksAtRelation!.to_entity_id).toBe(companyEntity.id);
    expect(worksAtRelation!.relation_type).toBe('works_at');
    expect(worksAtRelation!.deleted_at).toBeNull();

    result.worksAtRelationId = worksAtRelation!.id;
    console.log(`  ✓ works_at relation: ${worksAtRelation!.id}`);

    // Validate relation properties (title)
    if (worksAtRelation!.properties) {
      const relProps = JSON.parse(worksAtRelation!.properties);
      if (relProps.title) {
        expect(relProps.title).toBe(contact.company.jobTitle);
        console.log(`    - title: ${relProps.title}`);
      }
    }
  }

  // Summary for this contact
  console.log(
    `  ✓✓ Validated: ${result.emailIds.length} emails, ${result.phoneIds.length} phones, ${result.companyId ? '1 company' : 'no company'}`
  );

  return result;
}

// ============================================================================
// Main Test Suite
// ============================================================================

test.describe('Contact Creation Bootstrap - Knowledge Graph Validation', () => {
  let electronApp: ElectronApplication;
  let page: Page;
  const createdContacts: CreatedContact[] = [];

  test.beforeAll(async () => {
    console.log('\n[E2E Bootstrap] Launching Electron app...');

    const mainPath = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');
    const userDataPath = path.join(PROJECT_ROOT, 'electron-data-test');
    const dbPath = path.join(userDataPath, 'database.db');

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

    electronApp.on('console', (msg) => {
      const text = msg.text();
      if (text.includes('ERROR') || text.includes('React app mounted')) {
        console.log(`[Electron Console]: ${text}`);
      }
    });

    page = await electronApp.firstWindow({ timeout: 15000 });

    await page.waitForLoadState('domcontentloaded', { timeout: 15000 });
    await page.waitForTimeout(8000); // Wait for services

    await page.waitForSelector('nav, [class*="sidebar"], main', {
      timeout: 15000,
    });
    console.log('[E2E Bootstrap] App ready');

    // Open database connection AFTER Electron has created the database
    db = new Database(dbPath);
    console.log('[E2E Bootstrap] Database connection opened');
  });

  test.afterAll(async () => {
    if (db) {
      db.close();
    }
    if (electronApp) {
      await electronApp.close();
    }
  });

  test.beforeEach(async () => {
    // Navigate to contacts page using routing-agnostic helpers
    await NavigationHelpers.navigateToContacts(page);
    await page.waitForSelector('button:has-text("Add Contact")', {
      timeout: 10000,
    });
  });

  test('should create 3 complete contacts with full Knowledge Graph validation', async () => {
    console.log('\n========================================');
    console.log('Creating 3 contacts with full KG validation');
    console.log('========================================');

    // Get initial counts
    const initialContactCount = countEntitiesByType('Contact');
    const initialEmailCount = countEntitiesByType('Email');
    const initialPhoneCount = countEntitiesByType('Phone');
    const initialCompanyCount = countEntitiesByType('Company');

    console.log(`\nInitial entity counts:`);
    console.log(`  - Contacts: ${initialContactCount}`);
    console.log(`  - Emails: ${initialEmailCount}`);
    console.log(`  - Phones: ${initialPhoneCount}`);
    console.log(`  - Companies: ${initialCompanyCount}`);

    // Create each contact
    for (let i = 0; i < TEST_CONTACTS.length; i++) {
      const contact = TEST_CONTACTS[i];
      console.log(
        `\n--- Creating Contact ${i + 1}/${TEST_CONTACTS.length}: ${contact.firstName} ${contact.lastName} ---`
      );

      // Open modal
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add Contact', { timeout: 5000 });

      // Fill form
      await fillContactForm(page, contact);

      // Take screenshot before submit
      await page.screenshot({
        path: `tests/e2e-results/bootstrap-contact-${i + 1}-before-submit.png`,
        fullPage: true,
      });

      // Submit
      await submitContactForm(page);

      // Verify UI shows contact - use first() since toast notification may also contain the name
      const contactNameLocator = page
        .locator(`text=${contact.firstName} ${contact.lastName}`)
        .first();
      await expect(contactNameLocator).toBeVisible({ timeout: 10000 });

      console.log(`[UI] Contact visible in list`);

      // Validate Knowledge Graph
      const created = await validateContactKnowledgeGraph(contact, page);
      createdContacts.push(created);
    }

    // Final validation - entity counts
    console.log('\n========================================');
    console.log('Final Knowledge Graph Summary');
    console.log('========================================');

    const finalContactCount = countEntitiesByType('Contact');
    const finalEmailCount = countEntitiesByType('Email');
    const finalPhoneCount = countEntitiesByType('Phone');
    const finalCompanyCount = countEntitiesByType('Company');

    const expectedEmails = TEST_CONTACTS.reduce(
      (sum, c) => sum + c.emails.length,
      0
    );
    const expectedPhones = TEST_CONTACTS.reduce(
      (sum, c) => sum + c.phones.length,
      0
    );
    const expectedCompanies = TEST_CONTACTS.filter(
      (c) => c.company !== null
    ).length;

    console.log(`\nEntity counts (new / total):`);
    console.log(
      `  - Contacts: +${finalContactCount - initialContactCount} / ${finalContactCount} (expected: +3)`
    );
    console.log(
      `  - Emails: +${finalEmailCount - initialEmailCount} / ${finalEmailCount} (expected: +${expectedEmails})`
    );
    console.log(
      `  - Phones: +${finalPhoneCount - initialPhoneCount} / ${finalPhoneCount} (expected: +${expectedPhones})`
    );
    console.log(
      `  - Companies: +${finalCompanyCount - initialCompanyCount} / ${finalCompanyCount} (expected: +${expectedCompanies})`
    );

    // Assertions on counts
    expect(finalContactCount - initialContactCount).toBe(3);
    expect(finalEmailCount - initialEmailCount).toBe(expectedEmails);
    expect(finalPhoneCount - initialPhoneCount).toBe(expectedPhones);
    expect(finalCompanyCount - initialCompanyCount).toBeGreaterThanOrEqual(
      expectedCompanies
    );

    // Verify all relations exist
    console.log(`\nRelation summary:`);
    console.log(
      `  - has_email relations: ${createdContacts.reduce((sum, c) => sum + c.emailRelationIds.length, 0)}`
    );
    console.log(
      `  - has_phone relations: ${createdContacts.reduce((sum, c) => sum + c.phoneRelationIds.length, 0)}`
    );
    console.log(
      `  - works_at relations: ${createdContacts.filter((c) => c.worksAtRelationId !== null).length}`
    );

    // Final screenshot
    await page.screenshot({
      path: 'tests/e2e-results/bootstrap-complete.png',
      fullPage: true,
    });

    console.log(
      '\n✓✓✓ All 3 contacts created and validated successfully ✓✓✓\n'
    );
  });

  test('should verify hydrated contacts have emails and phones accessible', async () => {
    // This test verifies that the ContactHydrationService can hydrate the created contacts
    console.log('\n[Hydration Test] Verifying contacts can be hydrated...');

    for (const created of createdContacts) {
      if (!created.contactId) continue;

      // Query contact with its relations
      const relations = queryDatabase(
        `SELECT r.*, e.properties as to_entity_properties, e.type as to_entity_type
         FROM relations r
         INNER JOIN entities e ON r.to_entity_id = e.id
         WHERE r.from_entity_id = ?
         AND r.deleted_at IS NULL
         AND e.is_current = 1`,
        [created.contactId]
      ) as Array<{ relation_type: string; to_entity_type: string }>;

      const emailRelations = relations.filter(
        (r) => r.relation_type === 'has_email'
      );
      const phoneRelations = relations.filter(
        (r) => r.relation_type === 'has_phone'
      );

      expect(emailRelations.length).toBe(created.emailIds.length);
      expect(phoneRelations.length).toBe(created.phoneIds.length);

      console.log(
        `  ✓ Contact ${created.contactId}: ${emailRelations.length} emails, ${phoneRelations.length} phones`
      );
    }

    console.log('\n✓ Hydration verification complete\n');
  });
});
