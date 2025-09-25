/**
 * ContactKnowledgeGraphAdapter - KG Integration Layer
 *
 * Clean separation of Knowledge Graph concerns from core contact operations.
 * Delegates to specialized managers for different aspects of KG integration.
 */

import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { Contact } from '../../types/database';
import { Entity, Observation, Relation } from '../../types/knowledgeGraph';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../utils/serviceErrorHandler';
import { BaseService } from '../BaseService';
import { ContactCoreService } from './ContactCoreService';
import type KnowledgeGraphService from '../../services/KnowledgeGraphService';

// Import specialized managers
import { ContactEntityManager } from './adapters/ContactEntityManager';
import { ContactRelationshipManager } from './adapters/ContactRelationshipManager';
import { ContactObservationManager } from './adapters/ContactObservationManager';
import {
  ContactNetworkManager,
  NetworkGraph,
} from './adapters/ContactNetworkManager';

export interface ContactEntity {
  contactId: string;
  entity_id: string;
  isPrimary: boolean;
  createdAt: string;
  syncedAt: string;
}

/**
 * Adapter service for Knowledge Graph integration
 */
export class ContactKnowledgeGraphAdapter extends BaseService {
  private entityManager: ContactEntityManager;
  private relationshipManager: ContactRelationshipManager;
  private observationManager: ContactObservationManager;
  private networkManager: ContactNetworkManager;

  constructor(
    private contactCore: ContactCoreService,
    private knowledgeGraphService: KnowledgeGraphService
  ) {
    super('ContactKnowledgeGraphAdapter');

    // Initialize specialized managers
    this.entityManager = new ContactEntityManager(
      contactCore,
      knowledgeGraphService
    );
    this.relationshipManager = new ContactRelationshipManager(
      this.entityManager,
      contactCore,
      knowledgeGraphService
    );
    this.observationManager = new ContactObservationManager(
      this.entityManager,
      knowledgeGraphService
    );
    this.networkManager = new ContactNetworkManager(
      this.entityManager,
      contactCore,
      knowledgeGraphService
    );
  }

  protected async initializeService(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      // Initialize all managers
      await Promise.all([
        this.entityManager.initialize(),
        this.contactCore.initialize(),
      ]);

      this.initialized = true;
      logger.info('ContactKnowledgeGraphAdapter initialized');
    } catch (error) {
      logger.error('ContactKnowledgeGraphAdapter initialization failed', {
        error,
      });
      throw error;
    }
  }

  async initialize(): Promise<void> {
    await this.initializeService();
  }

  protected async ensureInitialized(): Promise<ServiceResult<void>> {
    if (!this.initialized) {
      await this.initializeService();
    }
    return ServiceResultBuilder.success(undefined);
  }

  // ============================================
  // Entity Management (Delegated to EntityManager)
  // ============================================

  /**
   * Create a Knowledge Graph entity from a contact
   */
  async createEntityFromContact(
    contactId: string
  ): Promise<ServiceResult<Entity>> {
    await this.ensureInitialized();
    const result = await this.entityManager.createEntityFromContact(contactId);

    // Add initial observations if entity was created
    if (result.success && result.data) {
      const contactResult = await this.contactCore.getById(contactId);
      if (contactResult.success && contactResult.data) {
        await this.observationManager.addInitialObservations(
          result.data.id,
          contactResult.data
        );
      }
    }

    return result;
  }

  /**
   * Sync contact data with its Knowledge Graph entity
   */
  async syncContactWithEntity(contactId: string): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Get entity ID
        const entity_id = this.entityManager.getEntityMapping(contactId);
        if (!entity_id) {
          // Create entity if it doesn't exist
          const createResult = await this.createEntityFromContact(contactId);
          if (!createResult.success) {
            return ServiceResultBuilder.error(
              'Failed to create or find entity'
            );
          }
          return ServiceResultBuilder.success(undefined);
        }

        // Get latest contact data
        const contactResult = await this.contactCore.getById(contactId);
        if (!contactResult.success || !contactResult.data) {
          return ServiceResultBuilder.error('Contact not found');
        }

        const contact = contactResult.data;

        // Update entity - KnowledgeGraphService takes (id, updates)
        const updateResult = await this.knowledgeGraphService.updateEntity(
          entity_id,
          {
            properties: {
              ...contact,
              lastSyncedAt: new Date().toISOString(),
            },
          }
        );

        if (!updateResult.success) {
          return ServiceResultBuilder.error('Failed to update entity');
        }

        logger.info('Synced contact with entity');
        return ServiceResultBuilder.success(undefined);
      },
      createErrorContext(
        'syncContactWithEntity',
        'ContactKnowledgeGraphAdapter',
        { contactId }
      )
    );
  }

  /**
   * Get the Knowledge Graph entity for a contact
   */
  async getEntityForContact(
    contactId: string
  ): Promise<ServiceResult<Entity | null>> {
    await this.ensureInitialized();
    return this.entityManager.getEntityForContact(contactId);
  }

  // ============================================
  // Observations (Delegated to ObservationManager)
  // ============================================

  /**
   * Add an observation to a contact's entity
   */
  async addObservation(
    contactId: string,
    observation: string | { content: string },
    type: string = 'general'
  ): Promise<ServiceResult<Observation>> {
    await this.ensureInitialized();
    return this.observationManager.addObservation(contactId, observation, type);
  }

  /**
   * Get all observations for a contact
   */
  async getObservations(
    contactId: string
  ): Promise<ServiceResult<Observation[]>> {
    await this.ensureInitialized();
    return this.observationManager.getObservations(contactId);
  }

  // ============================================
  // Relationships (Delegated to RelationshipManager)
  // ============================================

  /**
   * Create a relationship between two contacts
   */
  async createRelationship(
    fromContactId: string,
    toContactId: string,
    type: string
  ): Promise<ServiceResult<Relation>> {
    await this.ensureInitialized();
    return this.relationshipManager.createRelationship(
      fromContactId,
      toContactId,
      type
    );
  }

  /**
   * Get all relationships for a contact
   */
  async getContactRelationships(
    contactId: string
  ): Promise<ServiceResult<Relation[]>> {
    await this.ensureInitialized();
    return this.relationshipManager.getContactRelationships(contactId);
  }

  // ============================================
  // Graph Queries (Delegated to NetworkManager)
  // ============================================

  /**
   * Get the network graph for a contact
   */
  async getContactNetwork(
    contactId: string,
    depth: number = 2
  ): Promise<ServiceResult<NetworkGraph>> {
    await this.ensureInitialized();
    return this.networkManager.getContactNetwork(contactId, depth);
  }

  /**
   * Find contacts connected to a given contact
   */
  async findConnectedContacts(
    contactId: string,
    relationshipType?: string
  ): Promise<ServiceResult<Contact[]>> {
    await this.ensureInitialized();
    return this.relationshipManager.findConnectedContacts(
      contactId,
      relationshipType
    );
  }

  /**
   * Update an existing contact
   */
  async updateContact(
    contactId: string,
    updates: Partial<Contact>
  ): Promise<ServiceResult<Contact>> {
    await this.ensureInitialized();
    return this.entityManager.updateContactEntity(contactId, updates);
  }

  /**
   * Update a contact method (email/phone)
   */
  async updateContactMethod(
    methodId: string,
    updates: any
  ): Promise<ServiceResult<boolean>> {
    return this.withErrorHandling(async () => {
      // KnowledgeGraphService takes (id, updates)
      const updateResult = await this.knowledgeGraphService.updateEntity(
        methodId,
        updates
      );

      return updateResult.success;
    }, 'updateContactMethod');
  }

  /**
   * Delete a contact method (email/phone)
   */
  async deleteContactMethod(methodId: string): Promise<ServiceResult<boolean>> {
    return this.withErrorHandling(async () => {
      // Fixed method signature - deleteEntity only takes one parameter
      const deleteResult =
        await this.knowledgeGraphService.deleteEntity(methodId);
      return deleteResult.success;
    }, 'deleteContactMethod');
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    await this.entityManager.shutdown();
    this.initialized = false;
    logger.info('ContactKnowledgeGraphAdapter shut down');
  }

  private parseEntityProperties(properties: any): any {
    if (typeof properties === 'string') {
      try {
        return JSON.parse(properties);
      } catch {
        return {};
      }
    }
    return properties || {};
  }
}
