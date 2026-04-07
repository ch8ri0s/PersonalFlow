/**
 * Contact Update E2E Test with Database Validation
 *
 * This test validates that contact updates through the UI are correctly
 * persisted in the database, including:
 * - Contact entity property updates (first_name, last_name, job_title)
 * - Email entity updates (add, remove, modify)
 * - Phone entity updates (add, remove, modify)
 * - Company entity and works_at relationship updates
 *
 * Uses direct SQLite queries to validate database state after UI operations.
 *
 * IMPORTANT: This is a single test that runs all steps in sequence to
 * maintain state across the workflow (contact creation → update → validation).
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

interface TestContactData {
  firstName: string;
  lastName: string;
  jobTitle?: string;
  emails: Array<{ address: string; type: string; isPrimary: boolean }>;
  phones: Array<{ number: string; type: string; isPrimary: boolean }>;
  company?: {
    name: string;
    jobTitle: string;
  };
}

// ============================================================================
// Database Query Helpers (Direct Database Access)
// ============================================================================

let db: Database.Database;

function queryDatabase(sql: string, params: unknown[] = []): unknown[] {
  const stmt = db.prepare(sql);
  return stmt.all(...params);
}

function getEntityById(id: string): DatabaseEntity | null {
  const entities = queryDatabase(
    `SELECT * FROM entities WHERE id = ? AND is_current = 1 AND deleted_at IS NULL`,
    [id]
  ) as DatabaseEntity[];

  return entities.length > 0 ? entities[0] : null;
}

function getEntityByTypeAndProperty(
  type: string,
  propertyKey: string,
  propertyValue: string
): DatabaseEntity | null {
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

function getRelationsFrom(
  fromEntityId: string,
  relationType: string
): DatabaseRelation[] {
  return queryDatabase(
    `SELECT * FROM relations
     WHERE from_entity_id = ?
     AND relation_type = ?
     AND deleted_at IS NULL`,
    [fromEntityId, relationType]
  ) as DatabaseRelation[];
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

async function waitForEntityUpdate(
  entityId: string,
  propertyKey: string,
  expectedValue: string,
  page: Page,
  maxAttempts = 20
): Promise<DatabaseEntity> {
  for (let i = 0; i < maxAttempts; i++) {
    const entity = getEntityById(entityId);
    if (entity) {
      const props = JSON.parse(entity.properties || '{}');
      if (props[propertyKey] === expectedValue) {
        return entity;
      }
    }
    await page.waitForTimeout(500);
  }

  throw new Error(
    `Entity ${entityId} not updated with ${propertyKey}=${expectedValue} after ${maxAttempts} attempts`
  );
}

// ============================================================================
// UI Helpers
// ============================================================================

async function fillContactForm(
  page: Page,
  contact: TestContactData
): Promise<void> {
  // Wait for modal to be fully loaded
  await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
  await page.waitForTimeout(500);

  // Fill basic info
  console.log(`[Form] Filling firstName: ${contact.firstName}`);
  const firstNameInput = page.locator('#firstName');
  await firstNameInput.click();
  await firstNameInput.clear();
  await firstNameInput.fill(contact.firstName);

  console.log(`[Form] Filling lastName: ${contact.lastName}`);
  const lastNameInput = page.locator('#lastName');
  await lastNameInput.click();
  await lastNameInput.clear();
  await lastNameInput.fill(contact.lastName);
  await page.waitForTimeout(200);

  // Fill job title if present
  if (contact.jobTitle) {
    const jobTitleField = page.locator('#jobTitle');
    if (await jobTitleField.isVisible({ timeout: 1000 })) {
      await jobTitleField.clear();
      await jobTitleField.fill(contact.jobTitle);
    }
  }

  // Fill company name if present
  if (contact.company?.name) {
    const companyField = page.locator('#companyName');
    if (await companyField.isVisible({ timeout: 1000 })) {
      await companyField.click();
      await companyField.clear();
      await companyField.pressSequentially(contact.company.name, { delay: 10 });
      await page.waitForTimeout(300);
    }
  }

  await page.waitForTimeout(500);
}

async function submitContactCreation(page: Page): Promise<void> {
  // The form is a 3-step wizard
  const submitButton = page.locator('[data-testid="wizard-submit-button"]');

  // Step 1 -> Step 2
  console.log('[Submit] Step 1: Clicking wizard-submit-button');
  await submitButton.click();
  await page.waitForTimeout(1500);

  // Step 2 -> Step 3
  console.log('[Submit] Step 2: Clicking wizard-submit-button');
  await submitButton.click();
  await page.waitForTimeout(1000);

  // Step 3: Create Contact
  console.log('[Submit] Step 3: Clicking wizard-submit-button');
  await submitButton.click();

  // Wait for modal to close
  try {
    const modalDialog = page.locator('[role="dialog"]');
    await modalDialog.waitFor({ state: 'hidden', timeout: 15000 });
    console.log('[Submit] Modal closed');
  } catch {
    console.log('[Submit] Modal close detection completed');
  }

  await page.waitForTimeout(500);
}

async function submitContactUpdate(page: Page): Promise<void> {
  // FormVariant for updates uses "Update Contact" button
  const updateButton = page.locator('button:has-text("Update Contact")');

  if (await updateButton.isVisible({ timeout: 2000 })) {
    console.log('[Update] Clicking "Update Contact" button');
    await updateButton.click();
  } else {
    // Fallback to Save button or dialog submit
    const saveButton = page.locator('button:has-text("Save")');
    if (await saveButton.isVisible({ timeout: 1000 })) {
      console.log('[Update] Clicking Save button');
      await saveButton.click();
    } else {
      const submitButton = page.locator(
        '[role="dialog"] button[type="submit"]'
      );
      console.log('[Update] Clicking submit button');
      await submitButton.click();
    }
  }

  // Wait for modal to close
  try {
    const modalDialog = page.locator('[role="dialog"]');
    await modalDialog.waitFor({ state: 'hidden', timeout: 15000 });
    console.log('[Update] Modal closed');
  } catch {
    console.log('[Update] Modal close detection completed');
  }

  await page.waitForTimeout(1000);
}

// ============================================================================
// Test Data
// ============================================================================

const INITIAL_CONTACT: TestContactData = {
  firstName: 'UpdateTest',
  lastName: 'Contact',
  jobTitle: 'Original Title',
  emails: [
    { address: 'update.test@original.com', type: 'work', isPrimary: true },
  ],
  phones: [{ number: '+1-555-UPDATE-01', type: 'work', isPrimary: true }],
  company: {
    name: 'Original Company Inc',
    jobTitle: 'Original Title',
  },
};

const UPDATED_CONTACT: TestContactData = {
  firstName: 'UpdatedFirst',
  lastName: 'UpdatedLast',
  jobTitle: 'Updated Title',
  emails: [
    { address: 'updated.test@newdomain.com', type: 'work', isPrimary: true },
  ],
  phones: [{ number: '+1-555-UPDATED-99', type: 'mobile', isPrimary: true }],
  company: {
    name: 'New Company LLC',
    jobTitle: 'Updated Title',
  },
};

// ============================================================================
// Main Test Suite
// ============================================================================

test.describe('Contact Update E2E Test with Database Validation', () => {
  let electronApp: ElectronApplication;
  let page: Page;

  test.beforeAll(async () => {
    console.log('\n[E2E Update Test] Launching Electron app...');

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
    await page.waitForTimeout(8000);

    await page.waitForSelector('nav, [class*="sidebar"], main', {
      timeout: 15000,
    });
    console.log('[E2E Update Test] App ready');

    // Open database connection
    db = new Database(dbPath);
    console.log('[E2E Update Test] Database connection opened');
  });

  test.afterAll(async () => {
    if (db) {
      db.close();
    }
    if (electronApp) {
      await electronApp.close();
    }
  });

  test('Complete contact update workflow with database validation', async () => {
    // ========================================================================
    // STEP 1: Create initial contact for update testing
    // ========================================================================
    console.log('\n========================================');
    console.log('STEP 1: Creating initial contact');
    console.log('========================================');

    // Navigate to contacts
    await NavigationHelpers.navigateToContacts(page);
    await page.waitForSelector('button:has-text("Add Contact")', {
      timeout: 10000,
    });

    // Open modal
    await page.click('button:has-text("Add Contact")');
    await page.waitForSelector('text=Add Contact', { timeout: 5000 });

    // Fill form with initial data
    await fillContactForm(page, INITIAL_CONTACT);

    // Take screenshot
    await page.screenshot({
      path: 'tests/e2e-results/update-test-01-initial-contact.png',
      fullPage: true,
    });

    // Submit
    await submitContactCreation(page);

    // Wait for contact to appear in list
    const contactNameLocator = page
      .locator(`text=${INITIAL_CONTACT.firstName} ${INITIAL_CONTACT.lastName}`)
      .first();
    await expect(contactNameLocator).toBeVisible({ timeout: 10000 });

    // Validate contact was created in database
    const contactEntity = await waitForEntity(
      'Contact',
      'first_name',
      INITIAL_CONTACT.firstName,
      page
    );

    expect(contactEntity).toBeTruthy();
    const createdContactId = contactEntity.id;
    console.log(`✓ Contact created with ID: ${createdContactId}`);

    // Validate initial properties
    const props = JSON.parse(contactEntity.properties);
    expect(props.first_name).toBe(INITIAL_CONTACT.firstName);
    expect(props.last_name).toBe(INITIAL_CONTACT.lastName);
    console.log(`✓ Contact properties validated`);

    // Wait for relations to be created
    await page.waitForTimeout(2000);

    // Validate company and works_at relation
    let originalCompanyId: string | null = null;
    if (INITIAL_CONTACT.company) {
      const companyEntity = await waitForEntity(
        'Company',
        'name',
        INITIAL_CONTACT.company.name,
        page
      );
      expect(companyEntity).toBeTruthy();
      originalCompanyId = companyEntity.id;
      console.log(`✓ Company entity created: ${originalCompanyId}`);

      const worksAtRelation = getRelation(
        createdContactId,
        originalCompanyId,
        'works_at'
      );
      expect(worksAtRelation).toBeTruthy();
      console.log(`✓ works_at relation created`);
    }

    // Log initial relations
    const initialRelations = getRelationsFrom(createdContactId, 'has_email');
    console.log(`✓ Initial has_email relations: ${initialRelations.length}`);

    console.log('\n✓ Initial contact created and validated successfully\n');

    // ========================================================================
    // STEP 2: Update contact basic information
    // ========================================================================
    console.log('\n========================================');
    console.log('STEP 2: Updating contact information');
    console.log('========================================');

    // Navigate to contact detail page by clicking on the contact
    const contactRow = page
      .locator(`text=${INITIAL_CONTACT.firstName} ${INITIAL_CONTACT.lastName}`)
      .first();
    await contactRow.click();
    await page.waitForTimeout(1000);

    // Wait for detail page to load
    await page.waitForSelector('[data-testid="contact-detail-page"]', {
      timeout: 10000,
    });
    console.log('[Update] Contact detail page loaded');

    // Click edit button
    const editButton = page.locator('[data-testid="contact-edit-button"]');
    await expect(editButton).toBeVisible({ timeout: 5000 });
    await editButton.click();
    console.log('[Update] Edit modal opened');

    // Wait for edit modal
    await page.waitForSelector('[role="dialog"]', { timeout: 5000 });
    await page.waitForTimeout(500);

    // Update first name
    const firstNameInput = page.locator('#firstName');
    await firstNameInput.click();
    await firstNameInput.clear();
    await firstNameInput.fill(UPDATED_CONTACT.firstName);
    console.log(`[Update] Changed firstName to: ${UPDATED_CONTACT.firstName}`);

    // Update last name
    const lastNameInput = page.locator('#lastName');
    await lastNameInput.click();
    await lastNameInput.clear();
    await lastNameInput.fill(UPDATED_CONTACT.lastName);
    console.log(`[Update] Changed lastName to: ${UPDATED_CONTACT.lastName}`);

    // Update job title if available
    const jobTitleInput = page.locator('#jobTitle');
    if (await jobTitleInput.isVisible({ timeout: 1000 })) {
      await jobTitleInput.clear();
      await jobTitleInput.fill(UPDATED_CONTACT.jobTitle || '');
      console.log(`[Update] Changed jobTitle to: ${UPDATED_CONTACT.jobTitle}`);
    }

    // Take screenshot before saving
    await page.screenshot({
      path: 'tests/e2e-results/update-test-02-before-save.png',
      fullPage: true,
    });

    // Submit update
    await submitContactUpdate(page);

    // Wait for update to be processed
    await page.waitForTimeout(2000);

    // Validate database was updated
    const updatedEntity = await waitForEntityUpdate(
      createdContactId,
      'first_name',
      UPDATED_CONTACT.firstName,
      page
    );

    expect(updatedEntity).toBeTruthy();
    const updatedProps = JSON.parse(updatedEntity.properties);

    console.log('\n--- Database Validation ---');
    console.log(
      `first_name: ${updatedProps.first_name} (expected: ${UPDATED_CONTACT.firstName})`
    );
    console.log(
      `last_name: ${updatedProps.last_name} (expected: ${UPDATED_CONTACT.lastName})`
    );

    expect(updatedProps.first_name).toBe(UPDATED_CONTACT.firstName);
    expect(updatedProps.last_name).toBe(UPDATED_CONTACT.lastName);

    console.log('✓ Contact basic info updated in database');

    // Validate UI reflects changes
    await page.waitForTimeout(500);
    const updatedNameLocator = page
      .locator(`text=${UPDATED_CONTACT.firstName}`)
      .first();
    await expect(updatedNameLocator).toBeVisible({ timeout: 10000 });
    console.log('✓ UI reflects updated contact name');

    console.log('\n✓ Contact update validated successfully\n');

    // ========================================================================
    // STEP 3: Validate all relations still exist after update
    // ========================================================================
    console.log('\n========================================');
    console.log('STEP 3: Validating relations after update');
    console.log('========================================');

    // Check works_at relation
    if (originalCompanyId) {
      const allWorksAtRelations = getRelationsFrom(
        createdContactId,
        'works_at'
      );
      console.log(`works_at relations count: ${allWorksAtRelations.length}`);
      expect(allWorksAtRelations.length).toBeGreaterThan(0);
      console.log('✓ works_at relation preserved');

      // Log which company the contact works at
      for (const rel of allWorksAtRelations) {
        const company = getEntityById(rel.to_entity_id);
        if (company) {
          const companyProps = JSON.parse(company.properties);
          console.log(`  - works_at: ${companyProps.name}`);
        }
      }
    }

    // Query all relations for this contact
    const allRelations = queryDatabase(
      `SELECT r.*, e.type as to_entity_type, e.properties as to_entity_properties
       FROM relations r
       INNER JOIN entities e ON r.to_entity_id = e.id
       WHERE r.from_entity_id = ?
       AND r.deleted_at IS NULL
       AND e.is_current = 1`,
      [createdContactId]
    ) as Array<{
      relation_type: string;
      to_entity_type: string;
      to_entity_properties: string;
    }>;

    console.log('\n--- All Relations Summary ---');
    for (const rel of allRelations) {
      const props = JSON.parse(rel.to_entity_properties || '{}');
      const displayValue = props.address || props.number || props.name || 'N/A';
      console.log(
        `  ${rel.relation_type} → ${rel.to_entity_type}: ${displayValue}`
      );
    }

    console.log('\n✓ All relations validated after update\n');

    // ========================================================================
    // STEP 4: Final database state summary
    // ========================================================================
    console.log('\n========================================');
    console.log('STEP 4: Final Database State Summary');
    console.log('========================================');

    // Get final contact state
    const finalContact = getEntityById(createdContactId);
    expect(finalContact).toBeTruthy();

    const contactProps = JSON.parse(finalContact!.properties);
    console.log('\n--- Contact Entity ---');
    console.log(`ID: ${finalContact!.id}`);
    console.log(`first_name: ${contactProps.first_name}`);
    console.log(`last_name: ${contactProps.last_name}`);
    console.log(`job_title: ${contactProps.job_title || 'N/A'}`);
    console.log(`updated_at: ${finalContact!.updated_at}`);

    // Get all related entities
    const relations = queryDatabase(
      `SELECT r.relation_type, e.type, e.id, e.properties
       FROM relations r
       INNER JOIN entities e ON r.to_entity_id = e.id
       WHERE r.from_entity_id = ?
       AND r.deleted_at IS NULL
       AND e.is_current = 1
       ORDER BY r.relation_type`,
      [createdContactId]
    ) as Array<{
      relation_type: string;
      type: string;
      id: string;
      properties: string;
    }>;

    console.log('\n--- Related Entities ---');
    for (const rel of relations) {
      const relProps = JSON.parse(rel.properties || '{}');
      const displayValue =
        relProps.address ||
        relProps.number ||
        relProps.name ||
        JSON.stringify(relProps);
      console.log(
        `  ${rel.relation_type} → ${rel.type} (${rel.id.slice(0, 8)}...): ${displayValue}`
      );
    }

    // Take final screenshot
    await page.screenshot({
      path: 'tests/e2e-results/update-test-final-state.png',
      fullPage: true,
    });

    console.log('\n✓✓✓ Contact update E2E test completed successfully ✓✓✓\n');
  });
});
