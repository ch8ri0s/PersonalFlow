/**
 * ContactNetworkManager - Network Graph Operations
 *
 * Manages network graph queries and transformations
 * for contacts in the Knowledge Graph architecture.
 */

import { logger } from '../../../utils/logger';
import { ServiceResult } from '../../../types/services';
import { Entity, EntityType } from '../../../types/knowledgeGraph';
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

export class ContactNetworkManager {
  constructor(
    private entityManager: ContactEntityManager,
    private contactCore: ContactCoreService,
    private knowledgeGraphService: KnowledgeGraphService
  ) {}

  /**
   * Get the network graph for a contact
   */
  async getContactNetwork(
    contactId: string,
    depth: number = 2
  ): Promise<ServiceResult<NetworkGraph>> {
    return withServiceErrorHandling(
      async () => {
        const entity_id = this.entityManager.getEntityMapping(contactId);
        if (!entity_id) {
          return ServiceResultBuilder.success({
            nodes: [],
            edges: [],
            depth: 0,
          });
        }

        // Get network from Knowledge Graph
        const networkResult = await this.knowledgeGraphService.getEntityNetwork(
          entity_id,
          depth
        );
        if (!networkResult.success || !networkResult.data) {
          return ServiceResultBuilder.success({
            nodes: [],
            edges: [],
            depth: 0,
          });
        }

        const network = networkResult.data;

        // Transform to NetworkGraph format
        const nodes = await this.transformNodesToGraph(network.entities);
        const edges = this.transformEdgesToGraph(network.relations);

        return ServiceResultBuilder.success({
          nodes,
          edges,
          depth,
        });
      },
      createErrorContext('getContactNetwork', 'ContactNetworkManager', {
        contactId,
        depth,
      }),
      'Network Graph'
    );
  }

  private async transformNodesToGraph(
    entities: Entity[]
  ): Promise<NetworkGraph['nodes']> {
    const nodes: NetworkGraph['nodes'] = [];

    for (const entity of entities) {
      const node = await this.createNodeFromEntity(entity);
      nodes.push(node);
    }

    return nodes;
  }

  private async createNodeFromEntity(
    entity: Entity
  ): Promise<NetworkGraph['nodes'][0]> {
    let type: 'contact' | 'company' | 'entity' = 'entity';
    let label = entity.name;
    let data = entity;

    // Determine type based on entity
    if (entity.type === EntityType.PERSON && entity.properties?.contactId) {
      type = 'contact';
      // Try to get contact data
      const contactResult = await this.contactCore.getById(
        entity.properties.contactId
      );
      if (contactResult.success && contactResult.data) {
        data = contactResult.data as any;
        label = this.formatContactName(contactResult.data);
      }
    } else if (entity.type === EntityType.ORGANIZATION) {
      type = 'company';
      label = entity.name;
    }

    return {
      id: entity.id,
      type,
      label,
      data,
    };
  }

  private formatContactName(contact: any): string {
    return `${contact.first_name} ${contact.last_name}`.trim();
  }

  private transformEdgesToGraph(relations: any[]): NetworkGraph['edges'] {
    return relations.map((relation) => ({
      id: relation.id,
      source: relation.from_entity_id,
      target: relation.to_entity_id,
      type: relation.relation_type,
      label: this.formatRelationType(relation.relation_type),
      weight: relation.metadata?.weight || 1,
    }));
  }

  private formatRelationType(type: string): string {
    // Convert snake_case to Title Case
    return type
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }
}
