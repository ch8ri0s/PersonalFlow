// SPDX-License-Identifier: EUPL-1.2
/**
 * Relation query sub-repository — owns filter / search / lookup
 * methods that produce arrays or booleans without graph traversal.
 * Composed by `RelationRepositoryFacade`. Phase 2.6 split.
 */

import { BaseRelationSliceRepository } from './BaseRelationSliceRepository';
import type {
  Relation,
  RelationSearchOptions,
} from '../interfaces/IRelationRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import * as SearchHelper from '../helpers/RelationSearchHelper';
import { mapRowToRelation as mapRowToRelationHelper } from '../helpers/RelationMapperHelper';
import {
  filterCurrentRows,
  isCurrentRow,
} from '../helpers/CurrentStateFilterHelper';

export class RelationQueryRepository extends BaseRelationSliceRepository {
  constructor(db: IDatabaseAccess) {
    super(db, 'relations');
  }

  async findByEntityId(
    entityId: string,
    options?: Omit<RelationSearchOptions, 'from_entity_id' | 'to_entity_id'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      bidirectional: true, // Search both directions
    };

    let whereConditions: string[] = ['is_current = 1'];
    let params: any[] = [];

    // Bidirectional search
    whereConditions.push('(from_entity_id = ? OR to_entity_id = ?)');
    params.push(entityId, entityId);

    return SearchHelper.executeSearch({
      db: this.db,
      baseConditions: whereConditions,
      baseParams: params,
      options: searchOptions,
      buildOrderByClause: this.buildOrderByClause.bind(this),
      buildLimitClause: this.buildLimitClause.bind(this),
      mapRowToRelation: mapRowToRelationHelper,
    });
  }

  async findFromEntity(
    fromEntityId: string,
    options?: Omit<RelationSearchOptions, 'from_entity_id'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      from_entity_id: fromEntityId,
    };

    return this.search(searchOptions);
  }

  async findToEntity(
    toEntityId: string,
    options?: Omit<RelationSearchOptions, 'to_entity_id'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      to_entity_id: toEntityId,
    };

    return this.search(searchOptions);
  }

  async findByType(
    relationType: string,
    options?: Omit<RelationSearchOptions, 'relation_type'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      relation_type: relationType,
    };
    return this.search(searchOptions);
  }

  async findByTypes(
    relationTypes: string[],
    options?: Omit<RelationSearchOptions, 'relation_types'>
  ): Promise<Relation[]> {
    const searchOptions: RelationSearchOptions = {
      ...options,
      relation_types: relationTypes,
    };
    return this.search(searchOptions);
  }

  async search(options: RelationSearchOptions): Promise<Relation[]> {
    let whereConditions: string[] = [];
    let params: any[] = [];

    // Always filter by is_current unless including deleted
    if (!options.include_deleted) {
      whereConditions.push('is_current = 1');
    }

    return SearchHelper.executeSearch({
      db: this.db,
      baseConditions: whereConditions,
      baseParams: params,
      options,
      buildOrderByClause: this.buildOrderByClause.bind(this),
      buildLimitClause: this.buildLimitClause.bind(this),
      mapRowToRelation: mapRowToRelationHelper,
    });
  }

  /**
   * Query relations with flexible filters.
   * Migrated from QueryOperationsHelper.queryRelations.
   *
   * WORKAROUND: better-sqlite3 bug — filters is_current in application code.
   */
  queryRelations(options: {
    from_entity_id?: string;
    to_entity_id?: string;
    relation_type?: string;
    is_current?: boolean;
    limit?: number;
    offset?: number;
  }): Relation[] {
    let sql = 'SELECT * FROM relations WHERE 1=1';
    const params: any[] = [];

    if (options.from_entity_id) {
      sql += ' AND from_entity_id = ?';
      params.push(options.from_entity_id);
    }
    if (options.to_entity_id) {
      sql += ' AND to_entity_id = ?';
      params.push(options.to_entity_id);
    }
    if (options.relation_type) {
      sql += ' AND relation_type = ?';
      params.push(options.relation_type);
    }

    sql += ' ORDER BY created_at DESC';

    if (options.limit) {
      sql += ' LIMIT ?';
      params.push(options.limit);
    }
    if (options.offset) {
      sql += ' OFFSET ?';
      params.push(options.offset);
    }

    const rows = this.executeQuery<any>(sql, params);

    // WORKAROUND: better-sqlite3 bug — filter is_current via helper in application code.
    const filtered = filterCurrentRows(rows, options.is_current ?? true);

    return filtered.map((row) => mapRowToRelationHelper(row));
  }

  /**
   * Get all relationships for an entity in a given direction.
   * Migrated from QueryOperationsHelper.getEntityRelations.
   *
   * WORKAROUND: better-sqlite3 bug — filters is_current in application code.
   */
  getEntityRelationsByDirection(
    entityId: string,
    direction: 'incoming' | 'outgoing' | 'both'
  ): Relation[] {
    let sql: string;
    const params: any[] = [];

    if (direction === 'outgoing') {
      sql = 'SELECT * FROM relations WHERE from_entity_id = ?';
      params.push(entityId);
    } else if (direction === 'incoming') {
      sql = 'SELECT * FROM relations WHERE to_entity_id = ?';
      params.push(entityId);
    } else {
      sql =
        'SELECT * FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?)';
      params.push(entityId, entityId);
    }

    const rows = this.executeQuery<any>(sql, params);

    // WORKAROUND: better-sqlite3 bug — filter is_current via helper in application code.
    const filtered = filterCurrentRows(rows);
    return filtered.map((row) => mapRowToRelationHelper(row));
  }

  /**
   * Find active (is_current) relations for an entity in BOTH directions,
   * sorted by `properties.strength` DESC and capped at `limit`.
   *
   * Replaces EntitySearchService.fetchEntityRelations. The legacy SQL used
   * `ORDER BY strength DESC` but `relations` has NO `strength` column
   * (strength lives in the properties JSON), so ordering was undefined /
   * unsupported. This honors the INTENT by sorting in JS on
   * `properties.strength ?? 0`. `strength` is surfaced on each returned
   * relation for parity with the previous RowTransformers mapping.
   *
   * WORKAROUND: better-sqlite3 bug — is_current is filtered in app code via
   * getEntityRelationsByDirection.
   */
  findActiveForEntity(
    entityId: string,
    limit = 10
  ): Array<Relation & { strength?: number }> {
    const relations = this.getEntityRelationsByDirection(entityId, 'both');

    const withStrength = relations.map((relation) => ({
      ...relation,
      strength: (relation.properties as Record<string, any> | undefined)
        ?.strength as number | undefined,
    }));

    withStrength.sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0));

    return withStrength.slice(0, limit);
  }

  /**
   * Check if a specific relationship exists (active).
   * Migrated from QueryOperationsHelper.relationExists.
   *
   * WORKAROUND: better-sqlite3 bug — filters is_current in application code.
   */
  relationExists(from: string, to: string, type: string): boolean {
    const sql = `
      SELECT is_current FROM relations
      WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?
      LIMIT 1
    `;
    const row = this.executeQueryOne<{ is_current: number }>(sql, [
      from,
      to,
      type,
    ]);
    // WORKAROUND: better-sqlite3 bug — check is_current via helper in application code.
    return isCurrentRow(row);
  }
}
