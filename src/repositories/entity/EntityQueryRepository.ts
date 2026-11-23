// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity query sub-repository — owns filter / search / lookup /
 * existence / type-aggregation methods. Composed by
 * `EntityRepositoryFacade`. Phase 2.7 split.
 */

import { visibleEntityTypeSql } from '../../types/kg/hiddenKinds';
import {
  agentHiddenEmployerIdsSql,
  type AgentReadScope,
} from '../../types/kg/agentReadScope';
import {
  agentScopedByIdsSql,
  agentScopedSearchScoredSql,
} from './agentScopedEntityQueries';
import { BaseEntitySliceRepository } from './BaseEntitySliceRepository';
import type { Entity } from '../../types/kg/entity.types';
import type { EntitySearchOptions } from '../interfaces/IEntityRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { logger } from '../../utils/logger';
import { GAP_DISPOSITION_OBSERVATION_TYPE } from '../ObservationRepository';
import { mapRowToEntity } from '../helpers/EntityMapperHelper';
import * as SearchHelper from '../helpers/EntitySearchHelper';
// Phase 2: these methods were migrated verbatim from EntitySearchService, which
// owned the SQL + a redundant prepared-statement cache. RowTransformers.rowToEntity
// is reused (not mapRowToEntity) to preserve the exact legacy row shape
// (valid_from/valid_to, raw is_current). Precedent: GraphConnectionRepository.
import { RowTransformers } from '../../services/kg/search/helpers/RowTransformers';
import {
  CompanyDashboardHelper,
  type CompanyDashboardOptions,
  type CompanyDashboardItem,
} from '../../services/kg/search/helpers/CompanyDashboardHelper';

/**
 * Options for {@link EntityQueryRepository.searchScored}. Mirrors the keyword
 * search contract previously inlined in EntitySearchService.executeSearchQuery.
 */
export interface ScoredSearchOptions {
  query: string;
  entity_types?: string[];
  limit?: number;
  offset?: number;
  confidence_threshold?: number;
}

/**
 * Structural query DSL for {@link EntityQueryRepository.searchByEntityQuery}.
 * Matches the shape of the service-layer `EntityQuery` so callers can pass it
 * directly without coupling this repository to the service type.
 */
export interface EntityQueryOptions {
  type?: string | string[];
  name_contains?: string;
  confidence_min?: number;
  source?: string | string[];
  has_observations?: boolean;
  limit?: number;
  offset?: number;
  order_by?: string;
  order_direction?: string;
}

// ORDER BY allowlist for searchByEntityQuery. Non-allowlisted columns fall back
// to `created_at DESC` (silent fallback preserves legacy service behavior — does
// NOT throw like BaseRepository.buildOrderByClause).
const ALLOWED_ORDER_COLUMNS = new Set([
  'name',
  'type',
  'created_at',
  'updated_at',
  'confidence',
]);
const ALLOWED_ORDER_DIRECTIONS = new Set(['ASC', 'DESC']);

/**
 * Gap dispositions (Story 49.4) are UI state stored as observations; they must
 * not make a contact match `has_observations`.
 */
const NOT_GAP_DISPOSITION = ` AND observation_type != '${GAP_DISPOSITION_OBSERVATION_TYPE}'`;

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
   */
  batchGetByIds(ids: string[], agent_scope?: AgentReadScope): Entity[] {
    if (ids.length === 0) return [];

    const uniqueIds = Array.from(new Set(ids));
    const chunkSize = 500;
    const allEntities: Entity[] = [];

    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');

      const rows = this.executeQuery<any>(
        agent_scope
          ? agentScopedByIdsSql('e.*', placeholders)
          : `SELECT * FROM entities WHERE id IN (${placeholders}) AND is_current = 1`,
        chunk
      );

      allEntities.push(...rows.map((row) => mapRowToEntity(row)));
    }

    return allEntities;
  }

  /**
   * Story 72.5 (D2): the in-scope entities of `ids`, without the contacts
   * whose company is hidden. Semantic hits use it: their stored vector can
   * encode the company text.
   */
  batchGetAgentCompanyVisible(
    ids: string[],
    agent_scope: AgentReadScope
  ): Entity[] {
    if (ids.length === 0) return [];
    const uniqueIds = Array.from(new Set(ids));
    const hidden = agentHiddenEmployerIdsSql(agent_scope);
    const entities: Entity[] = [];
    for (let i = 0; i < uniqueIds.length; i += 500) {
      const chunk = uniqueIds.slice(i, i + 500);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = this.executeQuery<Record<string, unknown>>(
        `${agentScopedByIdsSql('e.*', placeholders)} AND e.id NOT IN (${hidden.sql})`,
        [...chunk, ...hidden.params]
      );
      entities.push(...rows.map((row) => mapRowToEntity(row)));
    }
    return entities;
  }

  /**
   * Story 72.5 (D2): the ids in `ids` of contacts whose company is hidden
   * (current `works_at` to a hidden entity, or D7 legacy company text).
   */
  getAgentHiddenEmployerIds(
    ids: readonly string[],
    agent_scope: AgentReadScope
  ): Set<string> {
    const found = new Set<string>();
    const uniqueIds = Array.from(new Set(ids));
    const hidden = agentHiddenEmployerIdsSql(agent_scope);
    for (let i = 0; i < uniqueIds.length; i += 500) {
      const chunk = uniqueIds.slice(i, i + 500);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = this.executeQuery<{ id: string }>(
        `SELECT h.from_entity_id AS id FROM (${hidden.sql}) h WHERE h.from_entity_id IN (${placeholders})`,
        [...hidden.params, ...chunk]
      );
      for (const row of rows) found.add(row.id);
    }
    return found;
  }

  /**
   * Stored type of each current entity in `ids`, without loading the row
   * (no properties parse, no embedding BLOB). Missing ids are absent.
   */
  getTypesByIds(
    ids: readonly string[],
    agent_scope?: AgentReadScope
  ): Map<string, string> {
    const types = new Map<string, string>();
    const uniqueIds = Array.from(new Set(ids));
    const chunkSize = 500;

    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = this.executeQuery<{ id: string; type: string }>(
        agent_scope
          ? agentScopedByIdsSql('e.id, e.type', placeholders)
          : `SELECT id, type FROM entities WHERE id IN (${placeholders}) AND is_current = 1`,
        chunk
      );
      for (const row of rows) types.set(row.id, row.type);
    }

    return types;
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

  /**
   * Scored keyword search across entities (name + properties LIKE match).
   * Migrated verbatim from EntitySearchService.executeSearchQuery so the
   * scoring (10 / 5 / 1), is_current / confidence filtering, dynamic type
   * IN-list, ordering and pagination semantics are preserved exactly.
   *
   * NOTE: the LIKE pattern is intentionally UNescaped to match the legacy
   * behavior (no wildcard escaping). Synchronous, mirroring batchGetByIds.
   */
  searchScored(
    options: ScoredSearchOptions,
    agent_scope?: AgentReadScope
  ): Array<{ entity: Entity; score: number }> {
    const {
      query,
      entity_types,
      limit = 50,
      offset = 0,
      confidence_threshold = 0.1,
    } = options;
    if (agent_scope) {
      const scoped = agentScopedSearchScoredSql(
        { query, entity_types, limit, offset, confidence_threshold },
        agent_scope
      );
      return this.executeQuery<Record<string, unknown> & { score: number }>(
        scoped.sql,
        scoped.params
      ).map((row) => ({
        entity: mapRowToEntity(row),
        score: row.score,
      }));
    }

    let sql = `
      SELECT DISTINCT e.*,
             CASE
               WHEN e.name LIKE ? THEN 10
               WHEN json_extract(e.properties, '$') LIKE ? THEN 5
               ELSE 1
             END as score
      FROM entities e
      WHERE e.is_current = 1
        AND e.confidence >= ?
        AND (e.name LIKE ? OR json_extract(e.properties, '$') LIKE ?)
        AND ${visibleEntityTypeSql('e.type')}
    `;

    const params: any[] = [
      `%${query}%`,
      `%${query}%`,
      confidence_threshold,
      `%${query}%`,
      `%${query}%`,
    ];

    if (entity_types && entity_types.length > 0) {
      sql += ` AND e.type IN (${entity_types.map(() => '?').join(',')})`;
      params.push(...entity_types);
    }

    sql += ` ORDER BY score DESC, e.name ASC LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => ({
      entity: mapRowToEntity(row),
      score: row.score,
    }));
  }

  /**
   * Search entities using the structural EntityQuery DSL. Every filter and
   * the pagination run in SQL.
   *
   * This used to materialize ALL current entities (SELECT * including the
   * embedding BLOB), then filter type and paginate in JavaScript, citing a
   * "better-sqlite3-multiple-ciphers WHERE type = ? bug". The bug does not
   * reproduce on the production driver (and {@link search} and
   * {@link findByJsonProperty} always filtered type in SQL in this very
   * class); the workaround made every DSL search O(table size). The
   * embedding BLOB (~1.5 KB/row) is excluded from the projection — search
   * results feed lists and IPC responses, none of which read it.
   */
  searchByEntityQuery(query: EntityQueryOptions): Entity[] {
    const { baseSQL, baseParams } = this.buildEntityQuerySQL(query);
    const rows = this.executeQuery<any>(baseSQL, baseParams);
    return rows.map((row) => mapRowToEntity(row));
  }

  private buildEntityQuerySQL(query: EntityQueryOptions): {
    baseSQL: string;
    baseParams: any[];
  } {
    let baseSQL = `SELECT id, type, name, properties, confidence, source,
             is_current, created_at, updated_at, deleted_at,
             created_by, updated_by
      FROM entities WHERE is_current = 1`;
    const baseParams: any[] = [];

    baseSQL = this.addTypeFilter(query, baseSQL, baseParams);
    baseSQL = this.addNameFilter(query, baseSQL, baseParams);
    baseSQL = this.addConfidenceFilter(query, baseSQL, baseParams);
    baseSQL = this.addSourceFilter(query, baseSQL, baseParams);
    baseSQL = this.addObservationsFilter(query, baseSQL);
    baseSQL = this.addOrdering(query, baseSQL);
    baseSQL = this.addPagination(query, baseSQL, baseParams);

    return { baseSQL, baseParams };
  }

  private addTypeFilter(
    query: EntityQueryOptions,
    baseSQL: string,
    baseParams: any[]
  ): string {
    if (query.type) {
      const types = Array.isArray(query.type) ? query.type : [query.type];
      baseParams.push(...types);
      return baseSQL + ` AND type IN (${types.map(() => '?').join(',')})`;
    }
    return baseSQL;
  }

  private addPagination(
    query: EntityQueryOptions,
    baseSQL: string,
    baseParams: any[]
  ): string {
    if (query.limit) {
      baseParams.push(query.limit, query.offset || 0);
      return baseSQL + ` LIMIT ? OFFSET ?`;
    }
    return baseSQL;
  }

  private addNameFilter(
    query: EntityQueryOptions,
    baseSQL: string,
    baseParams: any[]
  ): string {
    if (query.name_contains) {
      baseParams.push(`%${query.name_contains}%`);
      return baseSQL + ` AND name LIKE ?`;
    }
    return baseSQL;
  }

  private addConfidenceFilter(
    query: EntityQueryOptions,
    baseSQL: string,
    baseParams: any[]
  ): string {
    if (query.confidence_min !== undefined) {
      baseParams.push(query.confidence_min);
      return baseSQL + ` AND confidence >= ?`;
    }
    return baseSQL;
  }

  private addSourceFilter(
    query: EntityQueryOptions,
    baseSQL: string,
    baseParams: any[]
  ): string {
    if (query.source) {
      const sources = Array.isArray(query.source)
        ? query.source
        : [query.source];
      baseParams.push(...sources);
      return baseSQL + ` AND source IN (${sources.map(() => '?').join(',')})`;
    }
    return baseSQL;
  }

  private addObservationsFilter(
    query: EntityQueryOptions,
    baseSQL: string
  ): string {
    if (query.has_observations !== undefined) {
      if (query.has_observations) {
        return (
          baseSQL +
          ` AND EXISTS (SELECT 1 FROM observations WHERE entity_id = entities.id${NOT_GAP_DISPOSITION})`
        );
      }
      return (
        baseSQL +
        ` AND NOT EXISTS (SELECT 1 FROM observations WHERE entity_id = entities.id${NOT_GAP_DISPOSITION})`
      );
    }
    return baseSQL;
  }

  private addOrdering(query: EntityQueryOptions, baseSQL: string): string {
    if (query.order_by && ALLOWED_ORDER_COLUMNS.has(query.order_by)) {
      const direction =
        query.order_direction &&
        ALLOWED_ORDER_DIRECTIONS.has(query.order_direction.toUpperCase())
          ? query.order_direction
          : 'DESC';
      return baseSQL + ` ORDER BY ${query.order_by} ${direction}`;
    }
    return baseSQL + ` ORDER BY created_at DESC`;
  }

  /**
   * Find entities by an exact JSON property-path match. Migrated from
   * EntitySearchService.findByProperty (Phase 2). `propertyPath` MUST already be
   * sanitized by the caller (EntitySearchHelpers.validatePropertyPath); this
   * method owns only the json_extract equality, the SQLite boolean 1/0 coercion
   * and the created_at DESC ordering. Synchronous, mirroring searchScored.
   */
  findByJsonProperty(
    entityType: string,
    propertyPath: string,
    value: any
  ): Entity[] {
    // SQLite json_extract returns 1/0 for booleans — coerce JS booleans to match.
    const sqlValue = typeof value === 'boolean' ? (value ? 1 : 0) : value;
    const sql = `
      SELECT * FROM entities
      WHERE type = ?
        AND is_current = 1
        AND json_extract(properties, ?) = ?
      ORDER BY created_at DESC
    `;
    const rows = this.executeQuery<any>(sql, [
      entityType,
      '$.' + propertyPath,
      sqlValue,
    ]);
    return rows.map((row) => RowTransformers.rowToEntity(row));
  }

  /**
   * Find entities by exact first + last name (case-insensitive, trimmed).
   * Migrated from EntitySearchService.searchByExactName (Phase 2).
   */
  findByExactName(
    firstName: string,
    lastName: string,
    entityType: string
  ): Entity[] {
    const sql = `
      SELECT * FROM entities
      WHERE type = ?
        AND is_current = 1
        AND LOWER(json_extract(properties, '$.first_name')) = LOWER(?)
        AND LOWER(json_extract(properties, '$.last_name')) = LOWER(?)
      ORDER BY created_at DESC
    `;
    const rows = this.executeQuery<any>(sql, [
      entityType,
      firstName.trim(),
      lastName.trim(),
    ]);
    return rows.map((row) => RowTransformers.rowToEntity(row));
  }

  /**
   * Aggregated company dashboard rows (single JOIN + GROUP BY). Migrated from
   * EntitySearchService.getCompanyDashboard (Phase 2); owns SQL build, execution
   * and the DTO transform via CompanyDashboardHelper.
   */
  getCompanyDashboard(
    options: CompanyDashboardOptions
  ): CompanyDashboardItem[] {
    const { sql, params } = CompanyDashboardHelper.buildDashboardSQL(options);
    const rows = this.executeQuery<any>(sql, params);
    return CompanyDashboardHelper.transformToCompanyDashboardItems(rows);
  }
}
