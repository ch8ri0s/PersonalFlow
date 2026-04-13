// SPDX-License-Identifier: EUPL-1.2
/**
 * DegreeConnectionHelper - SQL queries and transformation for connection degrees
 *
 * Story 3.6: Explore 2nd and 3rd Degree Connections
 *
 * Extracted from NetworkSearchService to comply with max-lines ESLint rule.
 */

import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { Entity } from '../../EntityService.types';
import { RowTransformers } from './RowTransformers';

export interface ConnectionDegreeStats {
  degree1: number;
  degree2: number;
  degree3: number;
}

export interface DegreeConnection {
  entity: Entity;
  degree: 1 | 2 | 3;
  viaEntities: Entity[];
  viaRelations: string[];
}

export interface DegreeConnectionResult {
  connections: DegreeConnection[];
  total: number;
  hasMore: boolean;
}

export interface DegreeConnectionOptions {
  limit: number;
  offset: number;
}

/**
 * Helper class for degree connection queries
 */
export class DegreeConnectionHelper {
  constructor(private db: IDatabaseAccess) {}

  /** Shared CTE fragment for first-degree connections */
  private static readonly FIRST_DEGREE_CTE = `
    first_degree AS (
      SELECT DISTINCT CASE WHEN from_entity_id = ? THEN to_entity_id ELSE from_entity_id END as entity_id
      FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
    )`;

  /** Shared CTE fragment for second-degree connections (requires first_degree CTE) */
  private static readonly SECOND_DEGREE_CTE = `
    second_degree AS (
      SELECT DISTINCT
        CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END as entity_id
      FROM first_degree fd
      JOIN relations r2 ON (r2.from_entity_id = fd.entity_id OR r2.to_entity_id = fd.entity_id)
      WHERE r2.is_current = 1
        AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END != ?
        AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
    )`;

  /** Count 1st degree (direct) connections */
  getFirstDegreeCount(entityId: string): number {
    const sql = `
      SELECT COUNT(DISTINCT CASE WHEN from_entity_id = ? THEN to_entity_id ELSE from_entity_id END) as count
      FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
    `;
    const result = this.db.db.prepare(sql).get(entityId, entityId, entityId) as
      | { count: number }
      | undefined;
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
      WITH ${DegreeConnectionHelper.FIRST_DEGREE_CTE},
      second_degree_targets AS (
        SELECT DISTINCT CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END as target_id
        FROM first_degree fd
        JOIN relations r2 ON (r2.from_entity_id = fd.entity_id OR r2.to_entity_id = fd.entity_id)
        WHERE r2.is_current = 1
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END != ?
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
      )
      SELECT COUNT(DISTINCT target_id) as total FROM second_degree_targets
    `;
    const result = this.db.db
      .prepare(sql)
      .get(entityId, entityId, entityId, entityId) as
      | { total: number }
      | undefined;
    return result?.total ?? 0;
  }

  private getSecondDegreeRows(
    entityId: string,
    limit: number,
    offset: number
  ): any[] {
    const sql = `
      WITH ${DegreeConnectionHelper.FIRST_DEGREE_CTE},
      second_degree AS (
        SELECT DISTINCT
          CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END as target_id,
          fd.entity_id as via_id, r2.relation_type as via_relation
        FROM first_degree fd
        JOIN relations r2 ON (r2.from_entity_id = fd.entity_id OR r2.to_entity_id = fd.entity_id)
        WHERE r2.is_current = 1
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END != ?
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
      )
      SELECT sd.target_id, sd.via_id, sd.via_relation,
        e_target.entity_type as target_type, e_target.properties as target_properties,
        e_via.entity_type as via_type, e_via.properties as via_properties
      FROM second_degree sd
      JOIN entities e_target ON e_target.id = sd.target_id AND e_target.is_current = 1
      JOIN entities e_via ON e_via.id = sd.via_id AND e_via.is_current = 1
      GROUP BY sd.target_id LIMIT ? OFFSET ?
    `;
    return this.db.db
      .prepare(sql)
      .all(entityId, entityId, entityId, entityId, limit, offset) as any[];
  }

  private transformSecondDegreeRows(rows: any[]): DegreeConnection[] {
    return rows.map((row) => ({
      entity: RowTransformers.rowToEntity({
        id: row.target_id,
        entity_type: row.target_type,
        properties: row.target_properties,
        is_current: 1,
      }),
      degree: 2 as const,
      viaEntities: [
        RowTransformers.rowToEntity({
          id: row.via_id,
          entity_type: row.via_type,
          properties: row.via_properties,
          is_current: 1,
        }),
      ],
      viaRelations: [row.via_relation],
    }));
  }

  private getThirdDegreeConnectionsCount(entityId: string): number {
    const sql = `
      WITH ${DegreeConnectionHelper.FIRST_DEGREE_CTE},
      ${DegreeConnectionHelper.SECOND_DEGREE_CTE},
      third_degree AS (
        SELECT DISTINCT CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END as target_id
        FROM second_degree sd
        JOIN relations r3 ON (r3.from_entity_id = sd.entity_id OR r3.to_entity_id = sd.entity_id)
        WHERE r3.is_current = 1
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END != ?
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END NOT IN (SELECT entity_id FROM second_degree)
      )
      SELECT COUNT(DISTINCT target_id) as total FROM third_degree
    `;
    const result = this.db.db
      .prepare(sql)
      .get(entityId, entityId, entityId, entityId, entityId) as
      | { total: number }
      | undefined;
    return result?.total ?? 0;
  }

  private getThirdDegreeRows(
    entityId: string,
    limit: number,
    offset: number
  ): any[] {
    // Third degree rows need via_id and relation_type columns, so use extended second_degree CTE
    const sql = `
      WITH ${DegreeConnectionHelper.FIRST_DEGREE_CTE},
      second_degree AS (
        SELECT DISTINCT
          CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END as entity_id,
          fd.entity_id as via1_id, r2.relation_type as rel1_type
        FROM first_degree fd
        JOIN relations r2 ON (r2.from_entity_id = fd.entity_id OR r2.to_entity_id = fd.entity_id)
        WHERE r2.is_current = 1
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END != ?
          AND CASE WHEN r2.from_entity_id = fd.entity_id THEN r2.to_entity_id ELSE r2.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
      ),
      third_degree AS (
        SELECT DISTINCT
          CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END as target_id,
          sd.via1_id, sd.entity_id as via2_id, sd.rel1_type, r3.relation_type as rel2_type
        FROM second_degree sd
        JOIN relations r3 ON (r3.from_entity_id = sd.entity_id OR r3.to_entity_id = sd.entity_id)
        WHERE r3.is_current = 1
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END != ?
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END NOT IN (SELECT entity_id FROM first_degree)
          AND CASE WHEN r3.from_entity_id = sd.entity_id THEN r3.to_entity_id ELSE r3.from_entity_id END NOT IN (SELECT entity_id FROM second_degree)
      )
      SELECT td.target_id, td.via1_id, td.via2_id, td.rel1_type, td.rel2_type,
        e_target.entity_type as target_type, e_target.properties as target_properties,
        e_via1.entity_type as via1_type, e_via1.properties as via1_properties,
        e_via2.entity_type as via2_type, e_via2.properties as via2_properties
      FROM third_degree td
      JOIN entities e_target ON e_target.id = td.target_id AND e_target.is_current = 1
      JOIN entities e_via1 ON e_via1.id = td.via1_id AND e_via1.is_current = 1
      JOIN entities e_via2 ON e_via2.id = td.via2_id AND e_via2.is_current = 1
      GROUP BY td.target_id LIMIT ? OFFSET ?
    `;
    return this.db.db
      .prepare(sql)
      .all(
        entityId,
        entityId,
        entityId,
        entityId,
        entityId,
        limit,
        offset
      ) as any[];
  }

  private transformThirdDegreeRows(rows: any[]): DegreeConnection[] {
    return rows.map((row) => ({
      entity: RowTransformers.rowToEntity({
        id: row.target_id,
        entity_type: row.target_type,
        properties: row.target_properties,
        is_current: 1,
      }),
      degree: 3 as const,
      viaEntities: [
        RowTransformers.rowToEntity({
          id: row.via1_id,
          entity_type: row.via1_type,
          properties: row.via1_properties,
          is_current: 1,
        }),
        RowTransformers.rowToEntity({
          id: row.via2_id,
          entity_type: row.via2_type,
          properties: row.via2_properties,
          is_current: 1,
        }),
      ],
      viaRelations: [row.rel1_type, row.rel2_type],
    }));
  }
}
