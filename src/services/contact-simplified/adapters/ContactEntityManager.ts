/**
 * ContactEntityManager - Entity CRUD Operations
 *
 * Manages contact entity creation, updates, and retrieval
 * in the Knowledge Graph architecture.
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../../utils/logger';
import { ServiceResult } from '../../../types/services';
import { Contact } from '../../../types/database';
import { Entity, EntityType } from '../../../types/knowledgeGraph';
import { ServiceResultBuilder } from '../../../utils/ServiceResultBuilder';
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../../utils/serviceErrorHandler';
import { BaseService } from '../../BaseService';
import { ContactCoreService } from '../ContactCoreService';
import type KnowledgeGraphService from '../../KnowledgeGraphService';

export class ContactEntityManager extends BaseService {
  protected contactEntityMap: Map<string, string> = new Map();

  constructor(
    protected contactCore: ContactCoreService,
    protected knowledgeGraphService: KnowledgeGraphService
  ) {
    super('ContactEntityManager');
  }

  protected async initializeService(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      await this.contactCore.initialize();
      await this.loadContactEntityMappings();
      this.initialized = true;
      logger.info('ContactEntityManager initialized');
    } catch (error) {
      logger.error('ContactEntityManager initialization failed', { error });
      throw error;
    }
  }

  protected async loadContactEntityMappings(): Promise<void> {
    try {
      const entitiesResult = await this.knowledgeGraphService.searchEntities({
        type: EntityType.PERSON,
        limit: 1000,
      });

      if (entitiesResult.success && entitiesResult.data) {
        for (const entity of entitiesResult.data) {
          if (entity.properties?.contactId) {
            this.contactEntityMap.set(entity.properties.contactId, entity.id);
          }
        }
      }

      logger.info(
        `Loaded ${this.contactEntityMap.size} contact-entity mappings`
      );
    } catch (error) {
      logger.warn('Failed to load contact-entity mappings', { error });
    }
  }

  /**
   * Create a Knowledge Graph entity from a contact
   */
  async createEntityFromContact(
    contactId: string
  ): Promise<ServiceResult<Entity>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Check if entity already exists
        const existing = this.contactEntityMap.get(contactId);
        if (existing) {
          const entityResult =
            await this.knowledgeGraphService.getEntity(existing);
          if (entityResult.success && entityResult.data) {
            return ServiceResultBuilder.success(entityResult.data);
          }
        }

        // Get contact data
        const contactResult = await this.contactCore.getById(contactId);
        if (!contactResult.success || !contactResult.data) {
          return ServiceResultBuilder.error('Contact not found');
        }

        const contact = contactResult.data;

        // Create person entity
        const entityResult =
          await this.knowledgeGraphService.createPersonFromContact(contact);
        if (!entityResult.success || !entityResult.data) {
          return ServiceResultBuilder.error('Failed to create entity');
        }

        // Handle both Entity and {entity, observations} response types
        const entity =
          'entity' in entityResult.data
            ? entityResult.data.entity
            : (entityResult.data as Entity);

        // Store mapping
        this.contactEntityMap.set(contactId, entity.id);

        logger.info('Created entity from contact', {
          contactId,
          entity_id: entity.id,
        });
        return ServiceResultBuilder.success(entity);
      },
      createErrorContext('createEntityFromContact', 'ContactEntityManager', {
        contactId,
      }),
      'Entity Creation'
    );
  }

  /**
   * Get the Knowledge Graph entity for a contact
   */
  async getEntityForContact(
    contactId: string
  ): Promise<ServiceResult<Entity | null>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const entity_id = this.contactEntityMap.get(contactId);
        if (!entity_id) {
          return ServiceResultBuilder.success(null);
        }

        const entityResult =
          await this.knowledgeGraphService.getEntity(entity_id);
        if (!entityResult.success) {
          // Remove invalid mapping
          this.contactEntityMap.delete(contactId);
          return ServiceResultBuilder.success(null);
        }

        return entityResult;
      },
      createErrorContext('getEntityForContact', 'ContactEntityManager', {
        contactId,
      }),
      'Entity Retrieval'
    );
  }

  /**
   * Update an existing contact entity
   */
  async updateContactEntity(
    contactId: string,
    updates: Partial<Contact>
  ): Promise<ServiceResult<Contact>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const entity_id = this.contactEntityMap.get(contactId);
        if (!entity_id) {
          return ServiceResultBuilder.error('Entity not found for contact');
        }

        // Get existing entity
        const entityResult =
          await this.knowledgeGraphService.getEntity(entity_id);
        if (!entityResult.success || !entityResult.data) {
          return ServiceResultBuilder.error(`Entity ${entity_id} not found`);
        }

        // Merge updates with existing properties
        const updatedEntity: Partial<Entity> = {
          properties: {
            ...entityResult.data.properties,
            ...updates,
          },
          updated_at: new Date(),
        };

        // Update the entity - KnowledgeGraphService takes (id, updates)
        const updateResult = await this.knowledgeGraphService.updateEntity(
          entity_id,
          updatedEntity
        );

        if (!updateResult.success || !updateResult.data) {
          return ServiceResultBuilder.error('Failed to update contact entity');
        }

        return ServiceResultBuilder.success(
          updateResult.data.properties as Contact
        );
      },
      createErrorContext('updateContactEntity', 'ContactEntityManager', {
        contactId,
        updates,
      }),
      'Update Contact'
    );
  }

  /**
   * Delete a contact entity
   */
  async deleteContactEntity(
    contactId: string
  ): Promise<ServiceResult<boolean>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const entity_id = this.contactEntityMap.get(contactId);
        if (!entity_id) {
          return ServiceResultBuilder.success(true); // Already deleted
        }

        const deleteResult =
          await this.knowledgeGraphService.deleteEntity(entity_id);
        if (deleteResult.success) {
          this.contactEntityMap.delete(contactId);
        }

        return ServiceResultBuilder.success(deleteResult.success);
      },
      createErrorContext('deleteContactEntity', 'ContactEntityManager', {
        contactId,
      }),
      'Delete Contact'
    );
  }

  /**
   * Get entity mapping
   */
  getEntityMapping(contactId: string): string | undefined {
    return this.contactEntityMap.get(contactId);
  }

  /**
   * Add entity mapping
   */
  addEntityMapping(contactId: string, entityId: string): void {
    this.contactEntityMap.set(contactId, entityId);
  }

  async shutdown(): Promise<void> {
    this.contactEntityMap.clear();
    this.initialized = false;
    logger.info('ContactEntityManager shut down');
  }

  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    if (!this.initialized) {
      await this.initializeService();
    }
    return ServiceResultBuilder.success(undefined);
  }
}
