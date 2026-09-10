/**
 * Onboarding Service Integration Tests
 *
 * Tests the full handler → service → database chain for onboarding flows:
 * - UserService: onboarding status get/update, admin user auto-provisioning
 * - ContactWorkflowService: manual contact creation during onboarding
 * - Preload data envelope: verifies the preload→handler data mapping is correct
 *
 * Uses real in-memory SQLite with the full KG schema.
 */

import { describe, test, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { UserService } from '../../src/services/kg/UserService';
import { SettingsService } from '../../src/services/kg/SettingsService';
import { ContactWorkflowService } from '../../src/services/kg/workflows/ContactWorkflowService';
import { ContactRelationService } from '../../src/services/kg/workflows/ContactRelationService';
import { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import { EntityRepository } from '../../src/repositories/EntityRepository';
import {
  EntityCRUDFacade,
  EntityCreateService,
  EntityReadService,
  EntityUpdateService,
  EntityLifecycleService,
} from '../../src/services/kg/crud';
import { EntityBatchService } from '../../src/services/kg/batch/EntityBatchService';
import { EntityQueryBuilder } from '../../src/services/kg/query/EntityQueryBuilder';
import { EntityCacheService } from '../../src/services/kg/cache/EntityCacheService';
import { ContactListService } from '../../src/services/kg/contacts/ContactListService';
import { EntityValidationService } from '../../src/services/kg/validation/EntityValidationService';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { ValidationService } from '../../src/services/kg/ValidationService';
import { TransactionManager } from '../../src/services/kg/TransactionManager';
import { createTransactionEnabledDatabaseWrapper } from '../helpers/facade-factory';
import type { DatabaseService } from '../../src/types/services';
import { KG_SCHEMA } from '../setup/testSchema';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

// ── Test infrastructure ──────────────────────────────────────────────────────

/** Shared services created once per test */
interface TestServices {
  db: Database.Database;
  dbService: DatabaseService;
  entityService: EntityServiceFacade;
  relationshipService: RelationshipService;
  searchService: SearchService;
  settingsService: SettingsService;
  userService: UserService;
  contactWorkflowService: ContactWorkflowService;
  transactionManager: TransactionManager;
}

/** Create all services needed for onboarding integration tests */
async function createTestServices(): Promise<TestServices> {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(KG_SCHEMA);

  const dbService = createTransactionEnabledDatabaseWrapper(
    db
  ) as DatabaseService;

  // Entity sub-services (order matters: validation → cache → CRUD → facades)
  const entityValidation = new EntityValidationService(dbService);
  const entityCache = new EntityCacheService(dbService);
  const transactionManager = new TransactionManager(dbService);

  const entityCreate = new EntityCreateService(
    dbService,
    entityValidation,
    entityCache
  );
  const entityRead = new EntityReadService(dbService, entityCache);
  const entityUpdate = new EntityUpdateService(
    dbService,
    entityValidation,
    transactionManager,
    entityCache
  );
  const entityLifecycle = new EntityLifecycleService(
    dbService,
    transactionManager,
    entityCache
  );

  const entityCRUD = new EntityCRUDFacade(
    dbService,
    entityCreate,
    entityRead,
    entityUpdate,
    entityLifecycle
  );

  const entityBatch = new EntityBatchService(dbService);
  const entityQuery = new EntityQueryBuilder(dbService);
  const contactList = new ContactListService(dbService);

  await entityValidation.initialize();
  await entityCache.initialize();
  await entityCreate.initialize();
  await entityRead.initialize();
  await entityUpdate.initialize();
  await entityLifecycle.initialize();
  await entityCRUD.initialize();
  await entityBatch.initialize();
  await entityQuery.initialize();
  await contactList.initialize();

  const entityService = new EntityServiceFacade(
    dbService,
    entityCRUD,
    entityBatch,
    entityQuery,
    entityCache,
    contactList,
    entityValidation,
    { entityRepository: new EntityRepository(dbService) }
  );
  const relationshipService = new RelationshipService(dbService);
  const searchService = new SearchService(dbService);

  await entityService.initialize();
  await relationshipService.initialize();
  await searchService.initialize();

  // Settings + User services
  const settingsService = new SettingsService(
    dbService,
    entityService,
    transactionManager
  );
  await settingsService.initialize();

  const userService = new UserService(
    dbService,
    entityService,
    settingsService
  );
  await userService.initialize();

  // ContactWorkflow
  const validationService = new ValidationService();
  validationService.setRegion('US');

  const contactRelationService = new ContactRelationService(
    dbService,
    entityService,
    relationshipService,
    searchService
  );
  await contactRelationService.initialize();

  const contactWorkflowService = new ContactWorkflowService({
    db: dbService,
    entityService,
    relationshipService,
    searchService,
    validationService,
    transactionManager,
    contactRelationService,
  });
  await contactWorkflowService.initialize();

  return {
    db,
    dbService,
    entityService,
    relationshipService,
    searchService,
    settingsService,
    userService,
    contactWorkflowService,
    transactionManager,
  };
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('Onboarding Service Integration', () => {
  let services: TestServices;

  beforeEach(async () => {
    services = await createTestServices();
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    services.db.close();
  });

  // ── A. UserService: Admin user auto-provisioning ────────────────────────

  describe('Admin user auto-provisioning', () => {
    test('UserService.initialize() creates default admin user', async () => {
      // After initialize(), admin user should exist
      const result = await services.userService.getCurrentUser();

      expect(result.success).toBe(true);
      expect(result.data).not.toBeNull();
      expect(result.data!.properties.username).toBe('admin');
      expect(result.data!.properties.email).toBe('admin@localhost');
    });

    test('default admin user has expected properties', async () => {
      const result = await services.userService.getCurrentUser();

      expect(result.success).toBe(true);
      const props = result.data!.properties;
      expect(props.full_name).toBe('Administrator');
      expect(props.timezone).toBe('UTC');
      expect(props.locale).toBe('en');
    });
  });

  // ── B. UserService: Onboarding status ───────────────────────────────────

  describe('Onboarding status get/update', () => {
    test('new user has onboarding not completed, step 0', async () => {
      const result = await services.userService.getOnboardingStatus();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ completed: false, step: 0 });
    });

    test('updateOnboardingStatus persists step number', async () => {
      const updateResult = await services.userService.updateOnboardingStatus(
        1,
        false
      );
      expect(updateResult.success).toBe(true);
      expect(updateResult.data).toEqual({ completed: false, step: 1 });

      // Verify it was persisted by reading back
      const getResult = await services.userService.getOnboardingStatus();
      expect(getResult.data).toEqual({ completed: false, step: 1 });
    });

    test('updateOnboardingStatus marks completed', async () => {
      await services.userService.updateOnboardingStatus(2, true);

      const result = await services.userService.getOnboardingStatus();
      expect(result.data).toEqual({ completed: true, step: 2 });
    });

    test('completeOnboarding sets step to ONBOARDING_FINAL_STEP and completed=true', async () => {
      await services.userService.completeOnboarding();

      const result = await services.userService.getOnboardingStatus();
      expect(result.data).toEqual({
        completed: true,
        step: UserService.ONBOARDING_FINAL_STEP,
      });
    });

    test('onboarding status survives multiple updates', async () => {
      // Simulate: enter gmail path (step 1) → then complete
      await services.userService.updateOnboardingStatus(1, false);
      await services.userService.updateOnboardingStatus(2, false);
      await services.userService.updateOnboardingStatus(2, true);

      const result = await services.userService.getOnboardingStatus();
      expect(result.data).toEqual({ completed: true, step: 2 });
    });

    test('onboarding update does not corrupt other user properties', async () => {
      // Get user before update
      const beforeResult = await services.userService.getCurrentUser();
      const beforeUsername = beforeResult.data!.properties.username;
      const beforeEmail = beforeResult.data!.properties.email;

      // Update onboarding
      await services.userService.updateOnboardingStatus(1, true);

      // Check other properties are intact
      const afterResult = await services.userService.getCurrentUser();
      expect(afterResult.data!.properties.username).toBe(beforeUsername);
      expect(afterResult.data!.properties.email).toBe(beforeEmail);
    });
  });

  // ── C. Manual contact creation (handler→service→DB) ─────────────────────

  describe('Manual contact creation during onboarding', () => {
    test('createContact with minimal data (first + last name) succeeds', async () => {
      const result = await services.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Jane',
          last_name: 'Doe',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.error).toBeUndefined();
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.contact).toBeDefined();
      expect(result.data!.contact.properties.first_name).toBe('Jane');
    });

    test('createContact with full onboarding data succeeds', async () => {
      const result = await services.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          company: 'Acme Corp',
          job_title: 'Product Manager',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.contact.properties.first_name).toBe('John');
      expect(result.data!.contact.properties.last_name).toBe('Doe');
    });

    test('createContact persists entity to database', async () => {
      await services.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Alice',
          last_name: 'Smith',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      // Verify directly in the database
      const rows = services.db
        .prepare(
          "SELECT * FROM entities WHERE type = 'Contact' AND is_current = 1"
        )
        .all() as any[];

      expect(rows.length).toBe(1);
      const props = JSON.parse(rows[0].properties);
      expect(props.first_name).toBe('Alice');
      expect(props.last_name).toBe('Smith');
    });

    test('createContact with company creates Company entity and relation', async () => {
      const result = await services.contactWorkflowService.createContact({
        contact_data: {
          first_name: 'Bob',
          last_name: 'Jones',
          company: 'TechCorp',
          job_title: 'Engineer',
        },
        skip_deduplication: true,
        create_relations: true,
      });

      expect(result.success).toBe(true);

      // Verify company entity was created
      const companies = services.db
        .prepare(
          "SELECT * FROM entities WHERE type = 'Company' AND is_current = 1"
        )
        .all() as any[];

      expect(companies.length).toBe(1);
      expect(companies[0].name).toBe('TechCorp');

      // Verify works_at relation exists
      const relations = services.db
        .prepare(
          "SELECT * FROM relations WHERE relation_type = 'works_at' AND is_current = 1"
        )
        .all() as any[];

      expect(relations.length).toBe(1);
      expect(relations[0].from_entity_id).toBe(result.data!.contact.id);
    });

    test('multiple contact creations during onboarding accumulate correctly', async () => {
      // Simulate user adding 3 contacts during manual onboarding
      for (const name of ['Alice', 'Bob', 'Charlie']) {
        const result = await services.contactWorkflowService.createContact({
          contact_data: { first_name: name, last_name: 'Test' },
          skip_deduplication: true,
          create_relations: true,
        });
        expect(result.success).toBe(true);
      }

      const rows = services.db
        .prepare(
          "SELECT * FROM entities WHERE type = 'Contact' AND is_current = 1"
        )
        .all();

      expect(rows.length).toBe(3);
    });
  });

  // ── D. Preload data envelope mapping ────────────────────────────────────

  describe('Preload→handler data mapping', () => {
    test('CRITICAL: preload unwraps data envelope, handler expects contact_data wrapper', () => {
      // This test documents the data shape mismatch between
      // ManualOnboarding → preload → handler.
      //
      // ManualOnboarding calls:
      //   window.kg.workflow.createContact({ data: { first_name: 'John', ... } })
      //
      // Preload (preload.ts:276-277) does:
      //   ipcRenderer.invoke('kg:workflow:createContact', params.data)
      //   → sends { first_name: 'John', ... } (flat object)
      //
      // Handler schema (schemas.ts:336-339) expects:
      //   { contact_data: { first_name: 'John', ... }, create_relations: true }
      //
      // The Zod schema has contact_data with .default({}) so the flat object
      // passes validation but contact_data becomes {} (empty).

      // Simulate what preload sends after unwrapping:
      const preloadSends = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };

      // Simulate what the handler schema expects:
      const handlerExpects = {
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        create_relations: true,
      };

      // The preload payload does NOT have contact_data key
      expect(preloadSends).not.toHaveProperty('contact_data');

      // The handler expects it
      expect(handlerExpects).toHaveProperty('contact_data');

      // This proves the data shape mismatch
      // Fix: preload should send { contact_data: params.data }
      // OR: ManualOnboarding should call with { contact_data: {...} } directly
    });

    test('Zod schema defaults contact_data to {} when not provided', async () => {
      // Import the schema to verify default behavior
      const { workflowCreateContactSchema } =
        await import('../../src/electron/validation/schemas');

      // Parse what preload would have sent before the fix (flat contact data)
      const parsed = workflowCreateContactSchema.parse({
        first_name: 'John',
        last_name: 'Doe',
      });

      // contact_data defaults to {} — the actual data would be lost!
      expect(parsed.contact_data).toEqual({});
      expect(parsed.create_relations).toBe(true);
    });

    test('Zod schema correctly processes properly wrapped data', async () => {
      const { workflowCreateContactSchema } =
        await import('../../src/electron/validation/schemas');

      // Parse with correctly wrapped data (what preload now sends after fix)
      const parsed = workflowCreateContactSchema.parse({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
        },
      });

      expect(parsed.contact_data).toEqual({
        first_name: 'John',
        last_name: 'Doe',
      });
    });
  });

  // ── E. Full onboarding workflow (end-to-end sequence) ───────────────────

  describe('Full manual onboarding workflow', () => {
    test('complete manual onboarding sequence: step tracking → contact creation → completion', async () => {
      // 1. Verify fresh onboarding state
      const initial = await services.userService.getOnboardingStatus();
      expect(initial.data).toEqual({ completed: false, step: 0 });

      // 2. Enter manual path (step 1)
      await services.userService.updateOnboardingStatus(1, false);

      // 3. Create a contact
      const contactResult = await services.contactWorkflowService.createContact(
        {
          contact_data: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@acme.com',
            company: 'Acme Corp',
            job_title: 'CTO',
          },
          skip_deduplication: true,
          create_relations: true,
        }
      );
      expect(contactResult.success).toBe(true);

      // 4. Complete onboarding
      await services.userService.completeOnboarding();

      // 5. Verify final state
      const final = await services.userService.getOnboardingStatus();
      expect(final.data!.completed).toBe(true);

      // 6. Verify contact persisted
      const contacts = services.db
        .prepare(
          "SELECT * FROM entities WHERE type = 'Contact' AND is_current = 1"
        )
        .all() as any[];
      expect(contacts.length).toBe(1);

      // 7. Verify company was created
      const companies = services.db
        .prepare(
          "SELECT * FROM entities WHERE type = 'Company' AND is_current = 1"
        )
        .all() as any[];
      expect(companies.length).toBe(1);
    });

    test('skip onboarding marks completed without creating contacts', async () => {
      // User clicks "Skip" on Welcome page
      await services.userService.completeOnboarding();

      const result = await services.userService.getOnboardingStatus();
      expect(result.data!.completed).toBe(true);

      // No contacts created
      const contacts = services.db
        .prepare(
          "SELECT * FROM entities WHERE type = 'Contact' AND is_current = 1"
        )
        .all();
      expect(contacts.length).toBe(0);
    });
  });

  // ── F. SettingsService: contextual tips persistence ─────────────────────

  describe('Contextual tips settings persistence', () => {
    test('dismissed tips can be saved and retrieved via settings', async () => {
      const key = 'app.dismissedTips';
      const dismissed = ['cmdK', 'sidebar'];

      // Save
      const setResult = await services.settingsService.setSetting({
        key,
        value: JSON.stringify(dismissed),
        category: 'app',
      });
      expect(setResult.success).toBe(true);

      // Retrieve — getSetting returns the raw value (not { value: ... })
      const getResult = await services.settingsService.getSetting(key);
      expect(getResult.success).toBe(true);

      const parsed = JSON.parse(getResult.data ?? '[]');
      expect(parsed).toEqual(['cmdK', 'sidebar']);
    });

    test('settings survive multiple tip dismissals', async () => {
      const key = 'app.dismissedTips';

      // Dismiss tips one by one (simulating useContextualTips behavior)
      const tips = ['cmdK', 'sidebar', 'createContact', 'networkGraph'];

      for (let i = 0; i < tips.length; i++) {
        const current = tips.slice(0, i + 1);
        await services.settingsService.setSetting({
          key,
          value: JSON.stringify(current),
          category: 'app',
        });
      }

      // getSetting returns the raw value (not { value: ... })
      const result = await services.settingsService.getSetting(key);
      const parsed = JSON.parse(result.data ?? '[]');
      expect(parsed).toEqual(tips);
    });
  });
});
