/**
 * ContactRelationService Company Relationship Tests
 * Story 1.6: Link Contact to Company
 *
 * Tests for works_at relationship creation including:
 * - is_current flag defaulting to true
 * - Company transition (previous company becomes former)
 * - Relationship properties (title, start_date, end_date)
 *
 * Uses real SQLite database (`:memory:`) for authentic integration testing.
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
import { EntityCRUDService } from '../../../../../src/services/kg/crud/EntityCRUDService';
import { EntityBatchService } from '../../../../../src/services/kg/batch/EntityBatchService';
import { EntityQueryBuilder } from '../../../../../src/services/kg/query/EntityQueryBuilder';
import { EntityCacheService } from '../../../../../src/services/kg/cache/EntityCacheService';
import { ContactListService } from '../../../../../src/services/kg/contacts/ContactListService';
import { EntityValidationService } from '../../../../../src/services/kg/validation/EntityValidationService';
import { RelationshipServiceFacade as RelationshipService } from '../../../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../../../src/services/kg/SearchServiceFacade';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import { KG_SCHEMA } from '../../../../setup/testSchema';
import type { DatabaseService } from '../../../../../src/types/services';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';

describe.sequential('ContactRelationService - Company Relationships', () => {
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

    let transactionDepth = 0;
    const savepoints: string[] = [];

    dbService = {
      db,
      get: (sql: string, params?: any[]) => db.prepare(sql).get(params),
      all: (sql: string, params?: any[]) => db.prepare(sql).all(params),
      run: (sql: string, params?: any[]) => {
        const stmt = db.prepare(sql);
        const info = stmt.run(params);
        return Promise.resolve({
          changes: info.changes,
          lastID: info.lastInsertRowid,
        });
      },
      prepare: (sql: string) => db.prepare(sql),
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      beginTransaction: () => {
        if (transactionDepth === 0) {
          db.prepare('BEGIN IMMEDIATE').run();
        } else {
          const savepoint = `sp_${Date.now()}_${transactionDepth}`;
          db.prepare(`SAVEPOINT ${savepoint}`).run();
          savepoints.push(savepoint);
        }
        transactionDepth++;
      },
      commit: () => {
        if (transactionDepth === 0) return;
        transactionDepth--;
        if (transactionDepth === 0) {
          db.prepare('COMMIT').run();
          savepoints.length = 0;
        } else {
          const savepoint = savepoints.pop();
          if (savepoint) {
            db.prepare(`RELEASE SAVEPOINT ${savepoint}`).run();
          }
        }
      },
      rollback: () => {
        if (transactionDepth === 0) return;
        transactionDepth--;
        if (transactionDepth === 0) {
          db.prepare('ROLLBACK').run();
          savepoints.length = 0;
        } else {
          const savepoint = savepoints.pop();
          if (savepoint) {
            db.prepare(`ROLLBACK TO SAVEPOINT ${savepoint}`).run();
            db.prepare(`RELEASE SAVEPOINT ${savepoint}`).run();
          }
        }
      },
      withTransaction: (fn: () => any) => {
        dbService.beginTransaction();
        try {
          const result = fn();
          dbService.commit();
          return result;
        } catch (error) {
          dbService.rollback();
          throw error;
        }
      },
    } as any;
  }

  // Helper to initialize services
  async function setupServices() {
    // Initialize Entity sub-services (order matters)
    const entityValidation = new EntityValidationService(dbService);
    const entityCache = new EntityCacheService(dbService);
    const transactionManager = new TransactionManager(dbService);
    const entityCRUD = new EntityCRUDService(
      dbService,
      entityValidation,
      transactionManager,
      entityCache
    );
    const entityBatch = new EntityBatchService(dbService);
    const entityQuery = new EntityQueryBuilder(dbService);
    const contactList = new ContactListService(dbService);

    await entityValidation.initialize();
    await entityCache.initialize();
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
      entityValidation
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
    if (!result.data) throw new Error('Failed to create contact');
    return result.data;
  }

  // Helper to create a company entity
  async function createCompany(name: string): Promise<Entity> {
    const result = await entityService.createEntity({
      type: 'Company',
      data: { name },
    });
    if (!result.data) throw new Error('Failed to create company');
    return result.data;
  }

  // Helper to get works_at relations for a contact
  async function getWorksAtRelations(contactId: string) {
    const result = await relationshipService.queryRelations({
      from_entity_id: contactId,
      relation_type: 'works_at',
    });
    return result.data || [];
  }

  beforeAll(async () => {
    await setupDatabase();
    await setupServices();
  });

  afterAll(() => {
    db?.close();
  });

  beforeEach(async () => {
    // Clear all data between tests
    db.exec('DELETE FROM relations');
    db.exec('DELETE FROM observations');
    db.exec('DELETE FROM entities');
  });

  describe('createWorksAtRelation', () => {
    it('should create works_at relationship with is_current: true by default', async () => {
      // Arrange
      const contact = await createContact('John', 'Doe');
      const company = await createCompany('Acme Corp');

      // Act
      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        company,
        { jobTitle: 'Software Engineer' }
      );

      // Assert
      expect(relation).not.toBeNull();
      expect(relation?.relation_type).toBe('works_at');
      expect(relation?.properties?.is_current).toBe(true);
      expect(relation?.properties?.title).toBe('Software Engineer');
      expect(relation?.properties?.start_date).toBeDefined();
    });

    it('should include title, start_date, and is_current in relationship properties', async () => {
      // Arrange
      const contact = await createContact('Jane', 'Smith');
      const company = await createCompany('Tech Inc');
      const startDate = '2024-01-15T00:00:00.000Z';

      // Act
      const relation = await contactRelationService.createWorksAtRelation(
        contact,
        company,
        { jobTitle: 'Product Manager', startDate }
      );

      // Assert
      expect(relation).not.toBeNull();
      expect(relation?.properties).toMatchObject({
        is_current: true,
        title: 'Product Manager',
        start_date: startDate,
      });
    });

    it('should set previous works_at relation to is_current: false when adding new company', async () => {
      // Arrange
      const contact = await createContact('Bob', 'Wilson');
      const companyA = await createCompany('Company A');
      const companyB = await createCompany('Company B');

      // Create first works_at relationship (to Company A)
      const firstRelation = await contactRelationService.createWorksAtRelation(
        contact,
        companyA,
        { jobTitle: 'Developer' }
      );
      expect(firstRelation?.properties?.is_current).toBe(true);

      // Act - Create second works_at relationship (to Company B)
      const secondRelation = await contactRelationService.createWorksAtRelation(
        contact,
        companyB,
        { jobTitle: 'Senior Developer' }
      );

      // Assert - Second relation should be is_current: true
      expect(secondRelation?.properties?.is_current).toBe(true);

      // Assert - First relation should now be is_current: false
      const allRelations = await getWorksAtRelations(contact.id);
      const updatedFirstRelation = allRelations.find(
        (r) => r.to_entity_id === companyA.id
      );
      expect(updatedFirstRelation?.properties?.is_current).toBe(false);
      expect(updatedFirstRelation?.properties?.end_date).toBeDefined();
    });

    it('should set end_date on previous relation when transitioning to new company', async () => {
      // Arrange
      const contact = await createContact('Alice', 'Brown');
      const companyA = await createCompany('Old Corp');
      const companyB = await createCompany('New Corp');

      // Create first relationship
      await contactRelationService.createWorksAtRelation(contact, companyA, {
        jobTitle: 'Analyst',
      });

      // Record time before transition
      const beforeTransition = new Date().toISOString();

      // Act - Transition to new company
      await contactRelationService.createWorksAtRelation(contact, companyB, {
        jobTitle: 'Senior Analyst',
      });

      // Assert - Previous relation should have end_date
      const allRelations = await getWorksAtRelations(contact.id);
      const previousRelation = allRelations.find(
        (r) => r.to_entity_id === companyA.id
      );
      expect(previousRelation?.properties?.end_date).toBeDefined();

      // End date should be recent (within a few seconds of the transition)
      const endDate = new Date(previousRelation?.properties?.end_date);
      const expectedTime = new Date(beforeTransition);
      expect(endDate.getTime()).toBeGreaterThanOrEqual(expectedTime.getTime());
    });

    it('should handle multiple company transitions correctly', async () => {
      // Arrange
      const contact = await createContact('Charlie', 'Davis');
      const companies = await Promise.all([
        createCompany('First Corp'),
        createCompany('Second Corp'),
        createCompany('Third Corp'),
      ]);

      // Act - Create three sequential company relationships
      await contactRelationService.createWorksAtRelation(
        contact,
        companies[0],
        { jobTitle: 'Junior' }
      );
      await contactRelationService.createWorksAtRelation(
        contact,
        companies[1],
        { jobTitle: 'Mid-level' }
      );
      await contactRelationService.createWorksAtRelation(
        contact,
        companies[2],
        { jobTitle: 'Senior' }
      );

      // Assert
      const allRelations = await getWorksAtRelations(contact.id);
      expect(allRelations).toHaveLength(3);

      // Only the latest should be is_current: true
      const currentRelations = allRelations.filter(
        (r) => r.properties?.is_current === true
      );
      expect(currentRelations).toHaveLength(1);
      expect(currentRelations[0].to_entity_id).toBe(companies[2].id);

      // Previous two should be is_current: false with end_date
      const formerRelations = allRelations.filter(
        (r) => r.properties?.is_current === false
      );
      expect(formerRelations).toHaveLength(2);
      formerRelations.forEach((r) => {
        expect(r.properties?.end_date).toBeDefined();
      });
    });

    it('should not affect relations of other contacts when transitioning company', async () => {
      // Arrange
      const contactA = await createContact('Person', 'A');
      const contactB = await createContact('Person', 'B');
      const company = await createCompany('Shared Company');
      const newCompany = await createCompany('New Company');

      // Both contacts work at the same company
      await contactRelationService.createWorksAtRelation(contactA, company, {
        jobTitle: 'Role A',
      });
      await contactRelationService.createWorksAtRelation(contactB, company, {
        jobTitle: 'Role B',
      });

      // Act - Contact A transitions to new company
      await contactRelationService.createWorksAtRelation(contactA, newCompany, {
        jobTitle: 'New Role',
      });

      // Assert - Contact B's relation should still be is_current: true
      const contactBRelations = await getWorksAtRelations(contactB.id);
      expect(contactBRelations).toHaveLength(1);
      expect(contactBRelations[0].properties?.is_current).toBe(true);
    });
  });

  describe('createCompanyRelation', () => {
    it('should create works_at relationship via company_id', async () => {
      // Arrange
      const contact = await createContact('Test', 'User');
      const company = await createCompany('Direct Company');

      // Act
      const relation = await contactRelationService.createCompanyRelation(
        contact,
        { company_id: company.id, job_title: 'Engineer' }
      );

      // Assert
      expect(relation).not.toBeNull();
      expect(relation?.to_entity_id).toBe(company.id);
      expect(relation?.properties?.is_current).toBe(true);
    });

    it('should create works_at relationship via company name search', async () => {
      // Arrange
      const contact = await createContact('Test', 'User');
      await createCompany('Existing Company'); // Pre-create company

      // Act
      const relation = await contactRelationService.createCompanyRelation(
        contact,
        { company: 'Existing Company', job_title: 'Manager' }
      );

      // Assert
      expect(relation).not.toBeNull();
      expect(relation?.properties?.is_current).toBe(true);
      expect(relation?.properties?.title).toBe('Manager');
    });
  });
});
