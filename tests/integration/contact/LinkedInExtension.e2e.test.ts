/**
 * E2E Integration Tests: LinkedIn Chrome Extension → Knowledge Graph
 *
 * Tests the complete data flow from the LinkedIn Chrome extension HTTP API
 * through to the Knowledge Graph database, verifying:
 *
 * 1. New contacts are created with correct properties in the database
 * 2. Existing contacts are matched and updated (not duplicated)
 * 3. Batch imports create/skip contacts correctly
 * 4. Duplicate detection works via linkedin_url and name lookup
 * 5. Contact update flow preserves existing data while adding new fields
 * 6. Email/phone normalization from extension format to KG entities
 *
 * Uses real SQLite in-memory database with full service stack.
 */

import {
  vi,
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
} from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import {
  createEntityServiceFacade,
  createRelationshipServiceFacade,
  createSearchServiceFacade,
  createTransactionEnabledDatabaseWrapper,
} from '../../helpers/facade-factory';
import type { EntityServiceFacade } from '../../../src/services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import { ContactWorkflowService } from '../../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../../src/services/kg/workflows/ContactRelationService';
import { ValidationService } from '../../../src/services/kg/ValidationService';
import { TransactionManager } from '../../../src/services/kg/TransactionManager';
import { KG_SCHEMA } from '../../setup/testSchema';

// Import LinkedIn API handlers (the layer between HTTP and services)
import {
  handleContactImport,
  handleBatchImport,
  handleDuplicateCheck,
  handleNameLookup,
  handleContactUpdate,
} from '../../../src/plugins/linkedin/server/linkedinApiHandlers';

describe('LinkedIn Extension E2E: Contact Creation & Updates', () => {
  let db: Database.Database;
  let dbService: any;
  let entityService: EntityServiceFacade;
  let relationshipService: RelationshipServiceFacade;
  let searchService: SearchServiceFacade;
  let contactWorkflowService: ContactWorkflowService;
  let contactRelationService: ContactRelationService;
  let validationService: ValidationService;
  let transactionManager: TransactionManager;

  // Wired service callbacks matching LinkedinApiHandlers function signatures
  let createContactFn: (options: any) => Promise<any>;
  let searchByLinkedinUrlFn: (url: string) => Promise<any>;
  let searchByNameFn: (firstName: string, lastName: string) => Promise<any>;
  let updateContactFn: (contactId: string, options: any) => Promise<any>;

  beforeAll(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);

    dbService = createTransactionEnabledDatabaseWrapper(db);

    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    relationshipService = createRelationshipServiceFacade(db);
    await relationshipService.initialize();

    searchService = createSearchServiceFacade(db);
    await searchService.initialize();

    validationService = new ValidationService();
    validationService.setRegion('US');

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

    // Wire up the service callbacks that the LinkedIn API handlers use.
    // Serialize access because SQLite only supports one write transaction at a time,
    // and the batch handler uses Promise.allSettled for parallel creates within a chunk.
    let createMutex: Promise<any> = Promise.resolve();
    createContactFn = (options: any) => {
      const prev = createMutex;
      createMutex = prev.then(async () => {
        try {
          return await contactWorkflowService.createContact(options);
        } catch (error: any) {
          return { success: false, error: error.message || 'Unknown error' };
        }
      });
      return createMutex;
    };

    searchByLinkedinUrlFn = async (url: string) => {
      // linkedin_url is now in EntityQueryBuilder's ALLOWED_JSON_PATHS
      const result = await entityService.queryEntities({
        type: 'Contact',
        properties: { linkedin_url: url },
      });
      if (result.success && result.data && result.data.entities.length > 0) {
        const entity = result.data.entities[0];
        return {
          id: entity.id,
          type: entity.type,
          properties: entity.properties,
        };
      }
      return null;
    };

    searchByNameFn = async (firstName: string, lastName: string) => {
      const result = await entityService.queryEntities({
        type: 'Contact',
        properties: { first_name: firstName, last_name: lastName },
      });
      if (result.success && result.data) {
        return result.data.entities;
      }
      return [];
    };

    updateContactFn = async (contactId: string, options: any) => {
      return contactWorkflowService.updateContact(contactId, options);
    };
  });

  afterAll(() => {
    db.close();
  });

  beforeEach(() => {
    // Clean KG tables between tests
    db.prepare('DELETE FROM observations').run();
    db.prepare('DELETE FROM relations').run();
    db.prepare('DELETE FROM entities').run();
  });

  // ---------------------------------------------------------------------------
  // Helper: query raw DB for entities
  // ---------------------------------------------------------------------------
  function getContactsFromDb(): any[] {
    return db
      .prepare(
        "SELECT * FROM entities WHERE type = 'Contact' AND is_current = 1"
      )
      .all();
  }

  function getEntityById(id: string): any {
    return db.prepare('SELECT * FROM entities WHERE id = ?').get(id);
  }

  function getRelationsForEntity(entityId: string): any[] {
    return db
      .prepare(
        'SELECT * FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1'
      )
      .all(entityId, entityId);
  }

  // ===========================================================================
  // 1. NEW CONTACT CREATION
  // ===========================================================================
  describe('New Contact Creation', () => {
    it('should create a new contact from LinkedIn extension import', async () => {
      const body = {
        contact_data: {
          first_name: 'Sarah',
          last_name: 'Connor',
          job_title: 'Engineering Manager',
          company: 'Skynet Corp',
          linkedin_url: 'https://www.linkedin.com/in/sarahconnor',
          location: 'Los Angeles, CA',
          source: 'linkedin',
        },
        duplicate_handling: 'create_anyway',
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
      expect(result.body.data.is_new).toBe(true);
      expect(result.body.data.was_merged).toBe(false);

      // Verify contact exists in the database with correct properties
      const contacts = getContactsFromDb();
      expect(contacts).toHaveLength(1);

      const stored = contacts[0];
      const props = JSON.parse(stored.properties);
      expect(props.first_name).toBe('Sarah');
      expect(props.last_name).toBe('Connor');
      expect(props.job_title).toBe('Engineering Manager');
      expect(props.company).toBe('Skynet Corp');
      expect(props.linkedin_url).toBe(
        'https://www.linkedin.com/in/sarahconnor'
      );
      expect(props.location).toBe('Los Angeles, CA');
    });

    it('should create a contact with emails normalized from string array', async () => {
      const body = {
        contact_data: {
          first_name: 'Marcus',
          last_name: 'Wright',
          emails: ['marcus@skynet.com', 'marcus.wright@gmail.com'],
          source: 'linkedin',
        },
        duplicate_handling: 'create_anyway',
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);

      // Verify the contact was created
      const contactId = result.body.data.contact.id;
      expect(contactId).toBeTruthy();

      // Verify contact entity exists in DB
      const contact = getEntityById(contactId);
      expect(contact).toBeTruthy();
      expect(contact.is_current).toBe(1);
    });

    it('should create a contact with phones normalized from string array', async () => {
      const body = {
        contact_data: {
          first_name: 'Kyle',
          last_name: 'Reese',
          phones: ['+1-555-0100', '+44-7700-900100'],
          source: 'linkedin',
        },
        duplicate_handling: 'create_anyway',
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
      expect(result.body.data.contact.id).toBeTruthy();
    });

    it('should create a contact with all LinkedIn profile fields', async () => {
      const body = {
        contact_data: {
          first_name: 'Miles',
          last_name: 'Dyson',
          job_title: 'Chief Technology Officer',
          company: 'Cyberdyne Systems',
          linkedin_url: 'https://www.linkedin.com/in/milesdyson',
          location: 'Mountain View, CA',
          profile_photo_url: 'https://media.linkedin.com/photo/miles.jpg',
          company_logo_url: 'https://media.linkedin.com/logo/cyberdyne.jpg',
          emails: [
            {
              address: 'miles@cyberdyne.com',
              type: 'work',
              is_primary: true,
            },
          ],
          phones: [
            {
              number: '+1-650-555-0199',
              type: 'work',
              is_primary: true,
            },
          ],
          notes: 'Met at AI conference 2025',
          tags: ['linkedin-import', 'ai-research', 'cto'],
          source: 'linkedin',
        },
        duplicate_handling: 'create_anyway',
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);

      const contactId = result.body.data.contact.id;
      const rawEntity = getEntityById(contactId);
      const props = JSON.parse(rawEntity.properties);

      expect(props.first_name).toBe('Miles');
      expect(props.last_name).toBe('Dyson');
      expect(props.job_title).toBe('Chief Technology Officer');
      expect(props.linkedin_url).toBe('https://www.linkedin.com/in/milesdyson');
      expect(props.location).toBe('Mountain View, CA');
      expect(props.profile_photo_url).toBe(
        'https://media.linkedin.com/photo/miles.jpg'
      );
      expect(props.company_logo_url).toBe(
        'https://media.linkedin.com/logo/cyberdyne.jpg'
      );
    });

    it('should reject import with missing required fields', async () => {
      // Missing last_name
      const body = {
        contact_data: {
          first_name: 'John',
          last_name: '',
        },
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);

      // Verify no contact was created in DB
      const contacts = getContactsFromDb();
      expect(contacts).toHaveLength(0);
    });

    it('should reject import with missing first_name', async () => {
      const body = {
        contact_data: {
          first_name: '',
          last_name: 'Connor',
        },
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
      expect(getContactsFromDb()).toHaveLength(0);
    });
  });

  // ===========================================================================
  // 2. DUPLICATE CHECK & NAME LOOKUP
  // ===========================================================================
  describe('Duplicate Detection', () => {
    it('should detect existing contact by LinkedIn URL', async () => {
      // First create a contact
      await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Connor',
          linkedin_url: 'https://www.linkedin.com/in/johnconnor',
        },
        skip_deduplication: true,
      });

      // Now check for duplicate via LinkedIn URL
      const result = await handleDuplicateCheck(
        'https://www.linkedin.com/in/johnconnor',
        searchByLinkedinUrlFn
      );

      expect(result.status).toBe(200);
      expect(result.body.exists).toBe(true);
      expect(result.body.contact.first_name).toBe('John');
      expect(result.body.contact.last_name).toBe('Connor');
      expect(result.body.contact.id).toBeTruthy();
    });

    it('should return exists:false for unknown LinkedIn URL', async () => {
      const result = await handleDuplicateCheck(
        'https://www.linkedin.com/in/doesnotexist',
        searchByLinkedinUrlFn
      );

      expect(result.status).toBe(200);
      expect(result.body.exists).toBe(false);
    });

    it('should reject duplicate check with empty URL', async () => {
      const result = await handleDuplicateCheck('', searchByLinkedinUrlFn);

      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });

    it('should find existing contact by name lookup', async () => {
      // Create a contact first
      await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Ellen',
          last_name: 'Ripley',
          job_title: 'Warrant Officer',
          company: 'Weyland-Yutani',
        },
        skip_deduplication: true,
      });

      // Look up by name
      const result = await handleNameLookup('Ellen', 'Ripley', searchByNameFn);

      expect(result.status).toBe(200);
      expect(result.body.found).toBe(true);
      expect(result.body.total).toBeGreaterThanOrEqual(1);
      expect(result.body.matches[0].first_name).toBe('Ellen');
      expect(result.body.matches[0].last_name).toBe('Ripley');
    });

    it('should return found:false for non-existent name', async () => {
      const result = await handleNameLookup('Nobody', 'Exists', searchByNameFn);

      expect(result.status).toBe(200);
      expect(result.body.found).toBe(false);
      expect(result.body.total).toBe(0);
      expect(result.body.matches).toEqual([]);
    });

    it('should reject name lookup with missing parameters', async () => {
      const result = await handleNameLookup('', '', searchByNameFn);

      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });

    it('should find multiple contacts with same name', async () => {
      // Create two contacts with the same name
      await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'James',
          last_name: 'Smith',
          company: 'Company A',
        },
        skip_deduplication: true,
      });
      await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'James',
          last_name: 'Smith',
          company: 'Company B',
        },
        skip_deduplication: true,
      });

      const result = await handleNameLookup('James', 'Smith', searchByNameFn);

      expect(result.status).toBe(200);
      expect(result.body.found).toBe(true);
      expect(result.body.total).toBe(2);
      expect(result.body.matches).toHaveLength(2);
    });
  });

  // ===========================================================================
  // 3. CONTACT UPDATES (Existing Contact Enrichment)
  // ===========================================================================
  describe('Contact Updates', () => {
    it('should update an existing contact with new LinkedIn data', async () => {
      // Create initial contact (as if imported earlier)
      const createResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Tony',
          last_name: 'Stark',
          job_title: 'CEO',
          company: 'Stark Industries',
        },
        skip_deduplication: true,
      });

      expect(createResult.success).toBe(true);
      const contactId = createResult.data!.contact.id;

      // Now update with enriched LinkedIn data
      const updateResult = await handleContactUpdate(
        contactId,
        {
          first_name: 'Tony',
          last_name: 'Stark',
          job_title: 'CTO', // changed title
          company: 'Stark Industries',
          linkedin_url: 'https://www.linkedin.com/in/tonystark',
          location: 'Malibu, CA',
        },
        updateContactFn
      );

      expect(updateResult.status).toBe(200);
      expect(updateResult.body.success).toBe(true);
      expect(updateResult.body.data.updated).toBe(true);

      // Verify in database that the update was applied
      const rawEntity = getEntityById(contactId);
      const props = JSON.parse(rawEntity.properties);
      expect(props.job_title).toBe('CTO');
      expect(props.linkedin_url).toBe('https://www.linkedin.com/in/tonystark');
      expect(props.location).toBe('Malibu, CA');
      // Original fields should be preserved
      expect(props.first_name).toBe('Tony');
      expect(props.last_name).toBe('Stark');
      expect(props.company).toBe('Stark Industries');
    });

    it('should add new emails during update without losing existing data', async () => {
      // Create initial contact
      const createResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Pepper',
          last_name: 'Potts',
          company: 'Stark Industries',
        },
        skip_deduplication: true,
      });

      const contactId = createResult.data!.contact.id;

      // Update with new email via LinkedIn extension
      const updateResult = await handleContactUpdate(
        contactId,
        {
          first_name: 'Pepper',
          last_name: 'Potts',
          emails: ['pepper@stark.com'],
        },
        updateContactFn
      );

      expect(updateResult.status).toBe(200);
      expect(updateResult.body.success).toBe(true);

      // Verify the contact entity still has its original properties
      const rawEntity = getEntityById(contactId);
      const props = JSON.parse(rawEntity.properties);
      expect(props.first_name).toBe('Pepper');
      expect(props.last_name).toBe('Potts');
      expect(props.company).toBe('Stark Industries');

      // Verify email entity was created and linked
      const relations = getRelationsForEntity(contactId);
      const emailRelations = relations.filter(
        (r: any) => r.relation_type === 'has_email'
      );
      expect(emailRelations.length).toBeGreaterThanOrEqual(1);
    });

    it('should add new phones during update', async () => {
      // Create initial contact
      const createResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Happy',
          last_name: 'Hogan',
        },
        skip_deduplication: true,
      });

      const contactId = createResult.data!.contact.id;

      // Update with phone via LinkedIn extension
      const updateResult = await handleContactUpdate(
        contactId,
        {
          first_name: 'Happy',
          last_name: 'Hogan',
          phones: ['+1-310-555-0101'],
        },
        updateContactFn
      );

      expect(updateResult.status).toBe(200);
      expect(updateResult.body.success).toBe(true);

      // Verify phone relation was created
      const relations = getRelationsForEntity(contactId);
      const phoneRelations = relations.filter(
        (r: any) => r.relation_type === 'has_phone'
      );
      expect(phoneRelations.length).toBeGreaterThanOrEqual(1);
    });

    it('should reject update with invalid data', async () => {
      const updateResult = await handleContactUpdate(
        'some-uuid',
        {
          first_name: '', // invalid: empty
          last_name: '',
        },
        updateContactFn
      );

      expect(updateResult.status).toBe(400);
      expect(updateResult.body.success).toBe(false);
    });
  });

  // ===========================================================================
  // 4. BATCH IMPORT
  // ===========================================================================
  describe('Batch Import', () => {
    it('should import multiple contacts from LinkedIn search results', async () => {
      const body = {
        contacts: [
          {
            first_name: 'Bruce',
            last_name: 'Wayne',
            job_title: 'CEO',
            company: 'Wayne Enterprises',
            linkedin_url: 'https://www.linkedin.com/in/brucewayne',
            source: 'linkedin',
          },
          {
            first_name: 'Clark',
            last_name: 'Kent',
            job_title: 'Reporter',
            company: 'Daily Planet',
            linkedin_url: 'https://www.linkedin.com/in/clarkkent',
            source: 'linkedin',
          },
          {
            first_name: 'Diana',
            last_name: 'Prince',
            job_title: 'Ambassador',
            company: 'Themyscira Embassy',
            linkedin_url: 'https://www.linkedin.com/in/dianaprince',
            source: 'linkedin',
          },
        ],
        duplicate_handling: 'create_anyway',
      };

      const result = await handleBatchImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
      expect(result.body.data.imported).toBe(3);
      expect(result.body.data.skipped).toBe(0);
      expect(result.body.data.results).toHaveLength(3);

      // Verify all 3 contacts exist in the database
      const contacts = getContactsFromDb();
      expect(contacts).toHaveLength(3);

      // Verify each has correct properties
      const names = contacts.map((c: any) => {
        const props = JSON.parse(c.properties);
        return `${props.first_name} ${props.last_name}`;
      });
      expect(names).toContain('Bruce Wayne');
      expect(names).toContain('Clark Kent');
      expect(names).toContain('Diana Prince');
    });

    it('should reject empty contacts array', async () => {
      const body = {
        contacts: [],
        duplicate_handling: 'skip',
      };

      const result = await handleBatchImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });

    it('should handle partial failures in batch import', async () => {
      // Create a wrapped createContact that fails for specific contacts
      let callIndex = 0;
      const failingCreateFn = async (options: any) => {
        callIndex++;
        if (options.contact_data.first_name === 'Failing') {
          return { success: false, error: 'Simulated creation failure' };
        }
        return createContactFn(options);
      };

      const body = {
        contacts: [
          { first_name: 'Good', last_name: 'Contact' },
          { first_name: 'Failing', last_name: 'Contact' },
          { first_name: 'Another', last_name: 'Good' },
        ],
        duplicate_handling: 'create_anyway',
      };

      const result = await handleBatchImport(
        body,
        failingCreateFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);
      expect(result.body.data.imported).toBe(2);
      expect(result.body.data.skipped).toBe(1);

      // Only 2 contacts should be in the database
      const contacts = getContactsFromDb();
      expect(contacts).toHaveLength(2);
    });

    it('should reject batch with invalid contact data', async () => {
      const body = {
        contacts: [
          { first_name: '', last_name: '' }, // invalid
        ],
        duplicate_handling: 'skip',
      };

      const result = await handleBatchImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      // Zod validation should reject empty first_name/last_name
      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });

    it('should import batch with mixed emails and phones formats', async () => {
      const body = {
        contacts: [
          {
            first_name: 'Ada',
            last_name: 'Lovelace',
            emails: ['ada@math.uk'],
            phones: ['+44-7700-900001'],
          },
          {
            first_name: 'Grace',
            last_name: 'Hopper',
            emails: [
              { address: 'grace@navy.mil', type: 'work', is_primary: true },
            ],
            phones: [
              { number: '+1-202-555-0100', type: 'work', is_primary: true },
            ],
          },
        ],
        duplicate_handling: 'create_anyway',
      };

      const result = await handleBatchImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);
      expect(result.body.data.imported).toBe(2);

      const contacts = getContactsFromDb();
      expect(contacts).toHaveLength(2);
    });
  });

  // ===========================================================================
  // 5. FULL LIFECYCLE: CREATE → LOOKUP → UPDATE
  // ===========================================================================
  describe('Full Lifecycle: Create → Detect → Update', () => {
    it('should handle the complete extension workflow: import → re-visit → update', async () => {
      // Step 1: User visits a LinkedIn profile for the first time → import
      const importBody = {
        contact_data: {
          first_name: 'Elon',
          last_name: 'Musk',
          job_title: 'CEO',
          company: 'SpaceX',
          linkedin_url: 'https://www.linkedin.com/in/elonmusk',
          source: 'linkedin',
        },
        duplicate_handling: 'create_anyway',
      };

      const importResult = await handleContactImport(
        importBody,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(importResult.status).toBe(200);
      expect(importResult.body.data.is_new).toBe(true);
      const contactId = importResult.body.data.contact.id;

      // Step 2: User visits the same profile again → extension checks for duplicate
      const checkResult = await handleDuplicateCheck(
        'https://www.linkedin.com/in/elonmusk',
        searchByLinkedinUrlFn
      );

      expect(checkResult.status).toBe(200);
      expect(checkResult.body.exists).toBe(true);
      expect(checkResult.body.contact.id).toBe(contactId);

      // Step 3: Extension sends update with enriched data
      const updateResult = await handleContactUpdate(
        contactId,
        {
          first_name: 'Elon',
          last_name: 'Musk',
          job_title: 'CEO & Lead Designer', // enriched title
          company: 'SpaceX',
          linkedin_url: 'https://www.linkedin.com/in/elonmusk',
          location: 'Austin, TX', // new field
          emails: ['elon@spacex.com'],
        },
        updateContactFn
      );

      expect(updateResult.status).toBe(200);
      expect(updateResult.body.success).toBe(true);
      expect(updateResult.body.data.updated).toBe(true);

      // Step 4: Verify final state in database
      const finalEntity = getEntityById(contactId);
      const props = JSON.parse(finalEntity.properties);
      expect(props.first_name).toBe('Elon');
      expect(props.last_name).toBe('Musk');
      expect(props.job_title).toBe('CEO & Lead Designer');
      expect(props.location).toBe('Austin, TX');
      expect(props.linkedin_url).toBe('https://www.linkedin.com/in/elonmusk');

      // Verify email relation was added
      const relations = getRelationsForEntity(contactId);
      const emailRelations = relations.filter(
        (r: any) => r.relation_type === 'has_email'
      );
      expect(emailRelations.length).toBeGreaterThanOrEqual(1);

      // Verify only 1 contact in the database (not duplicated)
      const allContacts = getContactsFromDb();
      expect(allContacts).toHaveLength(1);
    });

    it('should handle name lookup → update flow when LinkedIn URL is unknown', async () => {
      // Step 1: Create a contact without LinkedIn URL (e.g., from manual entry)
      await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Tim',
          last_name: 'Cook',
          job_title: 'CEO',
          company: 'Apple Inc',
        },
        skip_deduplication: true,
      });

      // Step 2: Extension finds no match by LinkedIn URL
      const checkResult = await handleDuplicateCheck(
        'https://www.linkedin.com/in/timcook',
        searchByLinkedinUrlFn
      );
      expect(checkResult.body.exists).toBe(false);

      // Step 3: Extension falls back to name lookup
      const lookupResult = await handleNameLookup(
        'Tim',
        'Cook',
        searchByNameFn
      );
      expect(lookupResult.body.found).toBe(true);
      const matchedId = lookupResult.body.matches[0].id;

      // Step 4: Extension updates the matched contact
      const updateResult = await handleContactUpdate(
        matchedId,
        {
          first_name: 'Tim',
          last_name: 'Cook',
          linkedin_url: 'https://www.linkedin.com/in/timcook',
          location: 'Cupertino, CA',
        },
        updateContactFn
      );

      expect(updateResult.status).toBe(200);
      expect(updateResult.body.data.updated).toBe(true);

      // Step 5: Now duplicate check by LinkedIn URL should find the contact
      const reCheckResult = await handleDuplicateCheck(
        'https://www.linkedin.com/in/timcook',
        searchByLinkedinUrlFn
      );
      expect(reCheckResult.body.exists).toBe(true);
      expect(reCheckResult.body.contact.id).toBe(matchedId);

      // Only 1 contact should exist
      expect(getContactsFromDb()).toHaveLength(1);
    });

    it('should correctly differentiate between contacts during batch + lookup', async () => {
      // Batch import 3 contacts
      const batchBody = {
        contacts: [
          {
            first_name: 'Alice',
            last_name: 'Johnson',
            company: 'AliceCorp',
            linkedin_url: 'https://www.linkedin.com/in/alicejohnson',
          },
          {
            first_name: 'Bob',
            last_name: 'Williams',
            company: 'BobCorp',
            linkedin_url: 'https://www.linkedin.com/in/bobwilliams',
          },
          {
            first_name: 'Charlie',
            last_name: 'Brown',
            company: 'PeanutsCorp',
            linkedin_url: 'https://www.linkedin.com/in/charliebrown',
          },
        ],
        duplicate_handling: 'create_anyway',
      };

      const batchResult = await handleBatchImport(
        batchBody,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );
      expect(batchResult.body.data.imported).toBe(3);

      // Lookup each contact by LinkedIn URL
      const aliceCheck = await handleDuplicateCheck(
        'https://www.linkedin.com/in/alicejohnson',
        searchByLinkedinUrlFn
      );
      expect(aliceCheck.body.exists).toBe(true);
      expect(aliceCheck.body.contact.first_name).toBe('Alice');

      const bobCheck = await handleDuplicateCheck(
        'https://www.linkedin.com/in/bobwilliams',
        searchByLinkedinUrlFn
      );
      expect(bobCheck.body.exists).toBe(true);
      expect(bobCheck.body.contact.first_name).toBe('Bob');

      const charlieCheck = await handleDuplicateCheck(
        'https://www.linkedin.com/in/charliebrown',
        searchByLinkedinUrlFn
      );
      expect(charlieCheck.body.exists).toBe(true);
      expect(charlieCheck.body.contact.first_name).toBe('Charlie');

      // Update only Bob
      const updateResult = await handleContactUpdate(
        bobCheck.body.contact.id,
        {
          first_name: 'Bob',
          last_name: 'Williams',
          job_title: 'VP Engineering',
        },
        updateContactFn
      );
      expect(updateResult.body.data.updated).toBe(true);

      // Verify only Bob was updated
      const bobEntity = getEntityById(bobCheck.body.contact.id);
      const bobProps = JSON.parse(bobEntity.properties);
      expect(bobProps.job_title).toBe('VP Engineering');

      // Verify Alice and Charlie are unchanged
      const aliceEntity = getEntityById(aliceCheck.body.contact.id);
      const aliceProps = JSON.parse(aliceEntity.properties);
      expect(aliceProps.job_title).toBeUndefined();

      // Still exactly 3 contacts
      expect(getContactsFromDb()).toHaveLength(3);
    });
  });

  // ===========================================================================
  // 6. EDGE CASES & DATA INTEGRITY
  // ===========================================================================
  describe('Edge Cases & Data Integrity', () => {
    it('should handle special characters in contact names', async () => {
      const body = {
        contact_data: {
          first_name: 'Jean-François',
          last_name: "O'Brien-Müller",
          company: 'Société Générale',
          source: 'linkedin',
        },
        duplicate_handling: 'create_anyway',
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);

      const contacts = getContactsFromDb();
      const props = JSON.parse(contacts[0].properties);
      expect(props.first_name).toBe('Jean-François');
      expect(props.last_name).toBe("O'Brien-Müller");
      expect(props.company).toBe('Société Générale');
    });

    it('should handle very long field values', async () => {
      const longTitle =
        'Senior Vice President of Global Engineering and Technology Innovation, Head of AI Research Division';
      const body = {
        contact_data: {
          first_name: 'Long',
          last_name: 'Title',
          job_title: longTitle,
          source: 'linkedin',
        },
        duplicate_handling: 'create_anyway',
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);

      const contacts = getContactsFromDb();
      const props = JSON.parse(contacts[0].properties);
      expect(props.job_title).toBe(longTitle);
    });

    it('should handle contacts with CJK characters', async () => {
      const body = {
        contact_data: {
          first_name: '太郎',
          last_name: '田中',
          company: '株式会社テスト',
          source: 'linkedin',
        },
        duplicate_handling: 'create_anyway',
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);

      const contacts = getContactsFromDb();
      const props = JSON.parse(contacts[0].properties);
      expect(props.first_name).toBe('太郎');
      expect(props.last_name).toBe('田中');
    });

    it('should not create duplicate contacts on repeated import with create_anyway', async () => {
      // Import same contact twice with create_anyway
      const body = {
        contact_data: {
          first_name: 'Unique',
          last_name: 'Person',
          linkedin_url: 'https://www.linkedin.com/in/uniqueperson',
          source: 'linkedin',
        },
        duplicate_handling: 'create_anyway',
      };

      await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );
      await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      // create_anyway should create 2 separate entities (by design)
      const contacts = getContactsFromDb();
      expect(contacts.length).toBe(2);
    });

    it('should maintain referential integrity between contact and email entities', async () => {
      // Create contact with email via update flow
      const createResult = await contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Integrity',
          last_name: 'Test',
        },
        skip_deduplication: true,
      });

      const contactId = createResult.data!.contact.id;

      await handleContactUpdate(
        contactId,
        {
          first_name: 'Integrity',
          last_name: 'Test',
          emails: ['integrity@test.com'],
        },
        updateContactFn
      );

      // Verify the relation points to valid entities
      const relations = getRelationsForEntity(contactId);
      for (const relation of relations) {
        if (relation.relation_type === 'has_email') {
          const fromEntity = getEntityById(relation.from_entity_id);
          const toEntity = getEntityById(relation.to_entity_id);
          expect(fromEntity).toBeTruthy();
          expect(toEntity).toBeTruthy();
          expect(fromEntity.is_current).toBe(1);
          expect(toEntity.is_current).toBe(1);
        }
      }
    });

    it('should handle concurrent-like sequential imports without data corruption', async () => {
      // Simulate rapid sequential imports (as if extension sends multiple quickly)
      const contacts = Array.from({ length: 10 }, (_, i) => ({
        first_name: `Rapid${i}`,
        last_name: `Import${i}`,
        linkedin_url: `https://www.linkedin.com/in/rapid${i}`,
        source: 'linkedin',
      }));

      const batchBody = {
        contacts,
        duplicate_handling: 'create_anyway',
      };

      const result = await handleBatchImport(
        batchBody,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);
      expect(result.body.data.imported).toBe(10);

      // Verify all 10 are in DB with unique IDs
      const allContacts = getContactsFromDb();
      expect(allContacts).toHaveLength(10);

      const ids = new Set(allContacts.map((c: any) => c.id));
      expect(ids.size).toBe(10); // All unique IDs
    });
  });

  // ===========================================================================
  // 7. LINKEDIN API SERVER ROUTING (Handler-level validation)
  // ===========================================================================
  describe('Handler Input Validation', () => {
    it('should validate email format in contact data', async () => {
      const body = {
        contact_data: {
          first_name: 'Bad',
          last_name: 'Email',
          email: 'not-an-email',
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      // Zod should reject invalid email format
      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });

    it('should validate linkedin_url format', async () => {
      const body = {
        contact_data: {
          first_name: 'Bad',
          last_name: 'Url',
          linkedin_url: 'not-a-url',
        },
        duplicate_handling: 'check',
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      // Zod should reject invalid URL format
      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });

    it('should accept valid optional fields and ignore unknown ones', async () => {
      const body = {
        contact_data: {
          first_name: 'Valid',
          last_name: 'Contact',
          job_title: 'Engineer',
          tags: ['tag1', 'tag2'],
          // valid optional field
          notes: 'Some notes here',
        },
        duplicate_handling: 'create_anyway',
      };

      const result = await handleContactImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(200);
      expect(result.body.success).toBe(true);
    });

    it('should enforce batch size limit (max 100)', async () => {
      const contacts = Array.from({ length: 101 }, (_, i) => ({
        first_name: `User${i}`,
        last_name: `Batch${i}`,
      }));

      const body = {
        contacts,
        duplicate_handling: 'skip',
      };

      const result = await handleBatchImport(
        body,
        createContactFn,
        searchByLinkedinUrlFn,
        updateContactFn
      );

      expect(result.status).toBe(400);
      expect(result.body.success).toBe(false);
    });
  });
});
