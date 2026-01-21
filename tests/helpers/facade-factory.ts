/**
 * Facade Factory for Integration Tests
 *
 * Creates fully-functional facade instances with all required specialized services
 * for integration testing. Uses real database but can accept mock AI services.
 *
 * @module tests/helpers/facade-factory
 */

import type Database from 'better-sqlite3';
import { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade } from '../../src/services/kg/SearchServiceFacade';
import { IntelligenceServiceFacade } from '../../src/services/kg/IntelligenceServiceFacade';

// Import specialized services for EntityServiceFacade
import { EntityCRUDService } from '../../src/services/kg/crud/EntityCRUDService';
import { EntityBatchService } from '../../src/services/kg/batch/EntityBatchService';
import { EntityQueryBuilder } from '../../src/services/kg/query/EntityQueryBuilder';
import { EntityCacheService } from '../../src/services/kg/cache/EntityCacheService';
import { ContactListService } from '../../src/services/kg/contacts/ContactListService';
import { EntityValidationService } from '../../src/services/kg/validation/EntityValidationService';

// Types
import type { AIProviderManager } from '../../src/services/ai/AIProviderManager';
import type { HTMLParserService } from '../../src/services/kg/HTMLParserService';
import type { StructuredOutputValidator } from '../../src/services/kg/StructuredOutputValidator';

/**
 * Create a minimal DatabaseService wrapper for better-sqlite3 Database
 * This provides the structure that BaseService expects (db.db property)
 */
export function createDatabaseWrapper(db: Database): any {
  return {
    db: db, // The raw better-sqlite3 instance
    isConnected: () => true,
    initialize: async () => {},
    shutdown: async () => {},
    beginTransaction: () => db.exec('BEGIN TRANSACTION'),
    commit: () => db.exec('COMMIT'),
    rollback: () => db.exec('ROLLBACK'),
    withTransaction: async (fn: () => Promise<any>) => {
      db.exec('BEGIN TRANSACTION');
      try {
        const result = await fn();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}

/**
 * Create EntityServiceFacade with all specialized services
 */
export function createEntityServiceFacade(db: Database): EntityServiceFacade {
  const dbWrapper = createDatabaseWrapper(db);

  // Create specialized services (order matters - dependencies first)
  const entityValidation = new EntityValidationService(dbWrapper);
  const entityCache = new EntityCacheService(dbWrapper);
  const entityCRUD = new EntityCRUDService(dbWrapper, entityValidation, entityCache);
  const entityBatch = new EntityBatchService(dbWrapper);
  const entityQuery = new EntityQueryBuilder(dbWrapper);
  const contactList = new ContactListService(dbWrapper);

  // Create facade
  return new EntityServiceFacade(
    dbWrapper,
    entityCRUD,
    entityBatch,
    entityQuery,
    entityCache,
    contactList,
    entityValidation
  );
}

/**
 * Create RelationshipServiceFacade with all specialized services
 */
export function createRelationshipServiceFacade(
  db: Database
): RelationshipServiceFacade {
  const dbWrapper = createDatabaseWrapper(db);

  // Create facade (it creates its own specialized services internally)
  return new RelationshipServiceFacade(dbWrapper);
}

/**
 * Create SearchServiceFacade with all specialized services
 */
export function createSearchServiceFacade(
  db: Database
): SearchServiceFacade {
  const dbWrapper = createDatabaseWrapper(db);

  // Create facade (it creates its own specialized services internally)
  return new SearchServiceFacade(dbWrapper);
}

/**
 * Create IntelligenceServiceFacade with all specialized services
 */
export function createIntelligenceServiceFacade(
  db: Database,
  entityService: EntityServiceFacade,
  relationshipService: RelationshipServiceFacade,
  searchService: SearchServiceFacade,
  aiProvider?: AIProviderManager,
  htmlParserService?: HTMLParserService,
  validatorService?: StructuredOutputValidator
): IntelligenceServiceFacade {
  const dbWrapper = createDatabaseWrapper(db);

  // Create facade (it will create specialized services internally)
  return new IntelligenceServiceFacade(
    dbWrapper,
    entityService,
    relationshipService,
    searchService,
    aiProvider,
    htmlParserService,
    validatorService
  );
}

/**
 * Create all facades for comprehensive integration testing
 */
export function createAllFacades(
  db: Database,
  aiProvider?: AIProviderManager,
  htmlParserService?: HTMLParserService,
  validatorService?: StructuredOutputValidator
) {
  const entityService = createEntityServiceFacade(db);
  const relationshipService = createRelationshipServiceFacade(db);
  const searchService = createSearchServiceFacade(db);
  const intelligenceService = createIntelligenceServiceFacade(
    db,
    entityService,
    relationshipService,
    searchService,
    aiProvider,
    htmlParserService,
    validatorService
  );

  return {
    entityService,
    relationshipService,
    searchService,
    intelligenceService,
  };
}
