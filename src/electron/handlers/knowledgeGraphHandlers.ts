/**
 * Knowledge Graph IPC Handlers
 * 
 * Electron IPC handlers for knowledge graph operations
 */

import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';

/**
 * Register all knowledge graph IPC handlers
 */
export function registerKnowledgeGraphHandlers(): void {
  logger.info('Registering knowledge graph IPC handlers');

  // Entity operations
  ipcMain.handle('kg:createEntity', handleCreateEntity);
  ipcMain.handle('kg:getEntity', handleGetEntity);
  ipcMain.handle('kg:updateEntity', handleUpdateEntity);
  ipcMain.handle('kg:deleteEntity', handleDeleteEntity);
  ipcMain.handle('kg:searchEntities', handleSearchEntities);

  // Observation operations
  ipcMain.handle('kg:addObservation', handleAddObservation);
  ipcMain.handle('kg:getObservations', handleGetObservations);
  ipcMain.handle('kg:updateObservation', handleUpdateObservation);
  ipcMain.handle('kg:deleteObservation', handleDeleteObservation);

  // Relationship operations
  ipcMain.handle('kg:createRelation', handleCreateRelation);
  ipcMain.handle('kg:getRelations', handleGetRelations);
  ipcMain.handle('kg:updateRelation', handleUpdateRelation);
  ipcMain.handle('kg:deleteRelation', handleDeleteRelation);

  // Network analysis
  ipcMain.handle('kg:getEntityNetwork', handleGetEntityNetwork);
  ipcMain.handle('kg:findRelationshipPath', handleFindRelationshipPath);

  // Integration
  ipcMain.handle('kg:linkContactToEntity', handleLinkContactToEntity);
  ipcMain.handle('kg:linkCompanyToEntity', handleLinkCompanyToEntity);
  ipcMain.handle('kg:getEntityByContactId', handleGetEntityByContactId);
  ipcMain.handle('kg:getEntityByCompanyId', handleGetEntityByCompanyId);

  // Analytics
  ipcMain.handle('kg:getEntityStats', handleGetEntityStats);
  ipcMain.handle('kg:getObservationSummary', handleGetObservationSummary);

  // Convenience methods
  ipcMain.handle('kg:createPersonFromContact', handleCreatePersonFromContact);
}

// Entity handlers
async function handleCreateEntity(event: IpcMainInvokeEvent, entity: any) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.createEntity(entity);
    return result;
  } catch (error) {
    logger.error('Failed to create entity:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleGetEntity(event: IpcMainInvokeEvent, id: string) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.getEntity(id);
    return result;
  } catch (error) {
    logger.error('Failed to get entity:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleUpdateEntity(event: IpcMainInvokeEvent, id: string, updates: any) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.updateEntity(id, updates);
    return result;
  } catch (error) {
    logger.error('Failed to update entity:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleDeleteEntity(event: IpcMainInvokeEvent, id: string) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.deleteEntity(id);
    return result;
  } catch (error) {
    logger.error('Failed to delete entity:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleSearchEntities(event: IpcMainInvokeEvent, query: any) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.searchEntities(query);
    return result;
  } catch (error) {
    logger.error('Failed to search entities:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

// Observation handlers
async function handleAddObservation(event: IpcMainInvokeEvent, observation: any) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.addObservation(observation);
    return result;
  } catch (error) {
    logger.error('Failed to add observation:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleGetObservations(event: IpcMainInvokeEvent, query: any) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.getObservations(query);
    return result;
  } catch (error) {
    logger.error('Failed to get observations:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleUpdateObservation(event: IpcMainInvokeEvent, id: string, updates: any) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.updateObservation(id, updates);
    return result;
  } catch (error) {
    logger.error('Failed to update observation:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleDeleteObservation(event: IpcMainInvokeEvent, id: string) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.deleteObservation(id);
    return result;
  } catch (error) {
    logger.error('Failed to delete observation:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

// Relation handlers
async function handleCreateRelation(event: IpcMainInvokeEvent, relation: any) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.createRelation(relation);
    return result;
  } catch (error) {
    logger.error('Failed to create relation:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleGetRelations(event: IpcMainInvokeEvent, query: any) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.getRelations(query);
    return result;
  } catch (error) {
    logger.error('Failed to get relations:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleUpdateRelation(event: IpcMainInvokeEvent, id: string, updates: any) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.updateRelation(id, updates);
    return result;
  } catch (error) {
    logger.error('Failed to update relation:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleDeleteRelation(event: IpcMainInvokeEvent, id: string) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.deleteRelation(id);
    return result;
  } catch (error) {
    logger.error('Failed to delete relation:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

// Network analysis handlers
async function handleGetEntityNetwork(event: IpcMainInvokeEvent, entityId: string, degrees?: number) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.getEntityNetwork(entityId, degrees);
    return result;
  } catch (error) {
    logger.error('Failed to get entity network:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleFindRelationshipPath(event: IpcMainInvokeEvent, fromId: string, toId: string, maxDegrees?: number) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.findRelationshipPath(fromId, toId, maxDegrees);
    return result;
  } catch (error) {
    logger.error('Failed to find relationship path:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

// Integration handlers
async function handleLinkContactToEntity(event: IpcMainInvokeEvent, contactId: string, entityId: string, isPrimary?: boolean) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.linkContactToEntity(contactId, entityId, isPrimary);
    return result;
  } catch (error) {
    logger.error('Failed to link contact to entity:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleLinkCompanyToEntity(event: IpcMainInvokeEvent, companyId: string, entityId: string, isPrimary?: boolean) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.linkCompanyToEntity(companyId, entityId, isPrimary);
    return result;
  } catch (error) {
    logger.error('Failed to link company to entity:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleGetEntityByContactId(event: IpcMainInvokeEvent, contactId: string) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.getEntityByContactId(contactId);
    return result;
  } catch (error) {
    logger.error('Failed to get entity by contact ID:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleGetEntityByCompanyId(event: IpcMainInvokeEvent, companyId: string) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.getEntityByCompanyId(companyId);
    return result;
  } catch (error) {
    logger.error('Failed to get entity by company ID:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

// Analytics handlers
async function handleGetEntityStats(event: IpcMainInvokeEvent) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.getEntityStats();
    return result;
  } catch (error) {
    logger.error('Failed to get entity stats:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

async function handleGetObservationSummary(event: IpcMainInvokeEvent, entityId: string) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.getObservationSummary(entityId);
    return result;
  } catch (error) {
    logger.error('Failed to get observation summary:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}

// Convenience handlers
async function handleCreatePersonFromContact(event: IpcMainInvokeEvent, contact: any) {
  try {
    const services = getServices();
    if (!services.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }

    const result = await services.knowledgeGraphService.createPersonFromContact(contact);
    return result;
  } catch (error) {
    logger.error('Failed to create person from contact:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    };
  }
}
