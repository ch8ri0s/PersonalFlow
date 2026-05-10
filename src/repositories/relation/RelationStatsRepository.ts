// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation statistics sub-repository — owns count / existence / type
 * aggregation methods plus soft-delete-by-entity bulk lifecycle.
 * Composed by `RelationRepositoryFacade`. Phase 2.6 split.
 */

import { BaseRelationSliceRepository } from './BaseRelationSliceRepository';
import type { Relation } from '../interfaces/IRelationRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import * as SearchHelper from '../helpers/RelationSearchHelper';
import { mapRowToRelation as mapRowToRelationHelper } from '../helpers/RelationMapperHelper';

export class RelationStatsRepository extends BaseRelationSliceRepository {
  constructor(db: IDatabaseAccess) {
    super(db, 'relations');
  }

  async findDeleted(entityId?: string): Promise<Relation[]> {
    return SearchHelper.findDeleted(this.db, entityId, mapRowToRelationHelper);
  }

  async deleteAllForEntity(entityId: string): Promise<number> {
    return SearchHelper.deleteAllForEntity(this.db, entityId);
  }

  async countByEntity(entityId: string): Promise<number> {
    return SearchHelper.countByEntity(this.db, entityId);
  }

  async countByType(relationType: string): Promise<number> {
    return this.count({ relation_type: relationType, is_current: 1 });
  }

  async getRelationTypes(): Promise<string[]> {
    return SearchHelper.getRelationTypes(this.db);
  }

  async existsBetween(
    fromEntityId: string,
    toEntityId: string,
    relationType?: string
  ): Promise<boolean> {
    return SearchHelper.existsBetween(
      this.db,
      fromEntityId,
      toEntityId,
      relationType
    );
  }

  /**
   * Get relationship statistics for an entity.
   * Migrated from RelationshipQueryService.getRelationshipStats.
   */
  getRelationshipStats(entityId: string): {
    total: number;
    byType: Record<string, number>;
    incoming: number;
    outgoing: number;
  } {
    // Count outgoing relationships by type
    const outgoingRows = this.executeQuery<{
      relation_type: string;
      count: number;
    }>(
      `SELECT relation_type, COUNT(*) as count
       FROM relations
       WHERE from_entity_id = ? AND is_current = 1
       GROUP BY relation_type`,
      [entityId]
    );

    // Count incoming relationships
    const incomingResult = this.executeQueryOne<{ count: number }>(
      `SELECT COUNT(*) as count
       FROM relations
       WHERE to_entity_id = ? AND is_current = 1`,
      [entityId]
    );

    const byType: Record<string, number> = {};
    let outgoingCount = 0;
    for (const row of outgoingRows) {
      byType[row.relation_type] = row.count;
      outgoingCount += row.count;
    }

    const incomingCount = incomingResult?.count ?? 0;

    return {
      total: outgoingCount + incomingCount,
      byType,
      incoming: incomingCount,
      outgoing: outgoingCount,
    };
  }
}
