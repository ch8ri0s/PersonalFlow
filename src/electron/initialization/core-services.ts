/**
 * Core KG Services Initialization
 * Entity, Relationship, and Search services
 */

import { logger } from '../../utils/logger';
import type { MainDatabaseService } from '../../main/db/MainDatabaseService';
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';

import { EntityServiceFacade } from '../../services/kg/EntityServiceFacade';
import { EntityQueryBuilder } from '../../services/kg/query/EntityQueryBuilder';
import { EntityValidationService } from '../../services/kg/validation/EntityValidationService';
import { EntityCacheService } from '../../services/kg/cache/EntityCacheService';
import { EntityCRUDService } from '../../services/kg/crud/EntityCRUDService';
import { EntityBatchService } from '../../services/kg/batch/EntityBatchService';
import { ContactListService } from '../../services/kg/contacts/ContactListService';
import { RelationshipServiceFacade } from '../../services/kg/RelationshipServiceFacade';
import { SearchServiceFacade } from '../../services/kg/SearchServiceFacade';
import { TransactionManager } from '../../services/kg/TransactionManager';

/**
 * Initialize core KG services (Entity, Relationship, Search)
 */
export async function initializeCoreKgServices(
  db: MainDatabaseService,
  transactionManager: TransactionManager
): Promise<{
  kgEntityService: EntityService;
  kgRelationshipService: RelationshipService;
  kgSearchService: SearchService;
}> {
  // Phase 1: Initialize specialized EntityService components in parallel
  logger.info('Initializing refactored EntityService components...');

  const entityQueryBuilder = new EntityQueryBuilder(db as any);
  const entityValidationService = new EntityValidationService(db as any);
  const entityCacheService = new EntityCacheService(db as any);

  await Promise.all([
    entityQueryBuilder.initialize(),
    entityValidationService.initialize(),
    entityCacheService.initialize(),
  ]);
  logger.info(
    '✓ EntityQueryBuilder, EntityValidationService, EntityCacheService initialized (parallel)'
  );

  // Phase 2: Initialize CRUD service
  const entityCRUDService = new EntityCRUDService(
    db as any,
    entityValidationService,
    transactionManager,
    entityCacheService
  );
  await entityCRUDService.initialize();
  logger.info('✓ EntityCRUDService initialized');

  // Phase 3: Initialize batch service
  const entityBatchService = new EntityBatchService(db as any);
  await entityBatchService.initialize();
  logger.info(
    '✓ EntityBatchService initialized (batch operations with chunking)'
  );

  // Phase 4: Initialize contact list service
  const contactListService = new ContactListService(db as any);
  await contactListService.initialize();
  logger.info('✓ ContactListService initialized (materialized view pattern)');

  // Phase 5: Initialize EntityServiceFacade with all dependencies
  const kgEntityService = new EntityServiceFacade(
    db as any,
    entityCRUDService,
    entityBatchService,
    entityQueryBuilder,
    entityCacheService,
    contactListService,
    entityValidationService
  ) as unknown as EntityService;
  await kgEntityService.initialize();
  logger.info(
    '✓ EntityServiceFacade initialized (backward compatible with EntityService)'
  );
  logger.info(
    '✓ EntityService refactoring complete: 1 monolithic → 6 specialized services'
  );

  // Phase 6: Initialize RelationshipServiceFacade
  const kgRelationshipService = new RelationshipServiceFacade(
    db as any
  ) as unknown as RelationshipService;
  await kgRelationshipService.initialize();
  logger.info(
    '✓ RelationshipServiceFacade initialized (backward compatible with RelationshipService)'
  );
  logger.info(
    '✓ RelationshipService refactoring complete: 1 monolithic → 4 specialized services'
  );

  // Phase 7: Initialize SearchServiceFacade
  const kgSearchService = new SearchServiceFacade(
    db as any
  ) as unknown as SearchService;
  await kgSearchService.initialize();
  logger.info(
    '✓ SearchServiceFacade initialized (backward compatible with SearchService)'
  );
  logger.info(
    '✓ SearchService refactoring complete: 1 monolithic → 5 specialized services'
  );

  // Phase 8: Wire cross-service dependencies
  // EntityCRUDService needs DuplicateSearchService for duplicate detection during creation
  const searchFacade = kgSearchService as unknown as SearchServiceFacade;
  entityCRUDService.setDuplicateSearchService(
    searchFacade.getDuplicateSearchService()
  );
  logger.info(
    '✓ Cross-service dependencies wired (EntityCRUDService ↔ DuplicateSearchService)'
  );

  return { kgEntityService, kgRelationshipService, kgSearchService };
}
