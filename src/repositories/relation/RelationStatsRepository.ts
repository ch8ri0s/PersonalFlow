// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation statistics sub-repository — owns count / existence / type
 * aggregation methods plus soft-delete-by-entity bulk lifecycle.
 * Composed by `RelationRepositoryFacade`. Phase 2.6 split.
 */

import {
  notKnownPersonallyMarkerSql,
  visibleRelationTypeSql,
} from '../../types/kg/hiddenKinds';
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
         AND ${visibleRelationTypeSql()}
         AND ${notKnownPersonallyMarkerSql()}
       GROUP BY relation_type`,
      [entityId]
    );

    // Count incoming relationships
    const incomingResult = this.executeQueryOne<{ count: number }>(
      `SELECT COUNT(*) as count
       FROM relations
       WHERE to_entity_id = ? AND is_current = 1
         AND ${visibleRelationTypeSql()}
         AND ${notKnownPersonallyMarkerSql()}`,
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

  /**
   * Count direct (depth-1) connections grouped by relation type, counting
   * relations in either direction (from or to the entity). Soft-deleted
   * relations (is_current = 0) are excluded.
   * Migrated from NetworkSearchService.getNetworkStats.
   */
  getBidirectionalCountByType(
    entityId: string
  ): Array<{ relation_type: string; count: number }> {
    return this.executeQuery<{ relation_type: string; count: number }>(
      `SELECT relation_type, COUNT(*) as count
       FROM relations
       WHERE (from_entity_id = ? OR to_entity_id = ?)
         AND is_current = 1
         AND ${visibleRelationTypeSql()}
         AND ${notKnownPersonallyMarkerSql()}
       GROUP BY relation_type`,
      [entityId, entityId]
    );
  }

  /**
   * Count distinct second-degree (depth-2) connections for an entity via a
   * self-join CTE, excluding the source entity itself. Soft-deleted relations
   * (is_current = 0) are excluded. Returns 0 when there are no matches.
   * Migrated from NetworkSearchService.getNetworkStats.
   */
  getSecondDegreeConnectionCount(entityId: string): number {
    const result = this.executeQueryOne<{ depth2_count: number }>(
      `SELECT COUNT(DISTINCT CASE
         WHEN r2.from_entity_id = r1.to_entity_id THEN r2.to_entity_id
         WHEN r2.to_entity_id = r1.to_entity_id THEN r2.from_entity_id
         WHEN r2.from_entity_id = r1.from_entity_id THEN r2.to_entity_id
         WHEN r2.to_entity_id = r1.from_entity_id THEN r2.from_entity_id
       END) as depth2_count
       FROM relations r1
       JOIN relations r2 ON (
         (r1.to_entity_id = r2.from_entity_id OR r1.to_entity_id = r2.to_entity_id) OR
         (r1.from_entity_id = r2.from_entity_id OR r1.from_entity_id = r2.to_entity_id)
       )
       WHERE (r1.from_entity_id = ? OR r1.to_entity_id = ?)
         AND r1.is_current = 1
         AND r2.is_current = 1
         AND ${visibleRelationTypeSql('r1.relation_type')}
         AND ${visibleRelationTypeSql('r2.relation_type')}
         AND ${notKnownPersonallyMarkerSql('r1')}
         AND ${notKnownPersonallyMarkerSql('r2')}
         AND r2.from_entity_id != ?
         AND r2.to_entity_id != ?`,
      [entityId, entityId, entityId, entityId]
    );

    return result?.depth2_count ?? 0;
  }
}
