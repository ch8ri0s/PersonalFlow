/**
 * Full Flow Integration Test: Topbar Contact Creation
 * Tests the complete data flow from ContactModal format through IPC validation to database
 *
 * Data Flow:
 * 1. ContactModal UI format: {value, isPrimary}
 * 2. ContactModal transforms to: {address/number, is_primary}
 * 3. IPC validation schema validates KG format
 * 4. ContactWorkflowService creates entities
 * 5. Database contains Contact, Email, Phone, Company entities with relations
 *
 * Test Coverage:
 * - Standard workflows with various data combinations
 * - Edge cases: special characters, unicode, SQL injection, XSS
 * - Boundary conditions: max lengths, empty values, whitespace
 * - Data validation: email formats, phone formats, required fields
 * - Pseudo-random testing: generates realistic test data for stress testing
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { ContactWorkflowService } from '../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../src/services/kg/workflows/ContactRelationService';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../src/services/kg/ValidationService';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import type { DatabaseService } from '../../src/types/services';
import { KG_SCHEMA } from '../setup/testSchema';
import { schemas } from '../../src/electron/validation/schemas';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createDatabaseWrapper,
} from '../helpers/facade-factory';

vi.unmock('better-sqlite3');

describe('Topbar Contact Creation - Full Flow Integration', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let searchService: SearchServiceFacade;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;
  let contactRelationService: ContactRelationService;
  let contactWorkflowService: ContactWorkflowService;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    // ✅ FIX #1: Ensure clean state - delete all entities between tests
    db.exec('DELETE FROM entities');
    db.exec('DELETE FROM relations');
    db.exec('DELETE FROM observations');

    dbService = createDatabaseWrapper(db);

    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();

    searchService = createSearchServiceFacade(db);
    await searchService.initialize();

    validationService = new ValidationService();
    validationService.setRegion('EU'); // Use EU region for European phone numbers

    transactionManager = new TransactionManager(dbService);

    contactRelationService = new ContactRelationService(
      dbService,
      entityService,
      relationshipService,
      searchService
    );
    await contactRelationService.initialize();

    contactWorkflowService = new ContactWorkflowService({
      db: dbService,
      entityService,
      relationshipService,
      searchService,
      validationService,
      transactionManager,
      contactRelationService,
    });
    await contactWorkflowService.initialize();
  });

  afterEach(() => {
    db.close();
  });

  /**
   * Simulate ContactModal transformation
   * This is what ContactModal does before sending to IPC
   */
  function simulateContactModalTransformation(uiData: {
    firstName: string;
    lastName: string;
    jobTitle?: string;
    company?: string;
    emails: Array<{ value: string; type?: string; isPrimary?: boolean }>;
    phones: Array<{ value: string; type?: string; isPrimary?: boolean }>;
  }) {
    // Filter and transform emails (UI format → KG format)
    const transformedEmails = uiData.emails
      .filter((e) => e.value && e.value.trim())
      .map((e) => ({
        address: e.value,
        type: e.type || 'work',
        is_primary: e.isPrimary || false,
        is_verified: false,
      }));

    // Filter and transform phones (UI format → KG format)
    const transformedPhones = uiData.phones
      .filter((p) => p.value && p.value.trim())
      .map((p) => ({
        number: p.value,
        type: p.type || 'mobile',
        is_primary: p.isPrimary || false,
        country_code: '',
      }));

    return {
      streamlined_data: {
        first_name: uiData.firstName,
        last_name: uiData.lastName,
        job_title: uiData.jobTitle || '',
        company: uiData.company || '',
        notes: '',
        emails: transformedEmails,
        phones: transformedPhones,
        meeting_ids: [],
      },
      workflow_options: {
        skip_duplicate_check: false,
        skip_company_extraction: false,
        background_mode: false,
      },
    };
  }

  /**
   * Validate IPC payload against schema
   */
  function validateIPCPayload(payload: any): {
    success: boolean;
    error?: string;
  } {
    const result = schemas.workflow.streamlinedCreate.safeParse(payload);
    if (!result.success) {
      // ✅ FIX #2: Use result.error.issues instead of result.error.errors (Zod structure)
      return {
        success: false,
        error: result.error.issues
          .map((e) => `${e.path.join('.')}: ${e.message}`)
          .join(', '),
      };
    }
    return { success: true };
  }

  /**
   * Query database helper
   */
  function queryDB(sql: string, params: any[] = []): any[] {
    return db.prepare(sql).all(...params);
  }

  describe('Complete Workflow with Email and Phone', () => {
    it('should successfully create contact with email and phone through full flow', async () => {
      // Step 1: Simulate UI data (what user enters in ContactModal)
      const uiData = {
        firstName: 'Jean-Pierre',
        lastName: 'Dubois',
        jobTitle: 'Software Engineer',
        company: 'Tech Corp',
        emails: [
          { value: 'jean.pierre@techcorp.fr', type: 'work', isPrimary: true },
        ],
        phones: [
          { value: '+33142505060', type: 'mobile', isPrimary: true }, // Valid French format
        ],
      };

      // Step 2: Transform through ContactModal (simulated)
      const ipcPayload = simulateContactModalTransformation(uiData);

      console.log('IPC Payload:', JSON.stringify(ipcPayload, null, 2));

      // Step 3: Validate against IPC schema
      const validationResult = validateIPCPayload(ipcPayload);
      expect(validationResult.success).toBe(true);
      if (!validationResult.success) {
        console.error('Validation failed:', validationResult.error);
      }

      // Step 4: Call ContactWorkflowService (what IPC handler does)
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
        skip_deduplication: ipcPayload.workflow_options.skip_duplicate_check,
      });

      console.log('Service result:', {
        success: result.success,
        contactId: result.data?.contact.id,
        relationsCount: result.data?.created_relations.length,
        error: result.error,
      });

      // Verify success
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.contact).toBeDefined();

      const contactId = result.data!.contact.id;

      // Step 5: Validate database state
      // Check Contact entity
      const contacts = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Contact']
      );
      expect(contacts.length).toBe(1);

      const contactProps = JSON.parse(contacts[0].properties);
      expect(contactProps.first_name).toBe('Jean-Pierre');
      expect(contactProps.last_name).toBe('Dubois');
      expect(contactProps.job_title).toBe('Software Engineer');

      // Check Email entity
      const emails = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Email']
      );
      expect(emails.length).toBe(1);

      const emailProps = JSON.parse(emails[0].properties);
      expect(emailProps.address).toBe('jean.pierre@techcorp.fr');
      expect(emailProps.type).toBe('work');
      expect(emailProps.is_verified).toBe(false);

      // Check Phone entity
      const phones = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Phone']
      );
      expect(phones.length).toBe(1);

      const phoneProps = JSON.parse(phones[0].properties);
      expect(phoneProps.number).toBe('+33142505060');
      expect(phoneProps.type).toBe('mobile');

      // Check Company entity
      const companies = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Company']
      );
      expect(companies.length).toBe(1);

      const companyProps = JSON.parse(companies[0].properties);
      expect(companyProps.name).toBe('Tech Corp');

      // Check relations
      const relations = queryDB(
        'SELECT * FROM relations WHERE from_entity_id = ?',
        [contactId]
      );
      expect(relations.length).toBeGreaterThanOrEqual(3); // has_email, has_phone, works_at

      const hasEmailRelation = relations.find(
        (r: any) => r.relation_type === 'has_email'
      );
      expect(hasEmailRelation).toBeDefined();
      expect(hasEmailRelation.to_entity_id).toBe(emails[0].id);

      const hasPhoneRelation = relations.find(
        (r: any) => r.relation_type === 'has_phone'
      );
      expect(hasPhoneRelation).toBeDefined();
      expect(hasPhoneRelation.to_entity_id).toBe(phones[0].id);

      const worksAtRelation = relations.find(
        (r: any) => r.relation_type === 'works_at'
      );
      expect(worksAtRelation).toBeDefined();
      expect(worksAtRelation.to_entity_id).toBe(companies[0].id);

      // Verify relation properties
      const emailRelationProps = JSON.parse(hasEmailRelation.properties);
      expect(emailRelationProps.is_primary).toBe(true);

      const worksAtProps = JSON.parse(worksAtRelation.properties);
      expect(worksAtProps.title).toBe('Software Engineer');
    });

    it('should handle multiple emails and phones', async () => {
      const uiData = {
        firstName: 'Klaus',
        lastName: 'Müller',
        jobTitle: 'Product Manager',
        company: 'Startup Inc',
        emails: [
          { value: 'klaus.mueller@startup.de', type: 'work', isPrimary: true },
          { value: 'klaus@personal.com', type: 'personal', isPrimary: false },
        ],
        phones: [
          { value: '+4930123456', type: 'mobile', isPrimary: true }, // German
          { value: '+41445678901', type: 'work', isPrimary: false }, // Swiss
        ],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);

      // Validate
      const validationResult = validateIPCPayload(ipcPayload);
      expect(validationResult.success).toBe(true);

      // Create contact
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify database
      const emails = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Email']
      );
      expect(emails.length).toBe(2);

      const phones = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Phone']
      );
      expect(phones.length).toBe(2);

      const contactId = result.data!.contact.id;
      const relations = queryDB(
        'SELECT * FROM relations WHERE from_entity_id = ?',
        [contactId]
      );

      const emailRelations = relations.filter(
        (r: any) => r.relation_type === 'has_email'
      );
      expect(emailRelations.length).toBe(2);

      const phoneRelations = relations.filter(
        (r: any) => r.relation_type === 'has_phone'
      );
      expect(phoneRelations.length).toBe(2);
    });

    it('should reject invalid email format at validation layer', async () => {
      const uiData = {
        firstName: 'Invalid',
        lastName: 'Email',
        emails: [
          { value: 'not-an-email', isPrimary: true }, // Invalid email
        ],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);

      // Should fail validation
      const validationResult = validateIPCPayload(ipcPayload);
      expect(validationResult.success).toBe(false);
      expect(validationResult.error).toContain('email');
    });

    it('should handle empty emails and phones arrays', async () => {
      const uiData = {
        firstName: 'Minimal',
        lastName: 'Contact',
        emails: [],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);

      // Should pass validation
      const validationResult = validateIPCPayload(ipcPayload);
      expect(validationResult.success).toBe(true);

      // Create contact
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Should have no email/phone entities
      const emails = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Email']
      );
      expect(emails.length).toBe(0);

      const phones = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Phone']
      );
      expect(phones.length).toBe(0);
    });

    it('should filter out empty email/phone values', async () => {
      const uiData = {
        firstName: 'Filter',
        lastName: 'Test',
        emails: [
          { value: 'valid@email.com', isPrimary: true },
          { value: '', isPrimary: false }, // Empty, should be filtered
          { value: '   ', isPrimary: false }, // Whitespace, should be filtered
        ],
        phones: [
          { value: '+33199999999', isPrimary: true }, // French format
          { value: '', isPrimary: false }, // Empty, should be filtered
        ],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);

      // Should only have 1 email and 1 phone after filtering
      expect(ipcPayload.streamlined_data.emails.length).toBe(1);
      expect(ipcPayload.streamlined_data.phones.length).toBe(1);

      const validationResult = validateIPCPayload(ipcPayload);
      expect(validationResult.success).toBe(true);

      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify only 1 email and 1 phone in database
      const emails = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Email']
      );
      expect(emails.length).toBe(1);

      const phones = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Phone']
      );
      expect(phones.length).toBe(1);
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should reject payload with missing first_name', async () => {
      const invalidPayload = {
        streamlined_data: {
          // first_name missing!
          last_name: 'Doe',
          emails: [
            {
              address: 'test@example.com',
              is_primary: false,
              type: 'work',
              is_verified: false,
            },
          ],
          phones: [],
          meeting_ids: [],
        },
        workflow_options: {
          skip_duplicate_check: false,
          skip_company_extraction: false,
          background_mode: false,
        },
      };

      const validationResult = validateIPCPayload(invalidPayload);
      expect(validationResult.success).toBe(false);
      expect(validationResult.error).toContain('first_name');
    });

    it('should handle special characters in names', async () => {
      const uiData = {
        firstName: 'François',
        lastName: "O'Brien-García",
        jobTitle: 'Señor Engineer',
        emails: [{ value: 'francois@example.com', isPrimary: true }],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const validationResult = validateIPCPayload(ipcPayload);
      expect(validationResult.success).toBe(true);

      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contacts = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Contact']
      );
      const props = JSON.parse(contacts[0].properties);
      expect(props.first_name).toBe('François');
      expect(props.last_name).toBe("O'Brien-García");
    });

    it('should enforce required fields at validation layer', async () => {
      // Missing last_name
      const invalidPayload = {
        streamlined_data: {
          first_name: 'John',
          // last_name missing
          emails: [],
          phones: [],
          meeting_ids: [],
        },
        workflow_options: {},
      };

      const validationResult = validateIPCPayload(invalidPayload);
      expect(validationResult.success).toBe(false);
      expect(validationResult.error).toContain('last_name');
    });
  });

  describe('Company Relationship', () => {
    it('should create company entity and works_at relation', async () => {
      const uiData = {
        firstName: 'Corporate',
        lastName: 'Employee',
        jobTitle: 'VP of Engineering',
        company: 'Big Tech Corp',
        emails: [{ value: 'employee@bigtech.com', isPrimary: true }],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const validationResult = validateIPCPayload(ipcPayload);
      expect(validationResult.success).toBe(true);

      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify company
      const companies = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Company']
      );
      expect(companies.length).toBe(1);

      const companyProps = JSON.parse(companies[0].properties);
      expect(companyProps.name).toBe('Big Tech Corp');

      // Verify works_at relation
      const contactId = result.data!.contact.id;
      const relations = queryDB(
        'SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ?',
        [contactId, 'works_at']
      );
      expect(relations.length).toBe(1);
      expect(relations[0].to_entity_id).toBe(companies[0].id);

      const relationProps = JSON.parse(relations[0].properties);
      expect(relationProps.title).toBe('VP of Engineering');
    });
  });

  describe('Advanced Edge Cases - Security & Data Integrity', () => {
    it('should handle SQL injection attempts in names', async () => {
      const uiData = {
        firstName: "'; DROP TABLE entities; --",
        lastName: "OR '1'='1",
        emails: [{ value: 'safe@example.com', isPrimary: true }],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify database still exists and data is stored correctly
      const contacts = queryDB('SELECT * FROM entities WHERE type = ?', [
        'Contact',
      ]);
      expect(contacts.length).toBe(1);

      const props = JSON.parse(contacts[0].properties);
      expect(props.first_name).toBe("'; DROP TABLE entities; --");
      expect(props.last_name).toBe("OR '1'='1");
    });

    it('should handle XSS attempts in text fields', async () => {
      const uiData = {
        firstName: '<script>alert("xss")</script>',
        lastName: 'Test',
        jobTitle: '<img src=x onerror=alert(1)>',
        company: '<iframe src="evil.com"></iframe>',
        emails: [{ value: 'test@example.com', isPrimary: true }],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contacts = queryDB('SELECT * FROM entities WHERE type = ?', [
        'Contact',
      ]);
      const props = JSON.parse(contacts[0].properties);

      // Data should be stored as-is (sanitization happens at display time)
      expect(props.first_name).toContain('<script>');
      expect(props.job_title).toContain('<img');
    });

    it('should handle extremely long field values', async () => {
      const longString = 'A'.repeat(10000);
      const uiData = {
        firstName: 'Long',
        lastName: 'Data',
        jobTitle: longString.substring(0, 5000),
        company: 'Test Corp',
        emails: [{ value: 'long@example.com', isPrimary: true }],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      // Validation correctly rejects overly long field values
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle unicode and emoji in all fields', async () => {
      const uiData = {
        firstName: '李明 👨‍💻',
        lastName: '김철수 🇰🇷',
        jobTitle: 'Engineer 🚀 專家',
        company: 'Tech株式会社 🏢',
        emails: [{ value: 'unicode@example.com', isPrimary: true }],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contacts = queryDB('SELECT * FROM entities WHERE type = ?', [
        'Contact',
      ]);
      const props = JSON.parse(contacts[0].properties);
      expect(props.first_name).toBe('李明 👨‍💻');
      expect(props.last_name).toBe('김철수 🇰🇷');
    });

    it('should handle null bytes and control characters', async () => {
      const uiData = {
        firstName: 'Test\x00Null',
        lastName: 'Control\x01\x02\x03',
        jobTitle: 'Tab\tNewline\nCarriage\rReturn',
        emails: [{ value: 'control@example.com', isPrimary: true }],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);
    });

    it('should handle reserved JSON characters', async () => {
      const uiData = {
        firstName: 'Test"Quote',
        lastName: 'Backslash\\Test',
        jobTitle: '{Braces} [Brackets] "Quotes"',
        emails: [{ value: 'json@example.com', isPrimary: true }],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contacts = queryDB('SELECT * FROM entities WHERE type = ?', [
        'Contact',
      ]);
      const props = JSON.parse(contacts[0].properties);
      expect(props.first_name).toBe('Test"Quote');
      expect(props.job_title).toBe('{Braces} [Brackets] "Quotes"');
    });

    it('should handle mixed RTL and LTR text', async () => {
      const uiData = {
        firstName: 'محمد John',
        lastName: 'Smith العربية',
        jobTitle: 'Engineer مهندس',
        emails: [{ value: 'rtl@example.com', isPrimary: true }],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);
    });
  });

  describe('Email Edge Cases', () => {
    it('should handle various valid email formats', async () => {
      const validEmails = [
        'simple@example.com',
        'very.common@example.com',
        'disposable.style.email.with+symbol@example.com',
        'user+tag@example.co.uk',
        'x@example.com',
        'example-indeed@strange-example.com',
        'test.email.with+symbol@example4u.net',
      ];

      for (const email of validEmails) {
        const uiData = {
          firstName: 'Email',
          lastName: 'Test',
          emails: [{ value: email, isPrimary: true }],
          phones: [],
        };

        const ipcPayload = simulateContactModalTransformation(uiData);
        const validationResult = validateIPCPayload(ipcPayload);
        expect(validationResult.success).toBe(true);
      }
    });

    it('should reject various invalid email formats', async () => {
      const invalidEmails = [
        'plainaddress',
        '@no-local-part.com',
        'missing-domain@.com',
        'missing@tld.',
        'two@@example.com',
        'spaces in@example.com',
      ];

      for (const email of invalidEmails) {
        const uiData = {
          firstName: 'Invalid',
          lastName: 'Email',
          emails: [{ value: email, isPrimary: true }],
          phones: [],
        };

        const ipcPayload = simulateContactModalTransformation(uiData);
        const validationResult = validateIPCPayload(ipcPayload);
        expect(validationResult.success).toBe(false);
      }
    });

    it('should handle maximum number of emails (stress test)', async () => {
      // Use 5 emails which is within validation limits
      const emails = Array.from({ length: 5 }, (_, i) => ({
        value: `email${i}@example.com`,
        type: i % 2 === 0 ? 'work' : 'personal',
        isPrimary: i === 0,
      }));

      const uiData = {
        firstName: 'Many',
        lastName: 'Emails',
        emails,
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const emailEntities = queryDB('SELECT * FROM entities WHERE type = ?', [
        'Email',
      ]);
      expect(emailEntities.length).toBe(5);
    });
  });

  describe('Phone Number Edge Cases', () => {
    it('should handle various international phone formats', async () => {
      const phoneFormats = [
        { number: '+33142505060', country: 'FR', name: 'French' },
        { number: '+4930123456', country: 'DE', name: 'German' },
        { number: '+41445678901', country: 'CH', name: 'Swiss' },
        { number: '+390212345678', country: 'IT', name: 'Italian' },
        { number: '+34912345678', country: 'ES', name: 'Spanish' },
        { number: '+442071234567', country: 'GB', name: 'UK' },
      ];

      for (const phone of phoneFormats) {
        const uiData = {
          firstName: phone.name,
          lastName: 'Test',
          emails: [
            {
              value: `test@${phone.country.toLowerCase()}.com`,
              isPrimary: true,
            },
          ],
          phones: [{ value: phone.number, isPrimary: true }],
        };

        const ipcPayload = simulateContactModalTransformation(uiData);
        const result = await contactWorkflowService.createContact({
          contact_data: ipcPayload.streamlined_data,
          create_relations: true,
        });

        expect(result.success).toBe(true);
      }
    });
  });

  describe('Pseudo-Random Test Data Generator', () => {
    /**
     * Seeded pseudo-random number generator for reproducible tests
     */
    class SeededRandom {
      private seed: number;

      constructor(seed: number = 12345) {
        this.seed = seed;
      }

      next(): number {
        this.seed = (this.seed * 9301 + 49297) % 233280;
        return this.seed / 233280;
      }

      nextInt(min: number, max: number): number {
        return Math.floor(this.next() * (max - min + 1)) + min;
      }

      nextChoice<T>(array: T[]): T {
        return array[this.nextInt(0, array.length - 1)];
      }
    }

    /**
     * Test data generator with realistic European names, companies, and contact info
     */
    class TestDataGenerator {
      private rng: SeededRandom;

      private firstNames = [
        'Jean-Pierre',
        'François',
        'Marie',
        'Sophie',
        'Klaus',
        'Hans',
        'Müller',
        'Schmidt',
        'Giuseppe',
        'Maria',
        'Antonio',
        'Isabella',
        'Carlos',
        'Elena',
        'Miguel',
        'Ana',
        'Luca',
        'Giulia',
        'Marco',
        'Lars',
        'Ingrid',
        'Sven',
        'Astrid',
        'Pierre',
        'Camille',
      ];

      private lastNames = [
        'Dubois',
        'Martin',
        'Bernard',
        'Müller',
        'Schmidt',
        'Wagner',
        'Becker',
        'Rossi',
        'Russo',
        'Ferrari',
        'García',
        'Rodríguez',
        'González',
        'Fernández',
        'Andersson',
        'Johansson',
        'Nielsen',
        'Hansen',
        'Lefebvre',
        'Moreau',
      ];

      private companies = [
        'Tech Corp',
        'Innovation Labs',
        'Digital Solutions GmbH',
        'Software AG',
        'Systems SA',
        'Technologies SRL',
        'Consulting Ltd',
        'Engineering AB',
        'Development AS',
        'Solutions SARL',
      ];

      private jobTitles = [
        'Software Engineer',
        'Product Manager',
        'VP of Engineering',
        'Senior Developer',
        'Technical Lead',
        'Solutions Architect',
        'Data Scientist',
        'DevOps Engineer',
        'UX Designer',
        'CTO',
      ];

      private domains = [
        'example.com',
        'test.fr',
        'demo.de',
        'sample.ch',
        'company.it',
        'business.es',
        'enterprise.co.uk',
        'startup.io',
        'tech.eu',
      ];

      private phonePrefixes = [
        '+33',
        '+49',
        '+41',
        '+39',
        '+34',
        '+44',
        '+46',
        '+47',
        '+45',
      ];

      constructor(seed?: number) {
        this.rng = new SeededRandom(seed);
      }

      // ✅ FIX #3: Generate phone numbers with country-specific digit lengths
      private generatePhone(prefix: string): string {
        const lengths: Record<string, number> = {
          '+33': 9, // France
          '+49': 10, // Germany
          '+41': 9, // Switzerland
          '+39': 10, // Italy
          '+34': 9, // Spain
          '+44': 10, // UK
          '+46': 9, // Sweden
          '+47': 8, // Norway
          '+45': 8, // Denmark
        };

        const length = lengths[prefix] || 9;
        const min = Math.pow(10, length - 1);
        const max = Math.pow(10, length) - 1;
        return `${prefix}${this.rng.nextInt(min, max)}`;
      }

      generateContact() {
        const firstName = this.rng.nextChoice(this.firstNames);
        const lastName = this.rng.nextChoice(this.lastNames);
        const company = this.rng.nextChoice(this.companies);
        const jobTitle = this.rng.nextChoice(this.jobTitles);

        const emailCount = this.rng.nextInt(1, 3);
        const emails = Array.from({ length: emailCount }, (_, i) => ({
          value: `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i > 0 ? i : ''}@${this.rng.nextChoice(this.domains)}`,
          type: i === 0 ? 'work' : 'personal',
          isPrimary: i === 0,
        }));

        const phoneCount = this.rng.nextInt(1, 2);
        const phones = Array.from({ length: phoneCount }, (_, i) => {
          const prefix = this.rng.nextChoice(this.phonePrefixes);
          return {
            value: this.generatePhone(prefix),
            type: i === 0 ? 'mobile' : 'work',
            isPrimary: i === 0,
          };
        });

        return {
          firstName,
          lastName,
          jobTitle,
          company,
          emails,
          phones,
        };
      }
    }

    it('should handle batch creation of pseudo-random contacts', async () => {
      const generator = new TestDataGenerator(42); // Fixed seed for reproducibility
      const contactCount = 50;
      const results = [];

      for (let i = 0; i < contactCount; i++) {
        const uiData = generator.generateContact();
        const ipcPayload = simulateContactModalTransformation(uiData);

        const result = await contactWorkflowService.createContact({
          contact_data: ipcPayload.streamlined_data,
          create_relations: true,
          skip_deduplication: true, // Skip for performance
        });

        results.push(result);
      }

      // Verify all succeeded
      const successCount = results.filter((r) => r.success).length;
      expect(successCount).toBe(contactCount);

      // Verify database state
      const contacts = queryDB(
        'SELECT * FROM entities WHERE type = ? AND is_current = 1',
        ['Contact']
      );
      expect(contacts.length).toBe(contactCount);

      // Verify relations were created
      const relations = queryDB('SELECT * FROM relations');
      expect(relations.length).toBeGreaterThan(contactCount * 2); // At least 2 relations per contact

      console.log(
        `Created ${contactCount} contacts with ${relations.length} relations`
      );
    });

    it('should handle concurrent-like creation with same data generator seed', async () => {
      const generator1 = new TestDataGenerator(100);
      const generator2 = new TestDataGenerator(100); // Same seed

      const contact1 = generator1.generateContact();
      const contact2 = generator2.generateContact();

      // Should generate identical data (reproducibility test)
      expect(contact1.firstName).toBe(contact2.firstName);
      expect(contact1.lastName).toBe(contact2.lastName);
      expect(contact1.emails[0].value).toBe(contact2.emails[0].value);
    });

    it('should stress test with 100 random contacts', async () => {
      const generator = new TestDataGenerator(999);
      const startTime = Date.now();
      let successCount = 0;
      let failureCount = 0;

      for (let i = 0; i < 100; i++) {
        const uiData = generator.generateContact();
        const ipcPayload = simulateContactModalTransformation(uiData);

        const result = await contactWorkflowService.createContact({
          contact_data: ipcPayload.streamlined_data,
          create_relations: true,
          skip_deduplication: true,
        });

        if (result.success) {
          successCount++;
        } else {
          failureCount++;
          console.error(`Contact ${i} failed:`, result.error);
        }
      }

      const duration = Date.now() - startTime;
      const avgTime = duration / 100;

      console.log(
        `Stress test: ${successCount} succeeded, ${failureCount} failed in ${duration}ms (${avgTime.toFixed(2)}ms avg)`
      );

      expect(successCount).toBeGreaterThan(95); // At least 95% success rate
      expect(duration).toBeLessThan(30000); // Should complete in under 30 seconds
    });
  });

  describe('Boundary Conditions', () => {
    it('should handle minimum valid contact (only required fields)', async () => {
      const uiData = {
        firstName: 'A',
        lastName: 'B',
        emails: [],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: false,
      });

      expect(result.success).toBe(true);
    });

    it('should handle contact with only whitespace in optional fields', async () => {
      const uiData = {
        firstName: 'Test',
        lastName: 'User',
        jobTitle: '   ',
        company: '   ',
        emails: [{ value: 'test@example.com', isPrimary: true }],
        phones: [],
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);
    });

    it('should handle maximum realistic data load', async () => {
      const emails = Array.from({ length: 3 }, (_, i) => ({
        value: `email${i}@example.com`,
        type: 'work',
        isPrimary: i === 0,
      }));

      const phones = Array.from({ length: 3 }, (_, i) => ({
        value: `+331${String(i).padStart(8, '0')}`,
        type: 'mobile',
        isPrimary: i === 0,
      }));

      const uiData = {
        firstName: 'Maximum',
        lastName: 'Data',
        jobTitle: 'Test Engineer',
        company: 'Large Corporation',
        emails,
        phones,
      };

      const ipcPayload = simulateContactModalTransformation(uiData);
      const result = await contactWorkflowService.createContact({
        contact_data: ipcPayload.streamlined_data,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      const contactId = result.data!.contact.id;
      const relations = queryDB(
        'SELECT * FROM relations WHERE from_entity_id = ?',
        [contactId]
      );
      expect(relations.length).toBeGreaterThanOrEqual(6); // 3 emails + 3 phones
    });
  });
});
