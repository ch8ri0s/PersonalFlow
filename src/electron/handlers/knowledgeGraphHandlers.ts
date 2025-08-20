/**
 * Knowledge Graph IPC Handlers
 *
 * Electron IPC handlers for knowledge graph operations using HandlerFactory pattern
 */

import { ipcMain } from 'electron';
import { logger } from '../../utils/logger';
import { getServices } from '../serviceManager';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { z } from 'zod';

/**
 * Knowledge Graph service wrapper for HandlerFactory
 */
class KnowledgeGraphServiceWrapper {
  private knowledgeGraphService: any;

  constructor() {
    const services = getServices();
    this.knowledgeGraphService = services.knowledgeGraphService;
    if (!this.knowledgeGraphService) {
      throw new Error('Knowledge graph service not available');
    }
  }

  // Entity operations
  async createEntity(entity: any) {
    return await this.knowledgeGraphService.createEntity(entity);
  }

  async getEntity(id: string) {
    return await this.knowledgeGraphService.getEntity(id);
  }

  async updateEntity(id: string, updates: any) {
    return await this.knowledgeGraphService.updateEntity(id, updates);
  }

  async deleteEntity(id: string) {
    return await this.knowledgeGraphService.deleteEntity(id);
  }

  async searchEntities(query: any) {
    return await this.knowledgeGraphService.searchEntities(query);
  }

  // Observation operations
  async addObservation(observation: any) {
    return await this.knowledgeGraphService.addObservation(observation);
  }

  async getObservations(query: any) {
    return await this.knowledgeGraphService.getObservations(query);
  }

  async updateObservation(id: string, updates: any) {
    return await this.knowledgeGraphService.updateObservation(id, updates);
  }

  async deleteObservation(id: string) {
    return await this.knowledgeGraphService.deleteObservation(id);
  }

  // Relationship operations
  async createRelation(relation: any) {
    return await this.knowledgeGraphService.createRelation(relation);
  }

  async getRelations(query: any) {
    return await this.knowledgeGraphService.getRelations(query);
  }

  async updateRelation(id: string, updates: any) {
    return await this.knowledgeGraphService.updateRelation(id, updates);
  }

  async deleteRelation(id: string) {
    return await this.knowledgeGraphService.deleteRelation(id);
  }

  // Network analysis
  async getEntityNetwork(entityId: string, degrees?: number) {
    return await this.knowledgeGraphService.getEntityNetwork(entityId, degrees);
  }

  async findRelationshipPath(
    fromId: string,
    toId: string,
    maxDegrees?: number
  ) {
    return await this.knowledgeGraphService.findRelationshipPath(
      fromId,
      toId,
      maxDegrees
    );
  }

  // Integration
  async linkContactToEntity(
    contactId: string,
    entityId: string,
    isPrimary?: boolean
  ) {
    return await this.knowledgeGraphService.linkContactToEntity(
      contactId,
      entityId,
      isPrimary
    );
  }

  async linkCompanyToEntity(
    companyId: string,
    entityId: string,
    isPrimary?: boolean
  ) {
    return await this.knowledgeGraphService.linkCompanyToEntity(
      companyId,
      entityId,
      isPrimary
    );
  }

  async getEntityByContactId(contactId: string) {
    return await this.knowledgeGraphService.getEntityByContactId(contactId);
  }

  async getEntityByCompanyId(companyId: string) {
    return await this.knowledgeGraphService.getEntityByCompanyId(companyId);
  }

  // Analytics
  async getEntityStats() {
    return await this.knowledgeGraphService.getEntityStats();
  }

  async getObservationSummary(entityId: string) {
    return await this.knowledgeGraphService.getObservationSummary(entityId);
  }

  // Convenience methods
  async createPersonFromContact(contact: any) {
    return await this.knowledgeGraphService.createPersonFromContact(contact);
  }

  async createCompanyFromData(companyData: any) {
    return await this.knowledgeGraphService.createCompanyFromData(companyData);
  }
}

/**
 * Register all knowledge graph IPC handlers using HandlerFactory pattern
 */
export function registerKnowledgeGraphHandlers(): string[] {
  logger.info('Registering knowledge graph IPC handlers using HandlerFactory');
  const registeredEvents: string[] = [];

  try {
    const wrapper = new KnowledgeGraphServiceWrapper();
    // Strict schemas for KG
    const KgEntitySchema = z
      .object({
        id: z.string().uuid().optional(),
        type: z.string(),
        name: z.string().min(1),
        properties: z.record(z.string(), z.any()).optional(),
      })
      .strict();
    const KgIdTuple = z.tuple([z.string().uuid()]);
    const KgUpdateTuple = z.tuple([
      z.string().uuid(),
      z.record(z.string(), z.any()),
    ]);

    // Entity operations
    const createEntityEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:createEntity',
      (entity: any) => wrapper.createEntity(entity),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Create Entity',
        requiredParams: ['entity'],
        schema: KgEntitySchema,
      }
    );
    registeredEvents.push(createEntityEvent);

    const getEntityEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:getEntity',
      (id: string) => wrapper.getEntity(id),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Get Entity',
        requiredParams: ['id'],
        schema: KgIdTuple,
      }
    );
    registeredEvents.push(getEntityEvent);

    const updateEntityEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:updateEntity',
      (id: string, updates: any) => wrapper.updateEntity(id, updates),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Update Entity',
        requiredParams: ['id', 'updates'],
        schema: KgUpdateTuple,
      }
    );
    registeredEvents.push(updateEntityEvent);

    const deleteEntityEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:deleteEntity',
      (id: string) => wrapper.deleteEntity(id),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Delete Entity',
        requiredParams: ['id'],
        schema: KgIdTuple,
      }
    );
    registeredEvents.push(deleteEntityEvent);

    const searchEntitiesEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:searchEntities',
      (query: any) => wrapper.searchEntities(query),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Search Entities',
        requiredParams: ['query'],
        schema: z.tuple([z.record(z.string(), z.any())]),
      }
    );
    registeredEvents.push(searchEntitiesEvent);

    // Observation operations
    const addObservationEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:addObservation',
      (observation: any) => wrapper.addObservation(observation),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Add Observation',
        requiredParams: ['observation'],
      }
    );
    registeredEvents.push(addObservationEvent);

    const getObservationsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:getObservations',
      (query: any) => wrapper.getObservations(query),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Get Observations',
        requiredParams: ['query'],
      }
    );
    registeredEvents.push(getObservationsEvent);

    const updateObservationEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:updateObservation',
      (id: string, updates: any) => wrapper.updateObservation(id, updates),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Update Observation',
        requiredParams: ['id', 'updates'],
        validateParams: (args) => {
          const [id, updates] = args;
          return (
            typeof id === 'string' &&
            id.length > 0 &&
            typeof updates === 'object'
          );
        },
      }
    );
    registeredEvents.push(updateObservationEvent);

    const deleteObservationEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:deleteObservation',
      (id: string) => wrapper.deleteObservation(id),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Delete Observation',
        requiredParams: ['id'],
        validateParams: (args) => {
          const [id] = args;
          return typeof id === 'string' && id.length > 0;
        },
      }
    );
    registeredEvents.push(deleteObservationEvent);

    // Relationship operations
    const createRelationEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:createRelation',
      (relation: any) => wrapper.createRelation(relation),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Create Relation',
        requiredParams: ['relation'],
      }
    );
    registeredEvents.push(createRelationEvent);

    const getRelationsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:getRelations',
      (query: any) => wrapper.getRelations(query),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Get Relations',
        requiredParams: ['query'],
      }
    );
    registeredEvents.push(getRelationsEvent);

    const updateRelationEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:updateRelation',
      (id: string, updates: any) => wrapper.updateRelation(id, updates),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Update Relation',
        requiredParams: ['id', 'updates'],
        validateParams: (args) => {
          const [id, updates] = args;
          return (
            typeof id === 'string' &&
            id.length > 0 &&
            typeof updates === 'object'
          );
        },
      }
    );
    registeredEvents.push(updateRelationEvent);

    const deleteRelationEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:deleteRelation',
      (id: string) => wrapper.deleteRelation(id),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Delete Relation',
        requiredParams: ['id'],
        validateParams: (args) => {
          const [id] = args;
          return typeof id === 'string' && id.length > 0;
        },
      }
    );
    registeredEvents.push(deleteRelationEvent);

    // Network analysis
    const getEntityNetworkEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:getEntityNetwork',
      (entityId: string, degrees?: number) =>
        wrapper.getEntityNetwork(entityId, degrees),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Get Entity Network',
        requiredParams: ['entityId'],
        validateParams: (args) => {
          const [entityId, degrees] = args;
          return (
            typeof entityId === 'string' &&
            entityId.length > 0 &&
            (!degrees || typeof degrees === 'number')
          );
        },
      }
    );
    registeredEvents.push(getEntityNetworkEvent);

    const findRelationshipPathEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:findRelationshipPath',
      (fromId: string, toId: string, maxDegrees?: number) =>
        wrapper.findRelationshipPath(fromId, toId, maxDegrees),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Find Relationship Path',
        requiredParams: ['fromId', 'toId'],
        validateParams: (args) => {
          const [fromId, toId, maxDegrees] = args;
          return (
            typeof fromId === 'string' &&
            fromId.length > 0 &&
            typeof toId === 'string' &&
            toId.length > 0 &&
            (!maxDegrees || typeof maxDegrees === 'number')
          );
        },
      }
    );
    registeredEvents.push(findRelationshipPathEvent);

    // Integration
    const linkContactToEntityEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:linkContactToEntity',
      (contactId: string, entityId: string, isPrimary?: boolean) =>
        wrapper.linkContactToEntity(contactId, entityId, isPrimary),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Link Contact to Entity',
        requiredParams: ['contactId', 'entityId'],
        validateParams: (args) => {
          const [contactId, entityId, isPrimary] = args;
          return (
            typeof contactId === 'string' &&
            contactId.length > 0 &&
            typeof entityId === 'string' &&
            entityId.length > 0 &&
            (!isPrimary || typeof isPrimary === 'boolean')
          );
        },
      }
    );
    registeredEvents.push(linkContactToEntityEvent);

    const linkCompanyToEntityEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:linkCompanyToEntity',
      (companyId: string, entityId: string, isPrimary?: boolean) =>
        wrapper.linkCompanyToEntity(companyId, entityId, isPrimary),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Link Company to Entity',
        requiredParams: ['companyId', 'entityId'],
        validateParams: (args) => {
          const [companyId, entityId, isPrimary] = args;
          return (
            typeof companyId === 'string' &&
            companyId.length > 0 &&
            typeof entityId === 'string' &&
            entityId.length > 0 &&
            (!isPrimary || typeof isPrimary === 'boolean')
          );
        },
      }
    );
    registeredEvents.push(linkCompanyToEntityEvent);

    const getEntityByContactIdEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:getEntityByContactId',
      (contactId: string) => wrapper.getEntityByContactId(contactId),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Get Entity by Contact ID',
        requiredParams: ['contactId'],
        validateParams: (args) => {
          const [contactId] = args;
          return typeof contactId === 'string' && contactId.length > 0;
        },
      }
    );
    registeredEvents.push(getEntityByContactIdEvent);

    const getEntityByCompanyIdEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:getEntityByCompanyId',
      (companyId: string) => wrapper.getEntityByCompanyId(companyId),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Get Entity by Company ID',
        requiredParams: ['companyId'],
        validateParams: (args) => {
          const [companyId] = args;
          return typeof companyId === 'string' && companyId.length > 0;
        },
      }
    );
    registeredEvents.push(getEntityByCompanyIdEvent);

    // Analytics
    const getEntityStatsEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:getEntityStats',
      () => wrapper.getEntityStats(),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Get Entity Stats',
      }
    );
    registeredEvents.push(getEntityStatsEvent);

    const getObservationSummaryEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:getObservationSummary',
      (entityId: string) => wrapper.getObservationSummary(entityId),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Get Observation Summary',
        requiredParams: ['entityId'],
        validateParams: (args) => {
          const [entityId] = args;
          return typeof entityId === 'string' && entityId.length > 0;
        },
      }
    );
    registeredEvents.push(getObservationSummaryEvent);

    // Convenience methods
    const createPersonFromContactEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:createPersonFromContact',
      (contact: any) => wrapper.createPersonFromContact(contact),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Create Person from Contact',
        requiredParams: ['contact'],
      }
    );
    registeredEvents.push(createPersonFromContactEvent);

    const createCompanyFromDataEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      'kg:createCompanyFromData',
      (companyData: any) => wrapper.createCompanyFromData(companyData),
      {
        context: 'Knowledge Graph Handler',
        operation: 'Create Company from Data',
        requiredParams: ['companyData'],
      }
    );
    registeredEvents.push(createCompanyFromDataEvent);

    logger.info(
      'Knowledge graph handlers registered successfully using HandlerFactory:',
      {
        events: registeredEvents,
      }
    );

    return registeredEvents;
  } catch (error) {
    logger.warn(
      'Knowledge graph service not available, skipping handlers registration:',
      {
        error: error instanceof Error ? error.message : String(error),
      }
    );
    return [];
  }
}
