/**
 * ContactKnowledgeGraphAdapter - KG Integration Layer
 *
 * Clean separation of Knowledge Graph concerns from core contact operations.
 * Handles entity creation, synchronization, observations, and graph queries.
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { Contact } from '../../types/database';
import {
  Entity,
  Observation,
  Relation,
  CreateObservationRequest,
  EntityType
} from '../../types/knowledgeGraph';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { withServiceErrorHandling, createErrorContext } from '../../utils/serviceErrorHandler';
import { BaseService } from '../BaseService';
import { ContactCoreService } from './ContactCoreService';
import type KnowledgeGraphService from '../../services/KnowledgeGraphService';

export interface NetworkGraph {
  nodes: Array<{
    id: string;
    type: 'contact' | 'company' | 'entity';
    label: string;
    data: any;
  }>;
  edges: Array<{
    id: string;
    source: string;
    target: string;
    type: string;
    label: string;
    weight?: number;
  }>;
  depth: number;
}

export interface ContactEntity {
  contactId: string;
  entityId: string;
  isPrimary: boolean;
  createdAt: string;
  syncedAt: string;
}

/**
 * Adapter service for Knowledge Graph integration
 */
export class ContactKnowledgeGraphAdapter extends BaseService {
  private initialized = false;
  private contactEntityMap: Map<string, string> = new Map();

  constructor(
    private contactCore: ContactCoreService,
    private knowledgeGraphService: KnowledgeGraphService
  ) {
    super();
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      await this.contactCore.initialize();
      // Load existing contact-entity mappings
      await this.loadContactEntityMappings();
      this.initialized = true;
      logger.info('ContactKnowledgeGraphAdapter initialized');
    } catch (error) {
      logger.error('ContactKnowledgeGraphAdapter initialization failed', { error });
      throw error;
    }
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  private async loadContactEntityMappings(): Promise<void> {
    try {
      // Load mappings from KG service if available
      const entitiesResult = await this.knowledgeGraphService.searchEntities({
        type: EntityType.PERSON,
        limit: 1000
      });

      if (entitiesResult.success && entitiesResult.data) {
        for (const entity of entitiesResult.data) {
          if (entity.metadata?.contactId) {
            this.contactEntityMap.set(entity.metadata.contactId, entity.id);
          }
        }
      }

      logger.info(`Loaded ${this.contactEntityMap.size} contact-entity mappings`);
    } catch (error) {
      logger.warn('Failed to load contact-entity mappings', { error });
    }
  }

  // ============================================
  // Entity Management
  // ============================================

  /**
   * Create a Knowledge Graph entity from a contact
   */
  async createEntityFromContact(contactId: string): Promise<ServiceResult<Entity>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Check if entity already exists
        const existing = this.contactEntityMap.get(contactId);
        if (existing) {
          const entityResult = await this.knowledgeGraphService.getEntity(existing);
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
        const entityResult = await this.knowledgeGraphService.createPersonFromContact(contact);
        if (!entityResult.success || !entityResult.data) {
          return ServiceResultBuilder.error('Failed to create entity');
        }

        const entity = entityResult.data;

        // Store mapping
        this.contactEntityMap.set(contactId, entity.id);

        // Add initial observations
        await this.addInitialObservations(entity.id, contact);

        logger.info('Created entity from contact', { contactId, entityId: entity.id });
        return ServiceResultBuilder.success(entity);
      },
      createErrorContext('createEntityFromContact', 'ContactKnowledgeGraphAdapter', { contactId }),
      'Entity Creation'
    );
  }

  /**
   * Sync contact data with its Knowledge Graph entity
   */
  async syncContactWithEntity(contactId: string): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Get entity ID
        const entityId = this.contactEntityMap.get(contactId);
        if (!entityId) {
          // Create entity if it doesn't exist
          const createResult = await this.createEntityFromContact(contactId);
          if (!createResult.success) {
            return ServiceResultBuilder.error('Failed to create or find entity');
          }
          return ServiceResultBuilder.success(undefined);
        }

        // Get latest contact data
        const contactResult = await this.contactCore.getById(contactId);
        if (!contactResult.success || !contactResult.data) {
          return ServiceResultBuilder.error('Contact not found');
        }

        const contact = contactResult.data;

        // Update entity
        const updateResult = await this.knowledgeGraphService.updateEntity(entityId, {
          name: `${contact.first_name} ${contact.last_name}`.trim(),
          attributes: {
            email: contact.email,
            phone: contact.phone,
            company: contact.company,
            jobTitle: contact.job_title,
            linkedinUrl: contact.linkedin_url,
            location: [contact.city, contact.state, contact.country]
              .filter(Boolean)
              .join(', ') || undefined
          },
          metadata: {
            ...contact.metadata,
            contactId,
            lastSyncedAt: new Date().toISOString()
          }
        });

        if (!updateResult.success) {
          return ServiceResultBuilder.error('Failed to update entity');
        }

        logger.info('Synced contact with entity', { contactId, entityId });
        return ServiceResultBuilder.success(undefined);
      },
      createErrorContext('syncContactWithEntity', 'ContactKnowledgeGraphAdapter', { contactId }),
      'Entity Sync'
    );
  }

  /**
   * Get the Knowledge Graph entity for a contact
   */
  async getEntityForContact(contactId: string): Promise<ServiceResult<Entity | null>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const entityId = this.contactEntityMap.get(contactId);
        if (!entityId) {
          return ServiceResultBuilder.success(null);
        }

        const entityResult = await this.knowledgeGraphService.getEntity(entityId);
        if (!entityResult.success) {
          // Remove invalid mapping
          this.contactEntityMap.delete(contactId);
          return ServiceResultBuilder.success(null);
        }

        return entityResult;
      },
      createErrorContext('getEntityForContact', 'ContactKnowledgeGraphAdapter', { contactId }),
      'Entity Retrieval'
    );
  }

  // ============================================
  // Observations
  // ============================================

  /**
   * Add an observation to a contact's entity
   */
  async addObservation(
    contactId: string,
    observation: string,
    type: string = 'general'
  ): Promise<ServiceResult<Observation>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Ensure entity exists
        let entityId = this.contactEntityMap.get(contactId);
        if (!entityId) {
          const createResult = await this.createEntityFromContact(contactId);
          if (!createResult.success || !createResult.data) {
            return ServiceResultBuilder.error('Failed to create or find entity');
          }
          entityId = createResult.data.id;
        }

        // Create observation
        const observationRequest: CreateObservationRequest = {
          entityId,
          type,
          content: observation,
          timestamp: new Date().toISOString(),
          metadata: {
            source: 'contact_adapter',
            contactId
          }
        };

        const result = await this.knowledgeGraphService.createObservation(observationRequest);
        if (!result.success) {
          return ServiceResultBuilder.error('Failed to create observation');
        }

        logger.info('Added observation to contact entity', { contactId, entityId, type });
        return result;
      },
      createErrorContext('addObservation', 'ContactKnowledgeGraphAdapter', {
        contactId,
        observation,
        type
      }),
      'Observation Creation'
    );
  }

  /**
   * Get all observations for a contact
   */
  async getObservations(contactId: string): Promise<ServiceResult<Observation[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const entityId = this.contactEntityMap.get(contactId);
        if (!entityId) {
          return ServiceResultBuilder.success([]);
        }

        const result = await this.knowledgeGraphService.getEntityObservations(entityId);
        if (!result.success) {
          return ServiceResultBuilder.success([]);
        }

        return result;
      },
      createErrorContext('getObservations', 'ContactKnowledgeGraphAdapter', { contactId }),
      'Observation Retrieval'
    );
  }

  private async addInitialObservations(entityId: string, contact: Contact): Promise<void> {
    const observations: CreateObservationRequest[] = [];

    // Add job information as observation
    if (contact.job_title && contact.company) {
      observations.push({
        entityId,
        type: 'employment',
        content: `Works as ${contact.job_title} at ${contact.company}`,
        timestamp: new Date().toISOString(),
        metadata: {
          source: 'contact_import',
          jobTitle: contact.job_title,
          company: contact.company
        }
      });
    }

    // Add contact methods as observations
    if (contact.email) {
      observations.push({
        entityId,
        type: 'contact_method',
        content: `Email: ${contact.email}`,
        timestamp: new Date().toISOString(),
        metadata: {
          source: 'contact_import',
          method: 'email',
          value: contact.email
        }
      });
    }

    if (contact.phone) {
      observations.push({
        entityId,
        type: 'contact_method',
        content: `Phone: ${contact.phone}`,
        timestamp: new Date().toISOString(),
        metadata: {
          source: 'contact_import',
          method: 'phone',
          value: contact.phone
        }
      });
    }

    // Add notes as observation
    if (contact.notes) {
      observations.push({
        entityId,
        type: 'note',
        content: contact.notes,
        timestamp: new Date().toISOString(),
        metadata: {
          source: 'contact_import'
        }
      });
    }

    // Create all observations
    for (const obs of observations) {
      try {
        await this.knowledgeGraphService.createObservation(obs);
      } catch (error) {
        logger.warn('Failed to create initial observation', { error, observation: obs });
      }
    }
  }

  // ============================================
  // Relationships in Graph
  // ============================================

  /**
   * Create a relationship between two contacts
   */
  async createRelationship(
    fromContactId: string,
    toContactId: string,
    type: string
  ): Promise<ServiceResult<Relation>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        // Ensure both entities exist
        let fromEntityId = this.contactEntityMap.get(fromContactId);
        if (!fromEntityId) {
          const createResult = await this.createEntityFromContact(fromContactId);
          if (!createResult.success || !createResult.data) {
            return ServiceResultBuilder.error('Failed to create source entity');
          }
          fromEntityId = createResult.data.id;
        }

        let toEntityId = this.contactEntityMap.get(toContactId);
        if (!toEntityId) {
          const createResult = await this.createEntityFromContact(toContactId);
          if (!createResult.success || !createResult.data) {
            return ServiceResultBuilder.error('Failed to create target entity');
          }
          toEntityId = createResult.data.id;
        }

        // Create relation
        const relationResult = await this.knowledgeGraphService.createRelation({
          fromEntityId,
          toEntityId,
          type,
          metadata: {
            source: 'contact_adapter',
            fromContactId,
            toContactId
          }
        });

        if (!relationResult.success) {
          return ServiceResultBuilder.error('Failed to create relationship');
        }

        logger.info('Created relationship between contacts', {
          fromContactId,
          toContactId,
          type
        });

        return relationResult;
      },
      createErrorContext('createRelationship', 'ContactKnowledgeGraphAdapter', {
        fromContactId,
        toContactId,
        type
      }),
      'Relationship Creation'
    );
  }

  /**
   * Get all relationships for a contact
   */
  async getContactRelationships(contactId: string): Promise<ServiceResult<Relation[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const entityId = this.contactEntityMap.get(contactId);
        if (!entityId) {
          return ServiceResultBuilder.success([]);
        }

        const result = await this.knowledgeGraphService.getEntityRelations(entityId);
        if (!result.success) {
          return ServiceResultBuilder.success([]);
        }

        return result;
      },
      createErrorContext('getContactRelationships', 'ContactKnowledgeGraphAdapter', { contactId }),
      'Relationship Retrieval'
    );
  }

  // ============================================
  // Graph Queries
  // ============================================

  /**
   * Get the network graph for a contact
   */
  async getContactNetwork(contactId: string, depth: number = 2): Promise<ServiceResult<NetworkGraph>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const entityId = this.contactEntityMap.get(contactId);
        if (!entityId) {
          return ServiceResultBuilder.success({
            nodes: [],
            edges: [],
            depth: 0
          });
        }

        // Get network from Knowledge Graph
        const networkResult = await this.knowledgeGraphService.getEntityNetwork(entityId, depth);
        if (!networkResult.success || !networkResult.data) {
          return ServiceResultBuilder.success({
            nodes: [],
            edges: [],
            depth: 0
          });
        }

        const network = networkResult.data;

        // Transform to NetworkGraph format
        const nodes = await this.transformNodesToGraph(network.entities);
        const edges = this.transformEdgesToGraph(network.relations);

        return ServiceResultBuilder.success({
          nodes,
          edges,
          depth
        });
      },
      createErrorContext('getContactNetwork', 'ContactKnowledgeGraphAdapter', { contactId, depth }),
      'Network Graph'
    );
  }

  private async transformNodesToGraph(entities: Entity[]): Promise<NetworkGraph['nodes']> {
    const nodes: NetworkGraph['nodes'] = [];

    for (const entity of entities) {
      let type: 'contact' | 'company' | 'entity' = 'entity';
      let label = entity.name;
      let data = entity;

      // Determine type based on entity
      if (entity.type === EntityType.PERSON && entity.metadata?.contactId) {
        type = 'contact';
        // Try to get contact data
        const contactResult = await this.contactCore.getById(entity.metadata.contactId);
        if (contactResult.success && contactResult.data) {
          data = contactResult.data;
          label = `${contactResult.data.first_name} ${contactResult.data.last_name}`.trim();
        }
      } else if (entity.type === EntityType.ORGANIZATION) {
        type = 'company';
        label = entity.name;
      }

      nodes.push({
        id: entity.id,
        type,
        label,
        data
      });
    }

    return nodes;
  }

  private transformEdgesToGraph(relations: Relation[]): NetworkGraph['edges'] {
    return relations.map(relation => ({
      id: relation.id,
      source: relation.fromEntityId,
      target: relation.toEntityId,
      type: relation.type,
      label: this.formatRelationType(relation.type),
      weight: relation.metadata?.weight || 1
    }));
  }

  private formatRelationType(type: string): string {
    // Convert snake_case to Title Case
    return type
      .split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  /**
   * Find contacts connected to a given contact
   */
  async findConnectedContacts(contactId: string, relationshipType?: string): Promise<ServiceResult<Contact[]>> {
    return withServiceErrorHandling(
      async () => {
        await this.ensureInitialized();

        const entityId = this.contactEntityMap.get(contactId);
        if (!entityId) {
          return ServiceResultBuilder.success([]);
        }

        // Get relations
        const relationsResult = await this.knowledgeGraphService.getEntityRelations(entityId);
        if (!relationsResult.success || !relationsResult.data) {
          return ServiceResultBuilder.success([]);
        }

        let relations = relationsResult.data;

        // Filter by type if specified
        if (relationshipType) {
          relations = relations.filter(r => r.type === relationshipType);
        }

        // Get connected contact IDs
        const connectedContacts: Contact[] = [];
        const processedIds = new Set<string>();

        for (const relation of relations) {
          const connectedEntityId = relation.fromEntityId === entityId
            ? relation.toEntityId
            : relation.fromEntityId;

          // Find contact ID for this entity
          let connectedContactId: string | undefined;
          for (const [cId, eId] of this.contactEntityMap.entries()) {
            if (eId === connectedEntityId) {
              connectedContactId = cId;
              break;
            }
          }

          if (connectedContactId && !processedIds.has(connectedContactId)) {
            processedIds.add(connectedContactId);
            const contactResult = await this.contactCore.getById(connectedContactId);
            if (contactResult.success && contactResult.data) {
              connectedContacts.push(contactResult.data);
            }
          }
        }

        return ServiceResultBuilder.success(connectedContacts);
      },
      createErrorContext('findConnectedContacts', 'ContactKnowledgeGraphAdapter', {
        contactId,
        relationshipType
      }),
      'Connected Contacts'
    );
  }

  /**
   * Shutdown service
   */
  async shutdown(): Promise<void> {
    this.contactEntityMap.clear();
    this.initialized = false;
    logger.info('ContactKnowledgeGraphAdapter shut down');
  }
}