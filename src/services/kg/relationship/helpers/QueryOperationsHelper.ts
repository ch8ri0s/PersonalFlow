// SPDX-License-Identifier: EUPL-1.2
import type { RelationRepository } from '../../../../repositories/RelationRepository';
import type { AgentReadScope } from '../../../../types/kg/agentReadScopeToken';
import type {
  Relation,
  QueryRelationOptions,
  RelationType,
} from '../../RelationshipService.types';

/**
 * Helper class for query operations on relationships.
 * Delegates to RelationRepository for all database access.
 */
export class QueryOperationsHelper {
  /**
   * Query relationships with filters
   */
  async queryRelations(
    relationRepo: RelationRepository,
    options: QueryRelationOptions,
    _rowToRelation: (row: any) => Relation
  ): Promise<Relation[]> {
    // Delegate to repository — it handles the is_current workaround internally
    return relationRepo.queryRelations(options) as unknown as Relation[];
  }

  /**
   * Get all relationships for an entity
   */
  async getEntityRelations(
    relationRepo: RelationRepository,
    entityId: string,
    direction: 'incoming' | 'outgoing' | 'both',
    _rowToRelation: (row: any) => Relation,
    agent_scope?: AgentReadScope
  ): Promise<Relation[]> {
    return relationRepo.getEntityRelationsByDirection(
      entityId,
      direction,
      agent_scope
    ) as unknown as Relation[];
  }

  /**
   * Check if relationship exists
   */
  async relationExists(
    relationRepo: RelationRepository,
    from: string,
    to: string,
    _type: RelationType | string
  ): Promise<boolean> {
    return relationRepo.relationExists(from, to, _type);
  }
}
