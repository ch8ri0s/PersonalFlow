// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphConnectionRepository - graph-traversal CTE queries for degree connections
 *
 * Story 3.6: Explore 2nd and 3rd Degree Connections
 *
 * Read-only traversal repository. Owns the multi-degree connection CTEs that
 * have no natural home on EntityRepository / RelationRepository. Routes all
 * SQLite access through BaseRepository's cached prepared statements +
 * performance-monitored executeQuery / executeQueryOne (no direct
 * `db.db.prepare`).
 *
 * The CTEs read both `relations` and `entities`; the BaseRepository
 * `tableName` ('relations') is only consumed by the default CRUD helpers,
 * which this repository does not use — it is a harmless anchor.
 */

import {
  notKnownPersonallyMarkerSql,
  visibleRelationTypeSql,
} from '../types/kg/hiddenKinds';
import { BaseRepository } from './BaseRepository';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type { Entity } from '../services/kg/EntityService.types';
import { RowTransformers } from '../services/kg/search/helpers/RowTransformers';
import type {
  ConnectionDegreeStats,
  DegreeConnection,
  DegreeConnectionResult,
  DegreeConnectionOptions,
} from '../services/kg/SearchService.types';

// These degree/connection result types are defined in SearchService.types
// (canonical leaf home) and re-exported here for backward compatibility.
export type {
  ConnectionDegreeStats,
  DegreeConnection,
  DegreeConnectionResult,
  DegreeConnectionOptions,
};

interface SecondDegreeRow {
  target_id: string;
  via_id: string;
  via_relation: string;
  target_type: string;
  target_name: string | null;
  target_properties: string;
  via_type: string;
  via_name: string | null;
  via_properties: string;
}

interface ThirdDegreeRow {
  target_id: string;
  via1_id: string;
  via2_id: string;
  rel1_type: string;
  rel2_type: string;
  target_type: string;
  target_name: string | null;
  target_properties: string;
  via1_type: string;
  via1_name: string | null;
  via1_properties: string;
  via2_type: string;
  via2_name: string | null;
  via2_properties: string;
}

/**
 * Read-only repository for degree connection (graph traversal) queries.
 */
export class GraphConnectionRepository extends BaseRepository<Entity> {
  constructor(db: IDatabaseAccess) {
    super(db, 'relations');
  }

  /** Shared CTE fragment for first-degree connections */
  private static readonly FIRST_DEGREE_CTE = `
    first_degree AS (
      SELECT DISTINCT CASE WHEN from_entity_id = ? THEN to_entity_id ELSE from_entity_id END as entity_id
      FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1 AND ${visibleRelationTypeSql()} AND ${notKnownPersonallyMarkerSql()}
    )`;

  /** Shared CTE fragment for second-degree connections (requires first_degree CTE) */
  private static readonly SECOND_DEGREE_CTE = `
    second_degree AS (
      SELECT DISTINCT
        CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END as entity_id
      FROM first_degree fd
      JOIN relations r2 ON (r2.from_entity_id = fd.entity_id OR r2.to_entity_id = fd.entity_id)
      WHERE r2.is_current = 1 AND ${visibleRelationTypeSql('r2.relation_type')} AND ${notKnownPersonallyMarkerSql('r2')}
        AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END != ?
        AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
    )`;

  /** Count 1st degree (direct) connections */
  getFirstDegreeCount(entityId: string): number {
    const sql = `
      SELECT COUNT(DISTINCT CASE WHEN from_entity_id = ? THEN to_entity_id ELSE from_entity_id END) as count
      FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1 AND ${visibleRelationTypeSql()} AND ${notKnownPersonallyMarkerSql()}
    `;
    const result = this.executeQueryOne<{ count: number }>(sql, [
      entityId,
      entityId,
      entityId,
    ]);
    return result?.count ?? 0;
  }

  /** Count 2nd degree connections (delegates to shared count query) */
  getSecondDegreeCount(entityId: string): number {
    return this.getSecondDegreeConnectionsCount(entityId);
  }

  /** Count 3rd degree connections (delegates to shared count query) */
  getThirdDegreeCount(entityId: string): number {
    return this.getThirdDegreeConnectionsCount(entityId);
  }

  /** Get all degree stats */
  getDegreeStats(entityId: string): ConnectionDegreeStats {
    return {
      degree1: this.getFirstDegreeCount(entityId),
      degree2: this.getSecondDegreeCount(entityId),
      degree3: this.getThirdDegreeCount(entityId),
    };
  }

  /** Get 2nd degree connections with pagination */
  getSecondDegreeConnections(
    entityId: string,
    limit: number,
    offset: number
  ): DegreeConnectionResult {
    const total = this.getSecondDegreeConnectionsCount(entityId);
    const rows = this.getSecondDegreeRows(entityId, limit, offset);
    const connections = this.transformSecondDegreeRows(rows);
    return { connections, total, hasMore: offset + limit < total };
  }

  /** Get 3rd degree connections with pagination */
  getThirdDegreeConnections(
    entityId: string,
    limit: number,
    offset: number
  ): DegreeConnectionResult {
    const total = this.getThirdDegreeConnectionsCount(entityId);
    const rows = this.getThirdDegreeRows(entityId, limit, offset);
    const connections = this.transformThirdDegreeRows(rows);
    return { connections, total, hasMore: offset + limit < total };
  }

  private getSecondDegreeConnectionsCount(entityId: string): number {
    const sql = `
      WITH ${GraphConnectionRepository.FIRST_DEGREE_CTE},
      second_degree_targets AS (
        SELECT DISTINCT CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END as target_id
        FROM first_degree fd
        JOIN relations r2 ON (r2.from_entity_id = fd.entity_id OR r2.to_entity_id = fd.entity_id)
        WHERE r2.is_current = 1 AND ${visibleRelationTypeSql('r2.relation_type')} AND ${notKnownPersonallyMarkerSql('r2')}
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END != ?
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
      )
      SELECT COUNT(DISTINCT target_id) as total FROM second_degree_targets
    `;
    const result = this.executeQueryOne<{ total: number }>(sql, [
      entityId,
      entityId,
      entityId,
      entityId,
    ]);
    return result?.total ?? 0;
  }

  private getSecondDegreeRows(
    entityId: string,
    limit: number,
    offset: number
  ): SecondDegreeRow[] {
    const sql = `
      WITH ${GraphConnectionRepository.FIRST_DEGREE_CTE},
      second_degree AS (
        SELECT DISTINCT
          CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END as target_id,
          fd.entity_id as via_id, r2.relation_type as via_relation
        FROM first_degree fd
        JOIN relations r2 ON (r2.from_entity_id = fd.entity_id OR r2.to_entity_id = fd.entity_id)
        WHERE r2.is_current = 1 AND ${visibleRelationTypeSql('r2.relation_type')} AND ${notKnownPersonallyMarkerSql('r2')}
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END != ?
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
      )
      SELECT sd.target_id, sd.via_id, sd.via_relation,
        e_target.type as target_type, e_target.name as target_name, e_target.properties as target_properties,
        e_via.type as via_type, e_via.name as via_name, e_via.properties as via_properties
      FROM second_degree sd
      JOIN entities e_target ON e_target.id = sd.target_id AND e_target.is_current = 1
      JOIN entities e_via ON e_via.id = sd.via_id AND e_via.is_current = 1
      GROUP BY sd.target_id LIMIT ? OFFSET ?
    `;
    return this.executeQuery<SecondDegreeRow>(sql, [
      entityId,
      entityId,
      entityId,
      entityId,
      limit,
      offset,
    ]);
  }

  private transformSecondDegreeRows(
    rows: SecondDegreeRow[]
  ): DegreeConnection[] {
    return rows.map((row) => ({
      entity: RowTransformers.rowToEntity({
        id: row.target_id,
        type: row.target_type,
        name: row.target_name,
        properties: row.target_properties,
        is_current: 1,
      }),
      degree: 2 as const,
      viaEntities: [
        RowTransformers.rowToEntity({
          id: row.via_id,
          type: row.via_type,
          name: row.via_name,
          properties: row.via_properties,
          is_current: 1,
        }),
      ],
      viaRelations: [row.via_relation],
    }));
  }

  private getThirdDegreeConnectionsCount(entityId: string): number {
    const sql = `
      WITH ${GraphConnectionRepository.FIRST_DEGREE_CTE},
      ${GraphConnectionRepository.SECOND_DEGREE_CTE},
      third_degree AS (
        SELECT DISTINCT CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END as target_id
        FROM second_degree sd
        JOIN relations r3 ON (r3.from_entity_id = sd.entity_id OR r3.to_entity_id = sd.entity_id)
        WHERE r3.is_current = 1 AND ${visibleRelationTypeSql('r3.relation_type')} AND ${notKnownPersonallyMarkerSql('r3')}
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END != ?
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END NOT IN (SELECT entity_id FROM second_degree)
      )
      SELECT COUNT(DISTINCT target_id) as total FROM third_degree
    `;
    const result = this.executeQueryOne<{ total: number }>(sql, [
      entityId,
      entityId,
      entityId,
      entityId,
      entityId,
    ]);
    return result?.total ?? 0;
  }

  private getThirdDegreeRows(
    entityId: string,
    limit: number,
    offset: number
  ): ThirdDegreeRow[] {
    // Third degree rows need via_id and relation_type columns, so use extended second_degree CTE
    const sql = `
      WITH ${GraphConnectionRepository.FIRST_DEGREE_CTE},
      second_degree AS (
        SELECT DISTINCT
          CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END as entity_id,
          fd.entity_id as via1_id, r2.relation_type as rel1_type
        FROM first_degree fd
        JOIN relations r2 ON (r2.from_entity_id = fd.entity_id OR r2.to_entity_id = fd.entity_id)
        WHERE r2.is_current = 1 AND ${visibleRelationTypeSql('r2.relation_type')} AND ${notKnownPersonallyMarkerSql('r2')}
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END != ?
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
      ),
      third_degree AS (
        SELECT DISTINCT
          CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END as target_id,
          sd.via1_id, sd.entity_id as via2_id, sd.rel1_type, r3.relation_type as rel2_type
        FROM second_degree sd
        JOIN relations r3 ON (r3.from_entity_id = sd.entity_id OR r3.to_entity_id = sd.entity_id)
        WHERE r3.is_current = 1 AND ${visibleRelationTypeSql('r3.relation_type')} AND ${notKnownPersonallyMarkerSql('r3')}
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END != ?
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END NOT IN (SELECT entity_id FROM second_degree)
      )
      SELECT td.target_id, td.via1_id, td.via2_id, td.rel1_type, td.rel2_type,
        e_target.type as target_type, e_target.name as target_name, e_target.properties as target_properties,
        e_via1.type as via1_type, e_via1.name as via1_name, e_via1.properties as via1_properties,
        e_via2.type as via2_type, e_via2.name as via2_name, e_via2.properties as via2_properties
      FROM third_degree td
      JOIN entities e_target ON e_target.id = td.target_id AND e_target.is_current = 1
      JOIN entities e_via1 ON e_via1.id = td.via1_id AND e_via1.is_current = 1
      JOIN entities e_via2 ON e_via2.id = td.via2_id AND e_via2.is_current = 1
      GROUP BY td.target_id LIMIT ? OFFSET ?
    `;
    return this.executeQuery<ThirdDegreeRow>(sql, [
      entityId,
      entityId,
      entityId,
      entityId,
      entityId,
      limit,
      offset,
    ]);
  }

  private transformThirdDegreeRows(rows: ThirdDegreeRow[]): DegreeConnection[] {
    return rows.map((row) => ({
      entity: RowTransformers.rowToEntity({
        id: row.target_id,
        type: row.target_type,
        name: row.target_name,
        properties: row.target_properties,
        is_current: 1,
      }),
      degree: 3 as const,
      viaEntities: [
        RowTransformers.rowToEntity({
          id: row.via1_id,
          type: row.via1_type,
          name: row.via1_name,
          properties: row.via1_properties,
          is_current: 1,
        }),
        RowTransformers.rowToEntity({
          id: row.via2_id,
          type: row.via2_type,
          name: row.via2_name,
          properties: row.via2_properties,
          is_current: 1,
        }),
      ],
      viaRelations: [row.rel1_type, row.rel2_type],
    }));
  }

  // ---------------------------------------------------------------------------
  // Read-only traversal repository: BaseRepository's CRUD abstracts are not
  // supported. Per the project's "abstract-base stub tax" guidance these are
  // deliberate throwing stubs, not dead code.
  // ---------------------------------------------------------------------------

  async create(): Promise<Entity> {
    throw new Error('not supported: read-only graph repository');
  }

  async createMany(): Promise<Entity[]> {
    throw new Error('not supported: read-only graph repository');
  }

  async findById(): Promise<Entity | null> {
    throw new Error('not supported: read-only graph repository');
  }

  async findByIds(): Promise<Entity[]> {
    throw new Error('not supported: read-only graph repository');
  }

  async update(): Promise<Entity | null> {
    throw new Error('not supported: read-only graph repository');
  }

  async delete(): Promise<boolean> {
    throw new Error('not supported: read-only graph repository');
  }
}
