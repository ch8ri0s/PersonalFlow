// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity query sub-repository — owns filter / search / lookup /
 * existence / type-aggregation methods. Composed by
 * `EntityRepositoryFacade`. Phase 2.7 split.
 */

import { BaseEntitySliceRepository } from './BaseEntitySliceRepository';
import type { Entity } from '../../types/kg/entity.types';
import type { EntitySearchOptions } from '../interfaces/IEntityRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { logger } from '../../utils/logger';
import { mapRowToEntity } from '../helpers/EntityMapperHelper';
import * as SearchHelper from '../helpers/EntitySearchHelper';
import { filterCurrentRows } from '../helpers/CurrentStateFilterHelper';

export class EntityQueryRepository extends BaseEntitySliceRepository {
  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
  }

  async findByType(
    type: string,
    options?: Omit<EntitySearchOptions, 'type'>
  ): Promise<Entity[]> {
    const searchOptions: EntitySearchOptions = { ...options, type };
    return this.search(searchOptions);
  }

  async findByTypes(
    types: string[],
    options?: Omit<EntitySearchOptions, 'types'>
  ): Promise<Entity[]> {
    const searchOptions: EntitySearchOptions = { ...options, types };
    return this.search(searchOptions);
  }

  async search(options: EntitySearchOptions): Promise<Entity[]> {
    const { whereClause, params } = SearchHelper.buildSearchConditions(options);
    const orderByClause = this.buildOrderByClause(
      options.orderBy,
      options.orderDirection
    );
    const limitClause = this.buildLimitClause(options.limit, options.offset);

    const sql = `
      SELECT * FROM entities
      ${whereClause}
      ${orderByClause}
      ${limitClause.clause}
    `.trim();

    const allParams = [...params, ...limitClause.params];
    const rows = this.executeQuery<any>(sql, allParams);

    return rows.map((row) => mapRowToEntity(row));
  }

  async findByProperty(
    key: string,
    value: any,
    type?: string
  ): Promise<Entity[]> {
    const { whereClause, params } = SearchHelper.buildSinglePropertyConditions(
      key,
      value,
      type
    );
    const sql = `SELECT * FROM entities ${whereClause}`;
    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => mapRowToEntity(row));
  }

  async findByProperties(
    properties: Record<string, any>,
    type?: string
  ): Promise<Entity[]> {
    const { whereClause, params } = SearchHelper.buildPropertyConditions(
      properties,
      type
    );
    const sql = `SELECT * FROM entities ${whereClause}`;
    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => mapRowToEntity(row));
  }

  async findSimilar(
    _embedding: Buffer,
    _threshold: number = 0.7,
    _limit: number = 10
  ): Promise<Array<Entity & { similarity: number }>> {
    // Note: This is a placeholder for vector similarity search
    // In production, you'd use a proper vector database or SQLite vector extension
    logger.warn(
      'Vector similarity search not yet implemented - returning empty results'
    );
    return [];
  }

  async countByType(type: string): Promise<number> {
    return this.count({ type, is_current: 1 });
  }

  async getEntityTypes(): Promise<string[]> {
    const sql = `
      SELECT DISTINCT type FROM entities
      WHERE is_current = 1
      ORDER BY type
    `;

    const rows = this.executeQuery<{ type: string }>(sql);
    return rows.map((row) => row.type);
  }

  /**
   * Batch fetch entities by IDs with chunking.
   * Migrated from EntityBatchFetcher.batchGetEntities.
   *
   * WORKAROUND: better-sqlite3 bug — filters is_current in application code.
   */
  batchGetByIds(ids: string[]): Entity[] {
    if (ids.length === 0) return [];

    const uniqueIds = Array.from(new Set(ids));
    const chunkSize = 500;
    const allEntities: Entity[] = [];

    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');

      const rows = this.executeQuery<any>(
        `SELECT * FROM entities WHERE id IN (${placeholders})`,
        chunk
      );

      // WORKAROUND: better-sqlite3 bug — filter is_current via helper in application code.
      const activeRows = filterCurrentRows(rows);
      allEntities.push(...activeRows.map((row) => mapRowToEntity(row)));
    }

    return allEntities;
  }

  /**
   * Check if an entity exists and is active.
   * Migrated from RelationValidationHelper.verifyEntitiesExist (simplified).
   */
  entityExists(id: string): boolean {
    const sql = 'SELECT 1 FROM entities WHERE id = ? AND is_current = 1';
    const result = this.executeQueryOne(sql, [id]);
    return result !== null;
  }
}
