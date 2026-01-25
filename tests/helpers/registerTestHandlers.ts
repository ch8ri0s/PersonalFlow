/**
 * Test Handler Registration Helper
 *
 * Registers KG handlers for testing with injected IPC main
 */
import { IpcMain } from 'electron';
import { EntityService } from '../../src/services/kg/EntityServiceFacade';
import { SearchServiceFacade as SearchService } from '../../src/services/kg/SearchServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { logger } from '../../src/utils/logger';

/**
 * Register entity handlers for testing
 */
export function registerTestEntityHandlers(
  ipcMain: IpcMain,
  entityService: EntityService
) {
  logger.info('Registering test entity IPC handlers...');

  // entity:create
  ipcMain.handle('entity:create', async (event, options) => {
    const result = await entityService.createEntity(options);
    return result;
  });

  // entity:get
  ipcMain.handle('entity:get', async (event, { id }) => {
    const result = await entityService.getEntity(id);
    return result;
  });

  // entity:update
  ipcMain.handle('entity:update', async (event, options) => {
    const result = await entityService.updateEntity(options);
    return result;
  });

  // entity:delete
  ipcMain.handle('entity:delete', async (event, { id, userId }) => {
    const result = await entityService.deleteEntity(id, userId);
    return result;
  });

  // entity:getByType
  ipcMain.handle('entity:getByType', async (event, { type, limit }) => {
    const result = await entityService.queryEntities({
      type,
      limit: limit || 100,
    });
    return result;
  });
}

/**
 * Register search handlers for testing
 */
export function registerTestSearchHandlers(
  ipcMain: IpcMain,
  searchService: SearchService
) {
  logger.info('Registering test search IPC handlers...');

  // search:entities
  ipcMain.handle('search:entities', async (event, options) => {
    const result = await searchService.searchEntities(options);
    return result;
  });

  // search:semantic
  ipcMain.handle(
    'search:semantic',
    async (event, { query, entityType, limit }) => {
      const result = await searchService.semanticSearch(query, {
        entity_type: entityType,
        max_results: limit,
      });
      return result;
    }
  );

  // search:by-name
  ipcMain.handle('search:by-name', async (event, { name, entityType }) => {
    const result = await searchService.searchByName(name, entityType);
    return result;
  });

  // search:by-email
  ipcMain.handle('search:by-email', async (event, { email }) => {
    const result = await searchService.findByEmail(email);
    return result;
  });

  // search:by-phone
  ipcMain.handle('search:by-phone', async (event, { phone }) => {
    const result = await searchService.findByPhone(phone);
    return result;
  });

  // search:duplicates
  ipcMain.handle('search:duplicates', async (event, options) => {
    const result = await searchService.findDuplicates(options);
    return result;
  });
}

/**
 * Register relationship handlers for testing
 */
export function registerTestRelationHandlers(
  ipcMain: IpcMain,
  relationshipService: RelationshipService
) {
  logger.info('Registering test relationship IPC handlers...');

  // relation:create
  ipcMain.handle('relation:create', async (event, options) => {
    const result = await relationshipService.createRelation(options);
    return result;
  });

  // relation:get
  ipcMain.handle('relation:get', async (event, { entity_id }) => {
    const result = await relationshipService.getRelations({ entity_id });
    return result;
  });

  // relation:delete
  ipcMain.handle('relation:delete', async (event, { id, userId }) => {
    const result = await relationshipService.deleteRelation(id, userId);
    return result;
  });

  // relation:traverse
  ipcMain.handle('relation:traverse', async (event, { entity_id, depth }) => {
    const result = await relationshipService.traverseGraph(
      entity_id,
      depth || 2
    );
    return result;
  });
}

/**
 * Register all test handlers
 */
export function registerAllTestHandlers(
  ipcMain: IpcMain,
  services: {
    entityService?: EntityService;
    searchService?: SearchService;
    relationshipService?: RelationshipService;
  }
) {
  if (services.entityService) {
    registerTestEntityHandlers(ipcMain, services.entityService);
  }
  if (services.searchService) {
    registerTestSearchHandlers(ipcMain, services.searchService);
  }
  if (services.relationshipService) {
    registerTestRelationHandlers(ipcMain, services.relationshipService);
  }
}
