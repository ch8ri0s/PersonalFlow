// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity tag sub-repository — owns tag-specific aggregation queries
 * (Tag entities with usage counts, distinct-tag extraction from
 * Contact/Company `properties.tags` arrays). Composed by
 * `EntityRepositoryFacade`. Phase 2.7 split.
 */

import { BaseEntitySliceRepository } from './BaseEntitySliceRepository';
import type { Entity } from '../../types/kg/entity.types';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { mapRowToEntity } from '../helpers/EntityMapperHelper';

export class EntityTagRepository extends BaseEntitySliceRepository {
  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
  }

  /**
   * Get tag entities with usage counts (number of active tagged_with relations).
   * Used by tag:list handler.
   */
  getTagsWithUsageCount(options?: {
    sortBy?: 'usage_count' | 'name';
    order?: 'ASC' | 'DESC';
    limit?: number;
  }): Array<Entity & { usage_count: number }> {
    const sortBy = options?.sortBy === 'name' ? 'e.name' : 'usage_count';
    const order = options?.order === 'ASC' ? 'ASC' : 'DESC';
    const limit = options?.limit ?? 50;

    const sql = `
      SELECT e.id, e.type, e.name, e.properties, e.is_current,
             e.created_at, e.updated_at,
             COUNT(r.id) as usage_count
      FROM entities e
      LEFT JOIN relations r ON r.to_entity_id = e.id
        AND r.relation_type = 'tagged_with' AND r.is_current = 1
      WHERE e.type = 'Tag' AND e.is_current = 1
      GROUP BY e.id
      ORDER BY ${sortBy} ${order}
      LIMIT ?
    `;

    const rows = this.executeQuery<any>(sql, [limit]);
    return rows.map((row) => ({
      ...mapRowToEntity(row),
      usage_count: row.usage_count,
    }));
  }

  /**
   * Search Tag entities by name (case-insensitive substring match).
   * Used by the tag:search handler.
   *
   * Distinct from `getTagsWithUsageCount`, which is a usage-ranked listing
   * capped at a page size: resolving a tag name through that listing silently
   * fails for any tag outside the window, which is the bug this query exists
   * to avoid. Exact matches are ordered first so a caller looking for one
   * specific tag finds it at the head of the list.
   */
  searchTagsByName(options: {
    query: string;
    limit?: number;
  }): Array<Entity & { usage_count: number }> {
    const limit = options.limit ?? 50;
    const query = options.query.trim();

    const sql = `
      SELECT e.id, e.type, e.name, e.properties, e.is_current,
             e.created_at, e.updated_at,
             COUNT(r.id) as usage_count
      FROM entities e
      LEFT JOIN relations r ON r.to_entity_id = e.id
        AND r.relation_type = 'tagged_with' AND r.is_current = 1
      WHERE e.type = 'Tag' AND e.is_current = 1
        AND LOWER(e.name) LIKE LOWER(?)
      GROUP BY e.id
      ORDER BY CASE WHEN LOWER(e.name) = LOWER(?) THEN 0 ELSE 1 END,
               usage_count DESC
      LIMIT ?
    `;

    const rows = this.executeQuery<any>(sql, [`%${query}%`, query, limit]);
    return rows.map((row) => ({
      ...mapRowToEntity(row),
      usage_count: row.usage_count,
    }));
  }

  /**
   * Get unique tags from Contact/Company entities' properties.tags arrays.
   * Used by contact:getAvailableTags handler.
   */
  getAvailableTags(options?: { search?: string; limit?: number }): string[] {
    const limit = options?.limit ?? 50;
    const searchClause = options?.search
      ? 'AND LOWER(json_each.value) LIKE LOWER(?)'
      : '';
    const params: any[] = options?.search
      ? [`%${options.search}%`, limit]
      : [limit];

    const sql = `
      WITH extracted_tags AS (
        SELECT DISTINCT json_each.value as tag
        FROM entities,
             json_each(json_extract(entities.properties, '$.tags'))
        WHERE entities.type IN ('Contact', 'Company')
          AND entities.deleted_at IS NULL
          AND entities.is_current = 1
          AND json_valid(entities.properties)
          AND json_type(entities.properties, '$.tags') = 'array'
          AND json_each.value IS NOT NULL
          ${searchClause}
      )
      SELECT tag FROM extracted_tags
      ORDER BY tag ASC
      LIMIT ?
    `;

    const rows = this.executeQuery<{ tag: string }>(sql, params);
    return rows.map((row) => row.tag).filter(Boolean);
  }

  /**
   * Count total unique tags from Contact/Company entities.
   */
  getAvailableTagCount(search?: string): number {
    const searchClause = search
      ? 'AND LOWER(json_each.value) LIKE LOWER(?)'
      : '';
    const params = search ? [`%${search}%`] : [];

    const sql = `
      SELECT COUNT(DISTINCT json_each.value) as total
      FROM entities,
           json_each(json_extract(entities.properties, '$.tags'))
      WHERE entities.type IN ('Contact', 'Company')
        AND entities.deleted_at IS NULL
        AND entities.is_current = 1
        AND json_valid(entities.properties)
        AND json_type(entities.properties, '$.tags') = 'array'
        AND json_each.value IS NOT NULL
        ${searchClause}
    `;

    const result = this.executeQueryOne<{ total: number }>(sql, params);
    return result?.total ?? 0;
  }
}
