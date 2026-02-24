/**
 * E2E Tests for Contact Creation - Database Validation
 * Validates that contact creation properly creates entities and relations in the Knowledge Graph
 *
 * Tests verify:
 * - Contact entity creation with correct properties
 * - Email entity creation and has_email relation
 * - Phone entity creation and has_phone relation
 * - Company entity creation and works_at relation
 * - Data transformation (camelCase → snake_case)
 * - Multiple emails/phones handling
 */

import {
  test,
  expect,
  _electron as electron,
  ElectronApplication,
  Page,
} from '@playwright/test';
import path from 'path';
import Database from 'better-sqlite3';
import { cwd } from 'process';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

test.describe('Contact Creation - Database Validation E2E', () => {
  let electronApp: ElectronApplication;
  let page: Page;
  let db: Database.Database;

  test.beforeAll(async () => {
    const mainPath = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');
    const userDataPath = path.join(PROJECT_ROOT, 'electron-data-test');
    const dbPath = path.join(userDataPath, 'personalflow.db');

    // Open database connection for validation
    db = new Database(dbPath);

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

    page = await electronApp.firstWindow({ timeout: 15000 });
    await page.waitForLoadState('domcontentloaded', { timeout: 15000 });
    await page.waitForTimeout(8000); // Wait for services to initialize

    // Navigate to contacts page
    await page.waitForSelector('nav, [class*="sidebar"], main', {
      timeout: 15000,
    });
    await page.click('a[href="#/contacts"]:has-text("Contacts")', {
      timeout: 10000,
    });
    await page.waitForSelector('button:has-text("Add Contact")', {
      timeout: 10000,
    });
  });

  test.afterAll(async () => {
    if (db) {
      db.close();
    }
    if (electronApp) {
      await electronApp.close();
    }
  });

  // Helper: Query database directly
  function queryDatabase(sql: string, params: any[] = []): any[] {
    return db.prepare(sql).all(...params);
  }

  // Helper: Get entity by type and property
  function getEntityByProperty(
    type: string,
    propertyPath: string,
    value: any
  ): any {
    const entities = queryDatabase(
      `SELECT * FROM entities WHERE type = ? AND json_extract(properties, ?) = ?`,
      [type, propertyPath, value]
    );
    return entities[0];
  }

  // Helper: Get all relations for an entity
  function getEntityRelations(entityId: string, relationType?: string): any[] {
    if (relationType) {
      return queryDatabase(
        `SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ?`,
        [entityId, relationType]
      );
    }
    return queryDatabase(`SELECT * FROM relations WHERE from_entity_id = ?`, [
      entityId,
    ]);
  }

  // Helper: Wait for entity to be created
  async function waitForEntity(
    type: string,
    propertyPath: string,
    value: any,
    timeoutMs = 10000
  ): Promise<any> {
    const startTime = Date.now();
    while (Date.now() - startTime < timeoutMs) {
      const entity = getEntityByProperty(type, propertyPath, value);
      if (entity) {
        return entity;
      }
      await page.waitForTimeout(500);
    }
    throw new Error(
      `Entity not found: type=${type}, ${propertyPath}=${value} after ${timeoutMs}ms`
    );
  }

  // Helper: Complete the 3-step contact creation wizard
  async function completeContactWizard(skipDuplicateCheck = true) {
    // Step 1: Fill information and proceed
    console.log('[DEBUG] Clicking Next button to proceed to Step 2');
    const nextButton = page.locator(
      'button:has-text("Next: Check for Duplicates")'
    );
    await nextButton.click();
    await page.waitForTimeout(1000); // Wait for step transition

    // Take screenshot after step 1 transition
    await page.screenshot({
      path: 'tests/e2e-results/wizard-step2.png',
      fullPage: true,
    });

    // Step 2: Handle duplicate check
    if (skipDuplicateCheck) {
      console.log('[DEBUG] Skipping duplicate check step');
      // Look for skip/continue button on deduplication step
      const skipButton = page
        .locator(
          'button:has-text("Skip"), button:has-text("Continue"), button:has-text("Next")'
        )
        .first();
      await skipButton.click({ timeout: 5000 }).catch(() => {
        console.log('[DEBUG] No skip button found, step might auto-proceed');
      });
      await page.waitForTimeout(1000);
    }

    // Take screenshot at step 3 before clicking Create
    await page.screenshot({
      path: 'tests/e2e-results/wizard-step3-before-create.png',
      fullPage: true,
    });

    // DEBUG: Verify email still exists before final submission
    const emailInputs = await page.locator('input[type="email"]').count();
    console.log('[DEBUG] Email inputs found at Step 3:', emailInputs);

    if (emailInputs > 0) {
      const emailValue = await page
        .locator('input[type="email"]')
        .first()
        .inputValue();
      console.log('[DEBUG] Email value at Step 3:', emailValue);
    }

    // Step 3: Final step - Create Contact
    console.log('[DEBUG] Clicking Create Contact button');
    const createButton = page.locator('button:has-text("Create Contact")');
    await createButton.click({ timeout: 10000 });

    // Wait for submission to complete
    await page
      .waitForSelector('button:has-text("Saving...")', {
        state: 'hidden',
        timeout: 15000,
      })
      .catch(() => {
        console.log(
          '[DEBUG] Saving button state change not detected (may have been too fast)'
        );
      });
  }

  test.describe('Basic Contact with Email', () => {
    test('should create Contact entity, Email entity, and has_email relation', async () => {
      const timestamp = Date.now();
      const firstName = `DbTest${timestamp}`;
      const lastName = 'EmailUser';
      const email = `dbtest${timestamp}@example.com`;

      // Create contact via UI
      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add New Contact', { timeout: 10000 });

      // Fill Step 1: Information
      await page.fill('#firstName', firstName);
      await page.fill('#lastName', lastName);

      // Fill email - use type selector which is more reliable
      const emailInput = page.locator('input[type="email"]').first();
      await emailInput.fill(email);

      // Wait longer for React state updates to propagate
      await page.waitForTimeout(1500);

      // DEBUG: Verify email was filled
      const emailValue = await emailInput.inputValue();
      console.log('[DEBUG] Email value after fill:', emailValue);
      console.log('[DEBUG] Expected email:', email);

      // Verify email input has the value
      expect(emailValue).toBe(email);

      // Take screenshot before proceeding
      await page.screenshot({
        path: 'tests/e2e-results/email-filled-step1.png',
        fullPage: true,
      });

      // Complete the 3-step wizard
      await completeContactWizard();

      // Wait for contact to appear in UI (navigate back to contacts list)
      await page.waitForTimeout(2000); // Give time for contact to be created
      await expect(page.locator(`text=${firstName}`)).toBeVisible({
        timeout: 10000,
      });

      // Verify Contact entity in database
      const contactEntity = await waitForEntity(
        'Contact',
        '$.first_name',
        firstName
      );
      expect(contactEntity).toBeDefined();
      expect(contactEntity.type).toBe('Contact');

      const contactProps = JSON.parse(contactEntity.properties);
      expect(contactProps.first_name).toBe(firstName);
      expect(contactProps.last_name).toBe(lastName);

      // Verify Email entity in database
      const emailEntity = getEntityByProperty('Email', '$.address', email);
      expect(emailEntity).toBeDefined();
      expect(emailEntity.type).toBe('Email');

      const emailProps = JSON.parse(emailEntity.properties);
      expect(emailProps.address).toBe(email);
      expect(emailProps.type).toBe('work');
      expect(emailProps.is_verified).toBe(false);

      // Verify has_email relation
      const emailRelations = getEntityRelations(contactEntity.id, 'has_email');
      expect(emailRelations.length).toBeGreaterThan(0);

      const emailRelation = emailRelations.find(
        (r: any) => r.to_entity_id === emailEntity.id
      );
      expect(emailRelation).toBeDefined();
      expect(emailRelation.relation_type).toBe('has_email');

      const relationProps = JSON.parse(emailRelation.properties);
      expect(relationProps.is_primary).toBe(false);
    });
  });

  test.describe('Contact with Multiple Emails', () => {
    test('should create multiple Email entities and relations', async () => {
      const timestamp = Date.now();
      const firstName = `Multi${timestamp}`;
      const lastName = 'Email';
      const email1 = `primary${timestamp}@example.com`;
      const email2 = `secondary${timestamp}@example.com`;

      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add New Contact', { timeout: 10000 });

      // Fill Step 1: Information
      await page.fill('#firstName', firstName);
      await page.fill('#lastName', lastName);

      // Fill first email
      const firstEmail = page
        .locator('input[placeholder="Enter email address"]')
        .first();
      await firstEmail.fill(email1);

      // Add second email
      await page.click('button:has-text("Add Email")');
      await page.waitForTimeout(500);

      const secondEmail = page
        .locator('input[placeholder="Enter email address"]')
        .nth(1);
      await secondEmail.fill(email2);

      // Complete the 3-step wizard
      await completeContactWizard();

      await page.waitForTimeout(2000);
      await expect(page.locator(`text=${firstName}`)).toBeVisible({
        timeout: 10000,
      });

      // Verify Contact entity
      const contactEntity = await waitForEntity(
        'Contact',
        '$.first_name',
        firstName
      );
      expect(contactEntity).toBeDefined();

      // Verify both Email entities
      const emailEntity1 = getEntityByProperty('Email', '$.address', email1);
      expect(emailEntity1).toBeDefined();

      const emailEntity2 = getEntityByProperty('Email', '$.address', email2);
      expect(emailEntity2).toBeDefined();

      // Verify both has_email relations
      const emailRelations = getEntityRelations(contactEntity.id, 'has_email');
      expect(emailRelations.length).toBe(2);

      const relation1 = emailRelations.find(
        (r: any) => r.to_entity_id === emailEntity1.id
      );
      expect(relation1).toBeDefined();

      const relation2 = emailRelations.find(
        (r: any) => r.to_entity_id === emailEntity2.id
      );
      expect(relation2).toBeDefined();
    });
  });

  test.describe('Contact with Phone', () => {
    test('should create Contact, Email, Phone entities and relations', async () => {
      const timestamp = Date.now();
      const firstName = `Phone${timestamp}`;
      const lastName = 'Test';
      const email = `phone${timestamp}@example.com`;
      const phone = '+1-555-0199';

      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add New Contact', { timeout: 10000 });

      // Fill Step 1: Information
      await page.fill('#firstName', firstName);
      await page.fill('#lastName', lastName);

      const emailInput = page
        .locator('input[placeholder="Enter email address"]')
        .first();
      await emailInput.fill(email);

      // Add phone
      await page.click('button:has-text("Add Phone")');
      await page.waitForTimeout(500);

      const phoneInput = page
        .locator('input[placeholder="Enter phone number"]')
        .first();
      await phoneInput.fill(phone);

      // Complete the 3-step wizard
      await completeContactWizard();

      await page.waitForTimeout(2000);
      await expect(page.locator(`text=${firstName}`)).toBeVisible({
        timeout: 10000,
      });

      // Verify Contact entity
      const contactEntity = await waitForEntity(
        'Contact',
        '$.first_name',
        firstName
      );
      expect(contactEntity).toBeDefined();

      // Verify Email entity and relation
      const emailEntity = getEntityByProperty('Email', '$.address', email);
      expect(emailEntity).toBeDefined();

      const emailRelations = getEntityRelations(contactEntity.id, 'has_email');
      expect(emailRelations.length).toBeGreaterThan(0);

      // Verify Phone entity
      const phoneEntity = getEntityByProperty('Phone', '$.number', phone);
      expect(phoneEntity).toBeDefined();
      expect(phoneEntity.type).toBe('Phone');

      const phoneProps = JSON.parse(phoneEntity.properties);
      expect(phoneProps.number).toBe(phone);
      expect(phoneProps.type).toBe('work');

      // Verify has_phone relation
      const phoneRelations = getEntityRelations(contactEntity.id, 'has_phone');
      expect(phoneRelations.length).toBeGreaterThan(0);

      const phoneRelation = phoneRelations.find(
        (r: any) => r.to_entity_id === phoneEntity.id
      );
      expect(phoneRelation).toBeDefined();
      expect(phoneRelation.relation_type).toBe('has_phone');
    });
  });

  test.describe('Contact with Company', () => {
    test('should create Contact, Company entities and works_at relation', async () => {
      const timestamp = Date.now();
      const firstName = `Company${timestamp}`;
      const lastName = 'Worker';
      const email = `worker${timestamp}@example.com`;
      const companyName = `TestCorp${timestamp}`;
      const jobTitle = 'Software Engineer';

      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add New Contact', { timeout: 10000 });

      // Fill Step 1: Information
      await page.fill('#firstName', firstName);
      await page.fill('#lastName', lastName);
      await page.fill('#jobTitle', jobTitle);

      const emailInput = page
        .locator('input[placeholder="Enter email address"]')
        .first();
      await emailInput.fill(email);

      // Complete the wizard (company will be added in step 3)
      await completeContactWizard();

      await page.waitForTimeout(2000);
      await expect(page.locator(`text=${firstName}`)).toBeVisible({
        timeout: 10000,
      });

      // Verify Contact entity
      const contactEntity = await waitForEntity(
        'Contact',
        '$.first_name',
        firstName
      );
      expect(contactEntity).toBeDefined();

      const contactProps = JSON.parse(contactEntity.properties);
      expect(contactProps.job_title).toBe(jobTitle);

      // Verify Company entity
      await page.waitForTimeout(2000); // Give company creation time to complete
      const companyEntity = getEntityByProperty(
        'Company',
        '$.name',
        companyName
      );
      expect(companyEntity).toBeDefined();
      expect(companyEntity.type).toBe('Company');

      const companyProps = JSON.parse(companyEntity.properties);
      expect(companyProps.name).toBe(companyName);

      // Verify works_at relation
      const companyRelations = getEntityRelations(contactEntity.id, 'works_at');
      expect(companyRelations.length).toBeGreaterThan(0);

      const worksAtRelation = companyRelations.find(
        (r: any) => r.to_entity_id === companyEntity.id
      );
      expect(worksAtRelation).toBeDefined();
      expect(worksAtRelation.relation_type).toBe('works_at');

      const worksAtProps = JSON.parse(worksAtRelation.properties);
      expect(worksAtProps.title).toBe(jobTitle);
    });
  });

  test.describe('Data Transformation Validation', () => {
    test('should properly transform camelCase to snake_case in database', async () => {
      const timestamp = Date.now();
      const firstName = `Transform${timestamp}`;
      const lastName = 'Test';
      const email = `transform${timestamp}@example.com`;
      const jobTitle = 'Data Engineer';

      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add New Contact', { timeout: 10000 });

      // Fill Step 1: Information (form uses camelCase IDs)
      await page.fill('#firstName', firstName);
      await page.fill('#lastName', lastName);
      await page.fill('#jobTitle', jobTitle);

      const emailInput = page
        .locator('input[placeholder="Enter email address"]')
        .first();
      await emailInput.fill(email);

      // Complete the 3-step wizard
      await completeContactWizard();

      await page.waitForTimeout(2000);
      await expect(page.locator(`text=${firstName}`)).toBeVisible({
        timeout: 10000,
      });

      // Verify database uses snake_case
      const contactEntity = await waitForEntity(
        'Contact',
        '$.first_name',
        firstName
      );
      const contactProps = JSON.parse(contactEntity.properties);

      // Verify snake_case properties exist
      expect(contactProps.first_name).toBe(firstName);
      expect(contactProps.last_name).toBe(lastName);
      expect(contactProps.job_title).toBe(jobTitle);

      // Verify Email uses snake_case
      const emailEntity = getEntityByProperty('Email', '$.address', email);
      const emailProps = JSON.parse(emailEntity.properties);
      expect(emailProps.is_verified).toBe(false);

      // Verify relation uses snake_case
      const emailRelations = getEntityRelations(contactEntity.id, 'has_email');
      const emailRelation = emailRelations[0];
      const relationProps = JSON.parse(emailRelation.properties);
      expect(relationProps.is_primary).toBeDefined();
    });
  });

  test.describe('Complex Contact Creation', () => {
    test('should create contact with multiple emails, phones, and company', async () => {
      const timestamp = Date.now();
      const firstName = `Complex${timestamp}`;
      const lastName = 'Contact';
      const email1 = `primary${timestamp}@example.com`;
      const email2 = `secondary${timestamp}@example.com`;
      const phone1 = '+1-555-1111';
      const phone2 = '+1-555-2222';
      const companyName = `ComplexCorp${timestamp}`;
      const jobTitle = 'Senior Developer';

      await page.click('button:has-text("Add Contact")');
      await page.waitForSelector('text=Add New Contact', { timeout: 10000 });

      // Fill Step 1: Information
      await page.fill('#firstName', firstName);
      await page.fill('#lastName', lastName);
      await page.fill('#jobTitle', jobTitle);

      // Add emails
      const firstEmail = page
        .locator('input[placeholder="Enter email address"]')
        .first();
      await firstEmail.fill(email1);

      await page.click('button:has-text("Add Email")');
      await page.waitForTimeout(500);

      const secondEmail = page
        .locator('input[placeholder="Enter email address"]')
        .nth(1);
      await secondEmail.fill(email2);

      // Add phones
      await page.click('button:has-text("Add Phone")');
      await page.waitForTimeout(500);

      const firstPhone = page
        .locator('input[placeholder="Enter phone number"]')
        .first();
      await firstPhone.fill(phone1);

      await page.click('button:has-text("Add Phone")');
      await page.waitForTimeout(500);

      const secondPhone = page
        .locator('input[placeholder="Enter phone number"]')
        .nth(1);
      await secondPhone.fill(phone2);

      // Complete the 3-step wizard
      await completeContactWizard();

      await page.waitForTimeout(2000);
      await expect(page.locator(`text=${firstName}`)).toBeVisible({
        timeout: 10000,
      });

      // Verify Contact entity
      const contactEntity = await waitForEntity(
        'Contact',
        '$.first_name',
        firstName
      );
      expect(contactEntity).toBeDefined();

      // Verify 2 Email entities and relations
      const emailEntity1 = getEntityByProperty('Email', '$.address', email1);
      expect(emailEntity1).toBeDefined();

      const emailEntity2 = getEntityByProperty('Email', '$.address', email2);
      expect(emailEntity2).toBeDefined();

      const emailRelations = getEntityRelations(contactEntity.id, 'has_email');
      expect(emailRelations.length).toBe(2);

      // Verify 2 Phone entities and relations
      const phoneEntity1 = getEntityByProperty('Phone', '$.number', phone1);
      expect(phoneEntity1).toBeDefined();

      const phoneEntity2 = getEntityByProperty('Phone', '$.number', phone2);
      expect(phoneEntity2).toBeDefined();

      const phoneRelations = getEntityRelations(contactEntity.id, 'has_phone');
      expect(phoneRelations.length).toBe(2);

      // Verify Company entity and relation
      await page.waitForTimeout(2000);
      const companyEntity = getEntityByProperty(
        'Company',
        '$.name',
        companyName
      );
      expect(companyEntity).toBeDefined();

      const companyRelations = getEntityRelations(contactEntity.id, 'works_at');
      expect(companyRelations.length).toBeGreaterThan(0);

      // Verify total relation count
      const allRelations = getEntityRelations(contactEntity.id);
      expect(allRelations.length).toBeGreaterThanOrEqual(5); // 2 emails + 2 phones + 1 company
    });
  });
});
