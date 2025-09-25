/**
 * ContactRelationshipManager - Relationship Operations
 *
 * Manages relationships between contacts and other entities
 * in the Knowledge Graph architecture.
 */

import { logger } from '../../../utils/logger';
import { ServiceResult } from '../../../types/services';
import { Contact } from '../../../types/database';
import { Relation } from '../../../types/knowledgeGraph';
import { ServiceResultBuilder } from '../../../utils/ServiceResultBuilder';
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../../utils/serviceErrorHandler';
import { ContactEntityManager } from './ContactEntityManager';
import { ContactCoreService } from '../ContactCoreService';
import type KnowledgeGraphService from '../../KnowledgeGraphService';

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

export class ContactRelationshipManager {
  constructor(
    private entityManager: ContactEntityManager,
    private contactCore: ContactCoreService,
    private knowledgeGraphService: KnowledgeGraphService
  ) {}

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
        // Ensure both entities exist
        let from_entity_id = this.entityManager.getEntityMapping(fromContactId);
        if (!from_entity_id) {
          const createResult =
            await this.entityManager.createEntityFromContact(fromContactId);
          if (!createResult.success || !createResult.data) {
            return ServiceResultBuilder.error('Failed to create source entity');
          }
          from_entity_id = createResult.data.id;
        }

        let to_entity_id = this.entityManager.getEntityMapping(toContactId);
        if (!to_entity_id) {
          const createResult =
            await this.entityManager.createEntityFromContact(toContactId);
          if (!createResult.success || !createResult.data) {
            return ServiceResultBuilder.error('Failed to create target entity');
          }
          to_entity_id = createResult.data.id;
        }

        // Create relation
        const relationResult = await this.knowledgeGraphService.createRelation({
          from_entity_id,
          to_entity_id,
          relation_type: type,
          metadata: {
            fromContactId,
            toContactId,
          },
          source: 'manual' as const,
        });

        if (!relationResult.success) {
          return ServiceResultBuilder.error('Failed to create relationship');
        }

        logger.info('Created relationship between contacts');
        return relationResult;
      },
      createErrorContext('createRelationship', 'ContactRelationshipManager', {
        fromContactId,
        toContactId,
        type,
      }),
      'Relationship Creation'
    );
  }

  /**
   * Get all relationships for a contact
   */
  async getContactRelationships(
    contactId: string
  ): Promise<ServiceResult<Relation[]>> {
    return withServiceErrorHandling(
      async () => {
        const entity_id = this.entityManager.getEntityMapping(contactId);
        if (!entity_id) {
          return ServiceResultBuilder.success([]);
        }

        const result = await this.knowledgeGraphService.getRelations({
          entity_id,
        });
        if (!result.success) {
          return ServiceResultBuilder.success([]);
        }

        return result;
      },
      createErrorContext(
        'getContactRelationships',
        'ContactRelationshipManager',
        { contactId }
      ),
      'Relationship Retrieval'
    );
  }

  /**
   * Find contacts connected to a given contact
   */
  async findConnectedContacts(
    contactId: string,
    relationshipType?: string
  ): Promise<ServiceResult<Contact[]>> {
    return withServiceErrorHandling(
      async () => {
        const entity_id = this.entityManager.getEntityMapping(contactId);
        if (!entity_id) {
          return ServiceResultBuilder.success([]);
        }

        // Get relations
        const relationsResult = await this.knowledgeGraphService.getRelations({
          entity_id,
        });
        if (!relationsResult.success || !relationsResult.data) {
          return ServiceResultBuilder.success([]);
        }

        let relations = relationsResult.data;

        // Filter by type if specified
        if (relationshipType) {
          relations = relations.filter(
            (r) => r.relation_type === relationshipType
          );
        }

        // Get connected contact IDs
        const connectedContacts: Contact[] = [];
        const processedIds = new Set<string>();

        for (const relation of relations) {
          const connectedEntityId =
            relation.from_entity_id === entity_id
              ? relation.to_entity_id
              : relation.from_entity_id;

          // Find contact ID for this entity
          const connectedContactId =
            this.findContactIdByEntityId(connectedEntityId);

          if (connectedContactId && !processedIds.has(connectedContactId)) {
            processedIds.add(connectedContactId);
            const contactResult =
              await this.contactCore.getById(connectedContactId);
            if (contactResult.success && contactResult.data) {
              connectedContacts.push(contactResult.data);
            }
          }
        }

        return ServiceResultBuilder.success(connectedContacts);
      },
      createErrorContext(
        'findConnectedContacts',
        'ContactRelationshipManager',
        {
          contactId,
          relationshipType,
        }
      ),
      'Connected Contacts'
    );
  }

  private findContactIdByEntityId(entityId: string): string | undefined {
    // This is a simplified version - in production, we'd need reverse lookup
    // For now, we'll iterate through the map
    for (const [contactId, eId] of this.entityManager[
      'contactEntityMap'
    ].entries()) {
      if (eId === entityId) {
        return contactId;
      }
    }
    return undefined;
  }
}
