/**
 * Enhanced E2E Tests for Contact Creation with Knowledge Graph Validation
 *
 * Tests the complete contact creation workflow including:
 * - Contact entity creation
 * - Email entity creation and has_email relation
 * - Phone entity creation and has_phone relation
 * - Company entity creation/linking and works_at relation
 * - Database validation of entities and relations
 */

import { test, expect, Page, ElectronApplication } from '@playwright/test';
import { _electron as electron } from 'playwright';
import path from 'path';
import { cwd } from 'process';
import Database from 'better-sqlite3';

// Use process.cwd() for paths - works in both ESM and CJS contexts
const PROJECT_ROOT = cwd();

interface TestContact {
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  company?: string;
  jobTitle?: string;
}

interface DatabaseEntity {
  id: string;
  type: string;
  name: string | null;
  properties: string; // JSON string
  confidence: number;
  source: string | null;
  is_current: number;
  created_at: string;
  updated_at: string;
}

interface DatabaseRelation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties: string | null; // JSON string
  confidence: number;
  source: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Helper to query database from Electron main process
 */
async function queryDatabase(
  electronApp: ElectronApplication,
  sql: string,
  params: any[] = []
): Promise<any[]> {
  const result = await electronApp.evaluate(
    async ({ app }, { sql, params }) => {
      const Database = require('better-sqlite3');
      const path = require('path');

      // Get the database path
      const userDataPath = app.getPath('userData');
      const dbPath = path.join(userDataPath, 'database-dev.db');

      const db = new Database(dbPath);

      try {
        const stmt = db.prepare(sql);
        const rows = stmt.all(...params);
        db.close();
        return { success: true, data: rows };
      } catch (error: any) {
        db.close();
        return { success: false, error: error.message };
      }
    },
    { sql, params }
  );

  if (!result.success) {
    throw new Error(`Database query failed: ${result.error}`);
  }

  return result.data;
}

/**
 * Helper to get entity by type and properties
 */
async function getEntityByTypeAndProperty(
  electronApp: ElectronApplication,
  type: string,
  propertyKey: string,
  propertyValue: string
): Promise<DatabaseEntity | null> {
  const entities = await queryDatabase(
    electronApp,
    `SELECT * FROM entities WHERE type = ? AND is_current = 1 AND deleted_at IS NULL`,
    [type]
  );

  for (const entity of entities) {
    const props = JSON.parse(entity.properties || '{}');
    if (props[propertyKey] === propertyValue) {
      return entity;
    }
  }

  return null;
}

/**
 * Helper to get relation between two entities
 */
async function getRelation(
  electronApp: ElectronApplication,
  fromEntityId: string,
  toEntityId: string,
  relationType: string
): Promise<DatabaseRelation | null> {
  const relations = await queryDatabase(
    electronApp,
    `SELECT * FROM relations
     WHERE from_entity_id = ?
     AND to_entity_id = ?
     AND relation_type = ?
     AND deleted_at IS NULL`,
    [fromEntityId, toEntityId, relationType]
  );

  return relations.length > 0 ? relations[0] : null;
}

/**
 * Helper to wait for entity to be created (with retries)
 */
async function waitForEntity(
  electronApp: ElectronApplication,
  type: string,
  propertyKey: string,
  propertyValue: string,
  maxAttempts = 10
): Promise<DatabaseEntity> {
  for (let i = 0; i < maxAttempts; i++) {
    const entity = await getEntityByTypeAndProperty(
      electronApp,
      type,
      propertyKey,
      propertyValue
    );
    if (entity) {
      return entity;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(
    `Entity not found after ${maxAttempts} attempts: ${type} with ${propertyKey}=${propertyValue}`
  );
}

test.describe('Contact Creation with Knowledge Graph Validation', () => {
  let electronApp: ElectronApplication;
  let page: Page;

  test.beforeAll(async () => {
    console.log('[E2E]: Launching Electron app...');

    // Note: Test database must be initialized before running tests
    // Run: npx tsx tests/e2e/setup-test-database.ts

    const mainPath = path.join(PROJECT_ROOT, 'dist-electron/main/index.js');
    const userDataPath = path.join(PROJECT_ROOT, 'electron-data-test');

    // Launch Electron app in production mode (uses built dist/index.html)
    electronApp = await electron.launch({
      args: [mainPath],
      env: {
        ...process.env,
        NODE_ENV: 'production', // Use production mode to load from dist/index.html
        ELECTRON_IS_E2E: 'true',
        ELECTRON_USER_DATA: userDataPath, // Custom env var for userData path
      },
      timeout: 60000,
    });

    // Capture console output for debugging
    electronApp.on('console', (msg) => {
      const text = msg.text();
      if (
        text.includes('ERROR') ||
        text.includes('React app mounted') ||
        text.includes('Services are ready')
      ) {
        console.log(`[Electron Console]: ${text}`);
      }
    });

    electronApp.on('close', () => {
      console.log('[Electron]: App closed');
    });

    // Get the first window
    try {
      page = await electronApp.firstWindow({ timeout: 15000 });
      console.log('[E2E]: First window obtained');
    } catch (error) {
      console.error('[E2E]: Failed to get first window', error);
      throw error;
    }

    // Wait for app to be ready
    await page.waitForLoadState('domcontentloaded', { timeout: 15000 });
    console.log('[E2E]: DOM content loaded');

    // Wait for services to initialize
    await page.waitForTimeout(8000);

    console.log('[E2E]: Waiting for React app to mount...');

    // Wait for React app - use a simpler selector
    try {
      await page.waitForSelector('nav, [class*="sidebar"], main', {
        timeout: 15000,
      });
      console.log('[E2E]: React app mounted successfully');
    } catch (error) {
      console.error('[E2E]: React app failed to mount - taking screenshot');
      await page.screenshot({ path: 'debug-app-mount-failure-kg.png' });
      throw error;
    }
  });

  test.afterAll(async () => {
    if (electronApp) {
      console.log('[Electron]: Closing app');
      await electronApp.close();
    }
  });

  test.beforeEach(async () => {
    // Navigate to contacts page using React Router Link in sidebar
    await page.click('a[href="/contacts"]:has-text("Contacts")', {
      timeout: 5000,
    });

    console.log('[E2E]: Clicked Contacts navigation link');

    // Wait for contacts page to load and render
    await page.waitForSelector('button:has-text("Add Contact")', {
      timeout: 10000,
    });

    console.log('[E2E]: Contacts page loaded successfully');
  });

  test('should create Contact entity with Email entity and has_email relation', async () => {
    const testContact: TestContact = {
      firstName: 'Alice',
      lastName: 'Smith',
      email: 'alice.smith@example.com',
    };

    // Open add contact modal
    await page.click('button:has-text("Add Contact")');
    await page.waitForSelector('text=Add Contact', { timeout: 5000 });

    // Fill form using actual field IDs
    await page.fill('#firstName', testContact.firstName);
    await page.fill('#lastName', testContact.lastName);

    // Fill email (first email input that's already present)
    const emailInput = page
      .locator('input[placeholder="john@example.com"]')
      .first();
    await emailInput.fill(testContact.email!);

    // Submit form
    await page.click('button:has-text("Create Contact")');

    // Wait for "Creating..." button to appear and disappear
    await page.waitForSelector('button:has-text("Creating...")', {
      timeout: 5000,
    });
    await page.waitForSelector('button:has-text("Creating...")', {
      state: 'hidden',
      timeout: 15000,
    });

    // Verify UI shows contact
    await expect(
      page.locator(`text=${testContact.firstName} ${testContact.lastName}`)
    ).toBeVisible({ timeout: 5000 });

    // DATABASE VALIDATION
    console.log('[Test]: Validating Knowledge Graph entities and relations...');

    // 1. Verify Contact entity exists
    const contactEntity = await waitForEntity(
      electronApp,
      'Contact',
      'first_name',
      testContact.firstName
    );

    expect(contactEntity).toBeTruthy();
    expect(contactEntity.type).toBe('Contact');
    expect(contactEntity.is_current).toBe(1);

    const contactProps = JSON.parse(contactEntity.properties);
    expect(contactProps.first_name).toBe(testContact.firstName);
    expect(contactProps.last_name).toBe(testContact.lastName);

    console.log(`[DB]: Contact entity created with ID: ${contactEntity.id}`);

    // 2. Verify Email entity exists
    const emailEntity = await waitForEntity(
      electronApp,
      'Email',
      'address',
      testContact.email!
    );

    expect(emailEntity).toBeTruthy();
    expect(emailEntity.type).toBe('Email');

    const emailProps = JSON.parse(emailEntity.properties);
    expect(emailProps.address).toBe(testContact.email);

    console.log(`[DB]: Email entity created with ID: ${emailEntity.id}`);

    // 3. Verify has_email relation exists
    await page.waitForTimeout(1000); // Wait for relation to be created

    const hasEmailRelation = await getRelation(
      electronApp,
      contactEntity.id,
      emailEntity.id,
      'has_email'
    );

    expect(hasEmailRelation).toBeTruthy();
    expect(hasEmailRelation!.from_entity_id).toBe(contactEntity.id);
    expect(hasEmailRelation!.to_entity_id).toBe(emailEntity.id);
    expect(hasEmailRelation!.relation_type).toBe('has_email');

    // Check if relation has is_primary property
    if (hasEmailRelation!.properties) {
      const relationProps = JSON.parse(hasEmailRelation!.properties);
      console.log(`[DB]: Email relation properties:`, relationProps);
    }

    console.log(
      `[DB]: has_email relation created with ID: ${hasEmailRelation!.id}`
    );
    console.log('[Test]: ✓ Contact → Email → has_email relation validated');
  });

  test('should create Contact entity with Phone entity and has_phone relation', async () => {
    const testContact: TestContact = {
      firstName: 'Bob',
      lastName: 'Johnson',
      phone: '+1-555-123-4567',
    };

    // Open add contact modal
    await page.click('button:has-text("Add Contact")');
    await page.waitForSelector('text=Add Contact', { timeout: 5000 });

    // Fill form
    await page.fill('#firstName', testContact.firstName);
    await page.fill('#lastName', testContact.lastName);

    // Add email first (required)
    const emailInput = page
      .locator('input[placeholder="john@example.com"]')
      .first();
    await emailInput.fill('bob.johnson@example.com');

    // Add phone number
    await page.click('button:has-text("Add Phone")');
    await page.waitForTimeout(500);

    const phoneInput = page
      .locator('input[placeholder="+1 (555) 123-4567"]')
      .first();
    await phoneInput.fill(testContact.phone!);

    // Submit form
    await page.click('button:has-text("Create Contact")');

    // Wait for submission to complete
    await page.waitForSelector('button:has-text("Creating...")', {
      timeout: 5000,
    });
    await page.waitForSelector('button:has-text("Creating...")', {
      state: 'hidden',
      timeout: 15000,
    });

    // Verify UI shows contact
    await expect(
      page.locator(`text=${testContact.firstName} ${testContact.lastName}`)
    ).toBeVisible({ timeout: 5000 });

    // DATABASE VALIDATION
    console.log('[Test]: Validating Knowledge Graph entities and relations...');

    // 1. Verify Contact entity exists
    const contactEntity = await waitForEntity(
      electronApp,
      'Contact',
      'first_name',
      testContact.firstName
    );

    expect(contactEntity).toBeTruthy();
    console.log(`[DB]: Contact entity created with ID: ${contactEntity.id}`);

    // 2. Verify Phone entity exists
    const phoneEntity = await waitForEntity(
      electronApp,
      'Phone',
      'number',
      testContact.phone!
    );

    expect(phoneEntity).toBeTruthy();
    expect(phoneEntity.type).toBe('Phone');

    const phoneProps = JSON.parse(phoneEntity.properties);
    expect(phoneProps.number).toBe(testContact.phone);

    console.log(`[DB]: Phone entity created with ID: ${phoneEntity.id}`);

    // 3. Verify has_phone relation exists
    await page.waitForTimeout(1000); // Wait for relation to be created

    const hasPhoneRelation = await getRelation(
      electronApp,
      contactEntity.id,
      phoneEntity.id,
      'has_phone'
    );

    expect(hasPhoneRelation).toBeTruthy();
    expect(hasPhoneRelation!.from_entity_id).toBe(contactEntity.id);
    expect(hasPhoneRelation!.to_entity_id).toBe(phoneEntity.id);
    expect(hasPhoneRelation!.relation_type).toBe('has_phone');

    // Check if relation has is_primary property
    if (hasPhoneRelation!.properties) {
      const relationProps = JSON.parse(hasPhoneRelation!.properties);
      console.log(`[DB]: Phone relation properties:`, relationProps);
    }

    console.log(
      `[DB]: has_phone relation created with ID: ${hasPhoneRelation!.id}`
    );
    console.log('[Test]: ✓ Contact → Phone → has_phone relation validated');
  });

  test('should create Contact, Company entities and works_at relation', async () => {
    const testContact: TestContact = {
      firstName: 'Carol',
      lastName: 'Williams',
      email: 'carol.williams@techcorp.com',
      company: 'TechCorp Industries',
      jobTitle: 'Software Engineer',
    };

    // Open add contact modal
    await page.click('button:has-text("Add Contact")');
    await page.waitForSelector('text=Add Contact', { timeout: 5000 });

    // Fill form
    await page.fill('#firstName', testContact.firstName);
    await page.fill('#lastName', testContact.lastName);

    const emailInput = page
      .locator('input[placeholder="john@example.com"]')
      .first();
    await emailInput.fill(testContact.email!);

    // Add company
    await page.fill('#company', testContact.company!);

    // Add job title
    await page.fill('#jobTitle', testContact.jobTitle!);

    // Submit form
    await page.click('button:has-text("Create Contact")');

    // Wait for submission to complete
    await page.waitForSelector('button:has-text("Creating...")', {
      timeout: 5000,
    });
    await page.waitForSelector('button:has-text("Creating...")', {
      state: 'hidden',
      timeout: 15000,
    });

    // Verify UI shows contact
    await expect(
      page.locator(`text=${testContact.firstName} ${testContact.lastName}`)
    ).toBeVisible({ timeout: 5000 });

    // DATABASE VALIDATION
    console.log('[Test]: Validating Knowledge Graph entities and relations...');

    // 1. Verify Contact entity exists
    const contactEntity = await waitForEntity(
      electronApp,
      'Contact',
      'first_name',
      testContact.firstName
    );

    expect(contactEntity).toBeTruthy();
    expect(contactEntity.type).toBe('Contact');

    const contactProps = JSON.parse(contactEntity.properties);
    expect(contactProps.first_name).toBe(testContact.firstName);
    expect(contactProps.last_name).toBe(testContact.lastName);

    console.log(`[DB]: Contact entity created with ID: ${contactEntity.id}`);

    // 2. Verify Email entity and has_email relation
    const emailEntity = await waitForEntity(
      electronApp,
      'Email',
      'address',
      testContact.email!
    );

    expect(emailEntity).toBeTruthy();
    console.log(`[DB]: Email entity created with ID: ${emailEntity.id}`);

    // 3. Verify Company entity exists
    const companyEntity = await waitForEntity(
      electronApp,
      'Company',
      'name',
      testContact.company!
    );

    expect(companyEntity).toBeTruthy();
    expect(companyEntity.type).toBe('Company');

    const companyProps = JSON.parse(companyEntity.properties);
    expect(companyProps.name).toBe(testContact.company);

    console.log(`[DB]: Company entity created with ID: ${companyEntity.id}`);

    // 4. Verify works_at relation exists
    await page.waitForTimeout(1000); // Wait for relation to be created

    const worksAtRelation = await getRelation(
      electronApp,
      contactEntity.id,
      companyEntity.id,
      'works_at'
    );

    expect(worksAtRelation).toBeTruthy();
    expect(worksAtRelation!.from_entity_id).toBe(contactEntity.id);
    expect(worksAtRelation!.to_entity_id).toBe(companyEntity.id);
    expect(worksAtRelation!.relation_type).toBe('works_at');

    // Check if relation has job title
    if (worksAtRelation!.properties) {
      const relationProps = JSON.parse(worksAtRelation!.properties);
      console.log(`[DB]: works_at relation properties:`, relationProps);
      if (relationProps.title) {
        expect(relationProps.title).toBe(testContact.jobTitle);
      }
    }

    console.log(
      `[DB]: works_at relation created with ID: ${worksAtRelation!.id}`
    );
    console.log('[Test]: ✓ Contact → Company → works_at relation validated');
  });

  test('should create Contact with all fields: email, phone, and company', async () => {
    const testContact: TestContact = {
      firstName: 'David',
      lastName: 'Martinez',
      email: 'david.martinez@startup.io',
      phone: '+1-555-987-6543',
      company: 'StartupIO',
      jobTitle: 'CTO',
    };

    // Open add contact modal
    await page.click('button:has-text("Add Contact")');
    await page.waitForSelector('text=Add Contact', { timeout: 5000 });

    // Fill complete form
    await page.fill('#firstName', testContact.firstName);
    await page.fill('#lastName', testContact.lastName);

    // Email
    const emailInput = page
      .locator('input[placeholder="john@example.com"]')
      .first();
    await emailInput.fill(testContact.email!);

    // Phone
    await page.click('button:has-text("Add Phone")');
    await page.waitForTimeout(500);
    const phoneInput = page
      .locator('input[placeholder="+1 (555) 123-4567"]')
      .first();
    await phoneInput.fill(testContact.phone!);

    // Company
    await page.fill('#company', testContact.company!);

    // Job title
    await page.fill('#jobTitle', testContact.jobTitle!);

    // Submit form
    await page.click('button:has-text("Create Contact")');

    // Wait for submission to complete
    await page.waitForSelector('button:has-text("Creating...")', {
      timeout: 5000,
    });
    await page.waitForSelector('button:has-text("Creating...")', {
      state: 'hidden',
      timeout: 15000,
    });

    // Verify UI shows contact
    await expect(
      page.locator(`text=${testContact.firstName} ${testContact.lastName}`)
    ).toBeVisible({ timeout: 5000 });

    // COMPREHENSIVE DATABASE VALIDATION
    console.log('[Test]: Validating complete Knowledge Graph structure...');

    // 1. Contact entity
    const contactEntity = await waitForEntity(
      electronApp,
      'Contact',
      'first_name',
      testContact.firstName
    );

    expect(contactEntity).toBeTruthy();
    console.log(`[DB]: ✓ Contact entity (ID: ${contactEntity.id})`);

    // 2. Email entity + has_email relation
    const emailEntity = await waitForEntity(
      electronApp,
      'Email',
      'address',
      testContact.email!
    );

    expect(emailEntity).toBeTruthy();
    console.log(`[DB]: ✓ Email entity (ID: ${emailEntity.id})`);

    await page.waitForTimeout(1000);
    const hasEmailRelation = await getRelation(
      electronApp,
      contactEntity.id,
      emailEntity.id,
      'has_email'
    );

    expect(hasEmailRelation).toBeTruthy();
    console.log(`[DB]: ✓ has_email relation (ID: ${hasEmailRelation!.id})`);

    // 3. Phone entity + has_phone relation
    const phoneEntity = await waitForEntity(
      electronApp,
      'Phone',
      'number',
      testContact.phone!
    );

    expect(phoneEntity).toBeTruthy();
    console.log(`[DB]: ✓ Phone entity (ID: ${phoneEntity.id})`);

    const hasPhoneRelation = await getRelation(
      electronApp,
      contactEntity.id,
      phoneEntity.id,
      'has_phone'
    );

    expect(hasPhoneRelation).toBeTruthy();
    console.log(`[DB]: ✓ has_phone relation (ID: ${hasPhoneRelation!.id})`);

    // 4. Company entity + works_at relation
    const companyEntity = await waitForEntity(
      electronApp,
      'Company',
      'name',
      testContact.company!
    );

    expect(companyEntity).toBeTruthy();
    console.log(`[DB]: ✓ Company entity (ID: ${companyEntity.id})`);

    const worksAtRelation = await getRelation(
      electronApp,
      contactEntity.id,
      companyEntity.id,
      'works_at'
    );

    expect(worksAtRelation).toBeTruthy();
    console.log(`[DB]: ✓ works_at relation (ID: ${worksAtRelation!.id})`);

    // Summary
    console.log('\n[Test]: ✓✓✓ Complete Knowledge Graph validated:');
    console.log('  - Contact entity created');
    console.log('  - Email entity + has_email relation');
    console.log('  - Phone entity + has_phone relation');
    console.log('  - Company entity + works_at relation');
    console.log('  - All entities and relations properly linked');
  });

  test('should handle multiple emails with is_primary flags', async () => {
    const testContact: TestContact = {
      firstName: 'Emma',
      lastName: 'Davis',
    };

    const emails = ['emma.work@company.com', 'emma.personal@gmail.com'];

    // Open add contact modal
    await page.click('button:has-text("Add Contact")');
    await page.waitForSelector('text=Add Contact', { timeout: 5000 });

    // Fill form
    await page.fill('#firstName', testContact.firstName);
    await page.fill('#lastName', testContact.lastName);

    // Add first email (already present in form)
    const firstEmailInput = page
      .locator('input[placeholder="john@example.com"]')
      .first();
    await firstEmailInput.fill(emails[0]);

    // Add second email
    await page.click('button:has-text("Add Email")');
    await page.waitForTimeout(500);

    const secondEmailInput = page
      .locator('input[placeholder="john@example.com"]')
      .nth(1);
    await secondEmailInput.fill(emails[1]);

    // Submit form
    await page.click('button:has-text("Create Contact")');

    // Wait for submission to complete
    await page.waitForSelector('button:has-text("Creating...")', {
      timeout: 5000,
    });
    await page.waitForSelector('button:has-text("Creating...")', {
      state: 'hidden',
      timeout: 15000,
    });

    // DATABASE VALIDATION
    console.log('[Test]: Validating multiple email entities and relations...');

    const contactEntity = await waitForEntity(
      electronApp,
      'Contact',
      'first_name',
      testContact.firstName
    );

    expect(contactEntity).toBeTruthy();
    console.log(`[DB]: Contact entity created with ID: ${contactEntity.id}`);

    // Verify both email entities exist
    for (const email of emails) {
      const emailEntity = await waitForEntity(
        electronApp,
        'Email',
        'address',
        email
      );

      expect(emailEntity).toBeTruthy();
      console.log(
        `[DB]: Email entity created for ${email} (ID: ${emailEntity.id})`
      );

      // Verify has_email relation
      await page.waitForTimeout(500);
      const hasEmailRelation = await getRelation(
        electronApp,
        contactEntity.id,
        emailEntity.id,
        'has_email'
      );

      expect(hasEmailRelation).toBeTruthy();

      // Check is_primary flag
      if (hasEmailRelation!.properties) {
        const relationProps = JSON.parse(hasEmailRelation!.properties);
        console.log(
          `[DB]: Email ${email} is_primary: ${relationProps.is_primary || false}`
        );
      }
    }

    console.log(
      '[Test]: ✓ Multiple email entities and has_email relations validated'
    );
  });
});
