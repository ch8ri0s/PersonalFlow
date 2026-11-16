// SPDX-License-Identifier: EUPL-1.2
/**
 * Core KG Services Initialization
 * Entity, Relationship, and Search services
 */

import { logger } from '../../utils/logger';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { GraphChangePort } from '../../services/kg/graphChange/GraphChangePort';

import { EntityServiceFacade } from '../../services/kg/EntityServiceFacade';
import { EntityQueryBuilder } from '../../services/kg/query/EntityQueryBuilder';
import { EntityValidationService } from '../../services/kg/validation/EntityValidationService';
import { EntityCacheService } from '../../services/kg/cache/EntityCacheService';
import {
  EntityCRUDFacade,
  EntityCreateService,
  EntityReadService,
  EntityUpdateService,
  EntityLifecycleService,
} from '../../services/kg/crud';
import { EntityBatchService } from '../../services/kg/batch/EntityBatchService';
import { ContactListService } from '../../services/kg/contacts/ContactListService';
import { RelationshipServiceFacade } from '../../services/kg/RelationshipServiceFacade';
import { SearchServiceFacade } from '../../services/kg/SearchServiceFacade';
import { TransactionManager } from '../../services/kg/TransactionManager';
import { EntityRepository } from '../../repositories/EntityRepository';

export interface CoreKgServicesOptions {
  /**
   * Outward channel the entity and relationship facades announce committed
   * writes through (AD-28; Story 80.2). Omitted → the facades use the no-op
   * port (MCP headless, CLI, scripts, tests).
   */
  graphChangePort?: GraphChangePort;
}

/**
 * Initialize core KG services (Entity, Relationship, Search)
 */
export async function initializeCoreKgServices(
  db: IDatabaseAccess,
  transactionManager: TransactionManager,
  entityRepository: EntityRepository,
  options: CoreKgServicesOptions = {}
): Promise<{
  kgEntityService: EntityService;
  kgRelationshipService: RelationshipService;
  kgSearchService: SearchService;
}> {
  // Phase 1: Initialize specialized EntityService components in parallel
  logger.info('Initializing refactored EntityService components...');

  const entityQueryBuilder = new EntityQueryBuilder(db);
  const entityValidationService = new EntityValidationService(db);
  const entityCacheService = new EntityCacheService(db);

  await Promise.all([
    entityQueryBuilder.initialize(),
    entityValidationService.initialize(),
    entityCacheService.initialize(),
  ]);
  logger.info(
    '✓ EntityQueryBuilder, EntityValidationService, EntityCacheService initialized (parallel)'
  );

  // Phase 2: Initialize specialized CRUD services
  const entityCreateService = new EntityCreateService(
    db,
    entityValidationService,
    entityCacheService
  );
  const entityReadService = new EntityReadService(db, entityCacheService);
  const entityUpdateService = new EntityUpdateService(
    db,
    entityValidationService,
    transactionManager,
    entityCacheService
  );
  const entityLifecycleService = new EntityLifecycleService(
    db,
    transactionManager,
    entityCacheService
  );

  await Promise.all([
    entityCreateService.initialize(),
    entityReadService.initialize(),
    entityUpdateService.initialize(),
    entityLifecycleService.initialize(),
  ]);
  logger.info(
    '✓ EntityCreateService, EntityReadService, EntityUpdateService, EntityLifecycleService initialized (parallel)'
  );

  // Phase 2b: Initialize CRUD facade
  const entityCRUDService = new EntityCRUDFacade(
    db,
    entityCreateService,
    entityReadService,
    entityUpdateService,
    entityLifecycleService
  );
  await entityCRUDService.initialize();
  logger.info('✓ EntityCRUDFacade initialized (backward compatible)');

  // Phase 3: Initialize batch service
  const entityBatchService = new EntityBatchService(db);
  await entityBatchService.initialize();
  logger.info(
    '✓ EntityBatchService initialized (batch operations with chunking)'
  );

  // Phase 4: Initialize contact list service
  const contactListService = new ContactListService(db);
  await contactListService.initialize();
  logger.info('✓ ContactListService initialized (materialized view pattern)');

  // Phase 5: Initialize EntityServiceFacade with all dependencies.
  // No cast needed: since #387, `EntityService` is a type alias for
  // `EntityServiceFacade` itself, so the constructor result is already
  // assignment-compatible with anything typed as EntityService.
  const kgEntityService = new EntityServiceFacade(
    db,
    entityCRUDService,
    entityBatchService,
    entityQueryBuilder,
    entityCacheService,
    contactListService,
    entityValidationService,
    { entityRepository, graphChangePort: options.graphChangePort }
  );
  await kgEntityService.initialize();
  logger.info(
    '✓ EntityServiceFacade initialized (backward compatible with EntityService)'
  );
  logger.info(
    '✓ EntityService refactoring complete: 1 monolithic → 10 specialized services'
  );

  // Phase 6: Initialize RelationshipServiceFacade
  const kgRelationshipService = new RelationshipServiceFacade(db, {
    graphChangePort: options.graphChangePort,
  }) as unknown as RelationshipService;
  await kgRelationshipService.initialize();
  logger.info(
    '✓ RelationshipServiceFacade initialized (backward compatible with RelationshipService)'
  );
  logger.info(
    '✓ RelationshipService refactoring complete: 1 monolithic → 4 specialized services'
  );

  // Phase 7: Initialize SearchServiceFacade
  const kgSearchService = new SearchServiceFacade(
    db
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
