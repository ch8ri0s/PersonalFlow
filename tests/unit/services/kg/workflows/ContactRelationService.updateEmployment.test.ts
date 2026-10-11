/**
 * ContactRelationService.updateWorksAtRelation Tests
 * Story 1.8: Record Employment History with Dates
 *
 * Tests for:
 * - AC #2: Edit existing works_at relationship dates and job title
 * - AC #3: Setting end_date automatically sets is_current to false
 */
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  vi,
} from 'vitest';
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';
import { ContactRelationService } from '../../../../../src/services/kg/workflows/ContactRelationService';
import { EntityServiceFacade as EntityService } from '../../../../../src/services/kg/EntityServiceFacade';
import {
  EntityCRUDFacade,
  EntityCreateService,
  EntityReadService,
  EntityUpdateService,
  EntityLifecycleService,
} from '../../../../../src/services/kg/crud';
import { EntityBatchService } from '../../../../../src/services/kg/batch/EntityBatchService';
import { EntityQueryBuilder } from '../../../../../src/services/kg/query/EntityQueryBuilder';
import { EntityCacheService } from '../../../../../src/services/kg/cache/EntityCacheService';
import { ContactListService } from '../../../../../src/services/kg/contacts/ContactListService';
import { EntityValidationService } from '../../../../../src/services/kg/validation/EntityValidationService';
import { RelationshipServiceFacade as RelationshipService } from '../../../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../../../src/services/kg/SearchServiceFacade';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import { EntityRepository } from '../../../../../src/repositories/EntityRepository';
import { createTransactionEnabledDatabaseWrapper } from '../../../../helpers/facade-factory';
import { KG_SCHEMA } from '../../../../setup/testSchema';
import type { DatabaseService } from '../../../../../src/types/services';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';

describe.sequential('ContactRelationService - updateWorksAtRelation', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let contactRelationService: ContactRelationService;

  // Helper to initialize a fresh database and services
  async function setupDatabase() {
    db = new Database(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    db.exec(KG_SCHEMA);
    db.pragma('journal_mode = DELETE');
    db.pragma('synchronous = OFF');

    // Create DatabaseService wrapper with nested transaction support
    // Uses shared helper from facade-factory to avoid code duplication
    dbService = createTransactionEnabledDatabaseWrapper(db) as DatabaseService;
  }

  // Helper to initialize services
  async function setupServices() {
    // Initialize Entity sub-services (order matters)
    const entityValidation = new EntityValidationService(dbService);
    const entityCache = new EntityCacheService(dbService);
    const transactionManager = new TransactionManager(dbService);

    // Create specialized CRUD services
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

    // Create CRUD facade with all specialized services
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

    // Initialize EntityServiceFacade with all sub-services
    entityService = new EntityService(
      dbService,
      entityCRUD,
      entityBatch,
      entityQuery,
      entityCache,
      contactList,
      entityValidation,
      { entityRepository: new EntityRepository(dbService) }
    );
    await entityService.initialize();

    relationshipService = new RelationshipService(dbService);
    await relationshipService.initialize();

    searchService = new SearchService(dbService);
    await searchService.initialize();

    contactRelationService = new ContactRelationService(
      dbService,
      entityService,
      relationshipService,
      searchService
    );
    await contactRelationService.initialize();
  }

  // Helper to create a contact entity
  async function createContact(
    firstName: string,
    lastName: string
  ): Promise<Entity> {
    const result = await entityService.createEntity({
      type: 'Contact',
      data: { first_name: firstName, last_name: lastName },
    });
    if (!result.success || !result.data) {
      throw new Error(`Failed to create contact: ${result.error}`);
    }
    return result.data;
  }

  // Helper to create a company entity
  async function createCompany(name: string): Promise<Entity> {
    const result = await entityService.createEntity({
      type: 'Company',
      data: { name },
    });
    if (!result.success || !result.data) {
      throw new Error(`Failed to create company: ${result.error}`);
    }
    return result.data;
  }

  beforeAll(async () => {
    await setupDatabase();
    await setupServices();
  });

  afterAll(() => {
    if (db) {
      db.close();
    }
  });

  beforeEach(async () => {
    // Clear all data between tests
    db.exec('DELETE FROM relations');
    db.exec('DELETE FROM observations');
    db.exec('DELETE FROM entities');
  });

  describe('Basic update functionality', () => {
    it('should update job title on existing works_at relation', async () => {
      // Arrange
      const contact = await createContact('John', 'Doe');
      const company = await createCompany('Acme Corp');
      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        company,
        { jobTitle: 'Engineer' }
      );
      expect(relation).not.toBeNull();

      // Act
      const result = await contactRelationService.updateWorksAtRelation(
        relation!.id,
        { jobTitle: 'Senior Engineer' }
      );

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.properties?.title).toBe('Senior Engineer');
    });

    it('should update start_date on existing works_at relation', async () => {
      // Arrange
      const contact = await createContact('Jane', 'Smith');
      const company = await createCompany('Tech Inc');
      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        company,
        { jobTitle: 'Manager' }
      );
      expect(relation).not.toBeNull();

      // Act
      const newStartDate = '2023-01-15T00:00:00.000Z';
      const result = await contactRelationService.updateWorksAtRelation(
        relation!.id,
        { startDate: newStartDate }
      );

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.properties?.start_date).toBe(newStartDate);
    });

    it('should preserve existing properties when updating only one field', async () => {
      // Arrange
      const contact = await createContact('Bob', 'Wilson');
      const company = await createCompany('Big Corp');
      const startDate = '2022-06-01T00:00:00.000Z';
      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        company,
        { jobTitle: 'Developer', startDate }
      );
      expect(relation).not.toBeNull();

      // Act - Update only job title
      const result = await contactRelationService.updateWorksAtRelation(
        relation!.id,
        { jobTitle: 'Senior Developer' }
      );

      // Assert - start_date should be preserved
      expect(result.success).toBe(true);
      expect(result.data?.properties?.title).toBe('Senior Developer');
      expect(result.data?.properties?.start_date).toBe(startDate);
      expect(result.data?.properties?.is_current).toBe(true);
    });
  });

  describe('AC #3: Automatic is_current=false when end_date is set', () => {
    it('should set is_current to false when end_date is provided', async () => {
      // Arrange
      const contact = await createContact('Alice', 'Brown');
      const company = await createCompany('Old Corp');
      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        company,
        { jobTitle: 'Analyst' }
      );
      expect(relation).not.toBeNull();
      expect(relation!.properties?.is_current).toBe(true);

      // Act
      const endDate = '2024-12-31T00:00:00.000Z';
      const result = await contactRelationService.updateWorksAtRelation(
        relation!.id,
        { endDate }
      );

      // Assert - AC #3
      expect(result.success).toBe(true);
      expect(result.data?.properties?.end_date).toBe(endDate);
      expect(result.data?.properties?.is_current).toBe(false);
    });

    it('should keep is_current true when explicitly set even with end_date', async () => {
      // Arrange
      const contact = await createContact('Charlie', 'Davis');
      const company = await createCompany('Edge Case Corp');
      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        company,
        { jobTitle: 'Tester' }
      );
      expect(relation).not.toBeNull();

      // Act - Explicitly set isCurrent=true with end_date
      const result = await contactRelationService.updateWorksAtRelation(
        relation!.id,
        { endDate: '2025-01-01T00:00:00.000Z', isCurrent: true }
      );

      // Assert - isCurrent should remain true, end_date should be cleared
      expect(result.success).toBe(true);
      expect(result.data?.properties?.is_current).toBe(true);
      expect(result.data?.properties?.end_date).toBeUndefined();
    });

    it('should clear end_date when setting is_current to true', async () => {
      // Arrange - Create a current employment first
      const contact = await createContact('Diana', 'Evans');
      const company = await createCompany('Past Corp');

      // Create as current first
      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        company,
        { jobTitle: 'Employee', startDate: '2022-01-01T00:00:00.000Z' }
      );
      expect(relation).not.toBeNull();
      expect(relation!.properties?.is_current).toBe(true);

      // Set end_date via update (this sets is_current to false)
      const updateResult = await contactRelationService.updateWorksAtRelation(
        relation!.id,
        { endDate: '2023-12-31T00:00:00.000Z' }
      );
      expect(updateResult.success).toBe(true);
      expect(updateResult.data?.properties?.is_current).toBe(false);
      expect(updateResult.data?.properties?.end_date).toBeDefined();

      // Act - Set back to current
      const result = await contactRelationService.updateWorksAtRelation(
        relation!.id,
        { isCurrent: true }
      );

      // Assert - end_date should be cleared
      expect(result.success).toBe(true);
      expect(result.data?.properties?.is_current).toBe(true);
      expect(result.data?.properties?.end_date).toBeUndefined();
    });
  });

  describe('Date validation', () => {
    it('should reject end_date before start_date', async () => {
      // Arrange
      const contact = await createContact('Eve', 'Foster');
      const company = await createCompany('Valid Corp');
      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        company,
        { jobTitle: 'Worker', startDate: '2024-06-01T00:00:00.000Z' }
      );
      expect(relation).not.toBeNull();

      // Act - Try to set end_date before start_date
      const result = await contactRelationService.updateWorksAtRelation(
        relation!.id,
        {
          startDate: '2024-06-01T00:00:00.000Z',
          endDate: '2024-01-01T00:00:00.000Z',
        }
      );

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toContain('End date must be after start date');
    });

    it('should accept valid date range', async () => {
      // Arrange
      const contact = await createContact('Frank', 'Green');
      const company = await createCompany('Date Corp');
      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        company,
        { jobTitle: 'Contractor' }
      );
      expect(relation).not.toBeNull();

      // Act
      const result = await contactRelationService.updateWorksAtRelation(
        relation!.id,
        {
          startDate: '2024-01-01T00:00:00.000Z',
          endDate: '2024-12-31T00:00:00.000Z',
        }
      );

      // Assert
      expect(result.success).toBe(true);
      expect(result.data?.properties?.start_date).toBe(
        '2024-01-01T00:00:00.000Z'
      );
      expect(result.data?.properties?.end_date).toBe(
        '2024-12-31T00:00:00.000Z'
      );
    });
  });

  describe('Error handling', () => {
    it('should return error for non-existent relation', async () => {
      // Act
      const result = await contactRelationService.updateWorksAtRelation(
        'non-existent-relation-id',
        { jobTitle: 'Ghost' }
      );

      // Assert
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });
});
