// SPDX-License-Identifier: EUPL-1.2
/**
 * Merge History Repository
 *
 * ARCHITECTURE DECISION:
 * Merge history stored in dedicated table (not Knowledge Graph) because:
 * 1. Audit trail requirements (compliance, time-series queries by merged_at/merged_by)
 * 2. Undo functionality requires fast lookup by target_entity_id
 * 3. Complex JSON fields (field_selections, relationship_handling) updated atomically
 * 4. Reporting queries (merge statistics, user activity) need indexed access
 * 5. Matches PersonalFlow precedent (operational metadata in specialized tables)
 *
 * See: /specs/002-dedup-merge-optimization/plan.md (Complexity Tracking section)
 *
 * @module MergeHistoryRepository
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { logger } from '../utils/logger';
import { truncateId } from '../utils/formatId';
import { BaseRepository } from './BaseRepository';

/**
 * Merge History entity
 */
export interface MergeHistory {
  id: string;

  // Source entities (deleted/archived after merge)
  source_entity_ids: string[]; // JSON array parsed
  source_entity_type: 'Contact' | 'Company';

  // Target entity (result of merge)
  target_entity_id: string;

  // Merge selections
  field_selections: Record<string, string>; // {field: sourceEntityId}
  relationship_handling: Record<string, string> | null; // {relationType: strategy}

  // Metadata
  merged_by: string;
  merged_at: string;
  merge_strategy: 'manual' | 'auto' | 'ai_assisted';

  // Undo support
  is_undone: boolean;
  undone_at: string | null;
  undone_by: string | null;
  undo_reason: string | null;

  // Audit trail
  duplicate_group_id: string | null;

  // Human-readable names (resolved at query time, not stored)
  source_entity_names?: string[];
  target_entity_name?: string;
}

/**
 * Create data for merge history
 */
export interface CreateMergeHistoryData {
  id: string;
  source_entity_ids: string[];
  source_entity_type: 'Contact' | 'Company';
  target_entity_id: string;
  field_selections: Record<string, string>;
  relationship_handling?: Record<string, string> | null;
  merged_by: string;
  merge_strategy?: 'manual' | 'auto' | 'ai_assisted';
  duplicate_group_id?: string | null;
}

/**
 * Update data for merge history (primarily for undo operations)
 */
export interface UpdateMergeHistoryData {
  is_undone?: boolean;
  undone_at?: string | null;
  undone_by?: string | null;
  undo_reason?: string | null;
}

/**
 * Filter options for querying merge history
 */
export interface MergeHistoryFilter {
  target_entity_id?: string;
  merged_by?: string;
  merge_strategy?: 'manual' | 'auto' | 'ai_assisted';
  is_undone?: boolean;
  date_from?: string;
  date_to?: string;
  duplicate_group_id?: string;
}

/**
 * Merge History Repository
 *
 * Provides database access for merge_history table
 */
export class MergeHistoryRepository extends BaseRepository<
  MergeHistory,
  CreateMergeHistoryData,
  UpdateMergeHistoryData
> {
  constructor(db: IDatabaseAccess) {
    super(db, 'merge_history');
  }

  /**
   * Transform database row to MergeHistory entity
   */
  private rowToEntity(row: any): MergeHistory {
    return {
      id: row.id,
      source_entity_ids: JSON.parse(row.source_entity_ids || '[]'),
      source_entity_type: row.source_entity_type,
      target_entity_id: row.target_entity_id,
      field_selections: JSON.parse(row.field_selections || '{}'),
      relationship_handling: row.relationship_handling
        ? JSON.parse(row.relationship_handling)
        : null,
      merged_by: row.merged_by,
      merged_at: row.merged_at,
      merge_strategy: row.merge_strategy,
      is_undone: row.is_undone === 1,
      undone_at: row.undone_at,
      undone_by: row.undone_by,
      undo_reason: row.undo_reason,
      duplicate_group_id: row.duplicate_group_id,
    };
  }

  /**
   * Resolve human-readable names for entity IDs by querying the entities table.
   * Returns a map of entity ID → display name.
   */
  resolveEntityNames(entityIds: string[]): Map<string, string> {
    if (entityIds.length === 0) return new Map();

    const placeholders = entityIds.map(() => '?').join(', ');
    const sql = `
      SELECT id,
        COALESCE(
          TRIM(
            COALESCE(json_extract(properties, '$.first_name'), '') || ' ' ||
            COALESCE(json_extract(properties, '$.last_name'), '')
          ),
          json_extract(properties, '$.name'),
          type || ' ' || SUBSTR(id, 1, 8)
        ) AS display_name
      FROM entities
      WHERE id IN (${placeholders})
    `;

    const rows = this.executeQuery<{ id: string; display_name: string }>(
      sql,
      entityIds
    );
    const nameMap = new Map<string, string>();
    for (const row of rows) {
      const name = row.display_name || truncateId(row.id);
      nameMap.set(row.id, name);
    }
    return nameMap;
  }

  /**
   * Enrich merge history records with human-readable entity names
   */
  enrichWithEntityNames(records: MergeHistory[]): MergeHistory[] {
    if (records.length === 0) return records;

    // Collect all unique entity IDs
    const allIds = new Set<string>();
    for (const record of records) {
      for (const id of record.source_entity_ids) {
        allIds.add(id);
      }
      allIds.add(record.target_entity_id);
    }

    const nameMap = this.resolveEntityNames([...allIds]);

    return records.map((record) => ({
      ...record,
      source_entity_names: record.source_entity_ids.map(
        (id) => nameMap.get(id) || truncateId(id)
      ),
      target_entity_name:
        nameMap.get(record.target_entity_id) ||
        truncateId(record.target_entity_id),
    }));
  }

  /**
   * Find merge history by ID
   */
  async findById(id: string): Promise<MergeHistory | null> {
    try {
      const sql = `
        SELECT * FROM merge_history
        WHERE id = ?
        LIMIT 1
      `;

      const row = this.executeQueryOne<any>(sql, [id]);
      return row ? this.rowToEntity(row) : null;
    } catch (error) {
      logger.error('Failed to find merge history by ID:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
      });
      throw error;
    }
  }

  /**
   * Build WHERE clause and parameters for merge history query
   * Complexity: 1 (no branching, delegates to buildWhereConditions)
   */
  private buildFilterQuery(filter?: MergeHistoryFilter): {
    sql: string;
    params: any[];
  } {
    const conditions: string[] = [];
    const params: any[] = [];

    this.buildWhereConditions(filter, conditions, params);

    const whereSql =
      conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : '';
    const sql = `SELECT * FROM merge_history${whereSql} ORDER BY merged_at DESC`;

    return { sql, params };
  }

  /**
   * Build WHERE conditions from filter object
   * Complexity: 7 (one branch per filter field - acceptable for private helper)
   */
  private buildWhereConditions(
    filter: MergeHistoryFilter | undefined,
    conditions: string[],
    params: any[]
  ): void {
    if (!filter) return;

    if (filter.target_entity_id) {
      conditions.push('target_entity_id = ?');
      params.push(filter.target_entity_id);
    }

    if (filter.merged_by) {
      conditions.push('merged_by = ?');
      params.push(filter.merged_by);
    }

    if (filter.merge_strategy) {
      conditions.push('merge_strategy = ?');
      params.push(filter.merge_strategy);
    }

    if (filter.is_undone !== undefined) {
      conditions.push('is_undone = ?');
      params.push(filter.is_undone ? 1 : 0);
    }

    if (filter.date_from) {
      conditions.push('merged_at >= ?');
      params.push(filter.date_from);
    }

    if (filter.date_to) {
      conditions.push('merged_at <= ?');
      params.push(filter.date_to);
    }

    if (filter.duplicate_group_id) {
      conditions.push('duplicate_group_id = ?');
      params.push(filter.duplicate_group_id);
    }
  }

  /**
   * Find all merge history with optional filtering
   * Complexity: 3 (reduced from 18)
   */
  async find(filter?: MergeHistoryFilter): Promise<MergeHistory[]> {
    try {
      const { sql, params } = this.buildFilterQuery(filter);
      const rows = this.executeQuery<any>(sql, params);
      return rows.map((row) => this.rowToEntity(row));
    } catch (error) {
      logger.error('Failed to find merge history:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        filter,
      });
      throw error;
    }
  }

  /**
   * Find merge history by target entity
   */
  async findByTargetEntity(target_entity_id: string): Promise<MergeHistory[]> {
    return this.find({ target_entity_id });
  }

  /**
   * Find merge history by merged_by user
   */
  async findByMergedBy(merged_by: string): Promise<MergeHistory[]> {
    return this.find({ merged_by });
  }

  /**
   * Find merge history where entity was a source (used in a merge as a duplicate)
   */
  async findBySourceEntity(entityId: string): Promise<MergeHistory[]> {
    try {
      const sql = `
        SELECT mh.* FROM merge_history mh, json_each(mh.source_entity_ids) je
        WHERE je.value = ?
        ORDER BY mh.merged_at DESC
      `;

      const rows = this.executeQuery<any>(sql, [entityId]);
      return rows.map((row) => this.rowToEntity(row));
    } catch (error) {
      logger.error('Failed to find merge history by source entity:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        entityId,
      });
      throw error;
    }
  }

  /**
   * DW-1315: not-undone merges recorded AFTER `mergeHistoryId` (insertion
   * order — `merged_at` has one-second resolution) whose survivor or losers
   * include any of `entityIds`. Undoing the earlier merge while one exists
   * would revert the survivor past the later merge.
   */
  findLaterActiveMergesInvolving(
    mergeHistoryId: string,
    entityIds: readonly string[]
  ): Promise<MergeHistory[]> {
    if (entityIds.length === 0) return Promise.resolve([]);
    const placeholders = entityIds.map(() => '?').join(', ');
    const sql = `
      SELECT mh.* FROM merge_history mh
      WHERE mh.is_undone = 0
        AND mh.rowid > (SELECT rowid FROM merge_history WHERE id = ?)
        AND (
          mh.target_entity_id IN (${placeholders})
          OR EXISTS (
            SELECT 1 FROM json_each(mh.source_entity_ids) je
            WHERE je.value IN (${placeholders})
          )
        )
      ORDER BY mh.rowid
    `;
    const rows = this.executeQuery<Record<string, unknown>>(sql, [
      mergeHistoryId,
      ...entityIds,
      ...entityIds,
    ]);
    return Promise.resolve(rows.map((row) => this.rowToEntity(row)));
  }

  /**
   * Find recent merge operations (not undone)
   */
  async findRecent(limit: number = 50): Promise<MergeHistory[]> {
    try {
      const sql = `
        SELECT * FROM merge_history
        WHERE is_undone = 0
        ORDER BY merged_at DESC
        LIMIT ?
      `;

      const rows = this.executeQuery<any>(sql, [limit]);
      return rows.map((row) => this.rowToEntity(row));
    } catch (error) {
      logger.error('Failed to find recent merge history:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        limit,
      });
      throw error;
    }
  }

  /**
   * Find merge history that can be undone (not already undone, within time window)
   */
  async findUndoable(days: number = 90): Promise<MergeHistory[]> {
    try {
      const sql = `
        SELECT * FROM merge_history
        WHERE is_undone = 0
          AND merged_at >= datetime('now', '-' || ? || ' days')
        ORDER BY merged_at DESC
      `;

      const rows = this.executeQuery<any>(sql, [days]);
      return rows.map((row) => this.rowToEntity(row));
    } catch (error) {
      logger.error('Failed to find undoable merge history:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        days,
      });
      throw error;
    }
  }

  /**
   * Create merge history record
   */
  async create(data: CreateMergeHistoryData): Promise<MergeHistory> {
    try {
      const sql = `
        INSERT INTO merge_history (
          id, source_entity_ids, source_entity_type, target_entity_id,
          field_selections, relationship_handling, merged_by, merge_strategy,
          duplicate_group_id
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      this.executeStatement(sql, [
        data.id,
        JSON.stringify(data.source_entity_ids),
        data.source_entity_type,
        data.target_entity_id,
        JSON.stringify(data.field_selections),
        data.relationship_handling
          ? JSON.stringify(data.relationship_handling)
          : null,
        data.merged_by,
        data.merge_strategy || 'manual',
        data.duplicate_group_id || null,
      ]);

      const created = await this.findById(data.id);
      if (!created) {
        throw new Error('Failed to retrieve created merge history');
      }

      return created;
    } catch (error) {
      logger.error('Failed to create merge history:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        data,
      });
      throw error;
    }
  }

  /**
   * Update merge history (primarily for undo operations)
   */
  async update(
    id: string,
    data: UpdateMergeHistoryData
  ): Promise<MergeHistory> {
    try {
      const updates: string[] = [];
      const params: any[] = [];

      if (data.is_undone !== undefined) {
        updates.push('is_undone = ?');
        params.push(data.is_undone ? 1 : 0);
      }

      if (data.undone_at !== undefined) {
        updates.push('undone_at = ?');
        params.push(data.undone_at);
      }

      if (data.undone_by !== undefined) {
        updates.push('undone_by = ?');
        params.push(data.undone_by);
      }

      if (data.undo_reason !== undefined) {
        updates.push('undo_reason = ?');
        params.push(data.undo_reason);
      }

      if (updates.length === 0) {
        throw new Error('No fields to update');
      }

      const sql = `
        UPDATE merge_history
        SET ${updates.join(', ')}
        WHERE id = ?
      `;

      params.push(id);

      this.executeStatement(sql, params);

      const updated = await this.findById(id);
      if (!updated) {
        throw new Error('Failed to retrieve updated merge history');
      }

      return updated;
    } catch (error) {
      logger.error('Failed to update merge history:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
        data,
      });
      throw error;
    }
  }

  /**
   * Mark merge as undone
   */
  async markAsUndone(
    id: string,
    undone_by: string,
    undo_reason?: string
  ): Promise<MergeHistory> {
    return this.update(id, {
      is_undone: true,
      undone_at: new Date().toISOString(),
      undone_by,
      undo_reason: undo_reason || null,
    });
  }

  /**
   * Create multiple merge history records in a single transaction
   */
  async createMany(data: CreateMergeHistoryData[]): Promise<MergeHistory[]> {
    return this.transaction(() => {
      const results: MergeHistory[] = [];
      for (const item of data) {
        const sql = `
          INSERT INTO merge_history (
            id, source_entity_ids, source_entity_type, target_entity_id,
            field_selections, relationship_handling, merged_by, merge_strategy,
            duplicate_group_id
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        this.executeStatement(sql, [
          item.id,
          JSON.stringify(item.source_entity_ids),
          item.source_entity_type,
          item.target_entity_id,
          JSON.stringify(item.field_selections),
          item.relationship_handling
            ? JSON.stringify(item.relationship_handling)
            : null,
          item.merged_by,
          item.merge_strategy || 'manual',
          item.duplicate_group_id || null,
        ]);

        const created = this.executeQueryOne<any>(
          'SELECT * FROM merge_history WHERE id = ?',
          [item.id]
        );
        if (created) {
          results.push(this.rowToEntity(created));
        }
      }
      return results;
    });
  }

  /**
   * Find multiple merge history records by IDs
   */
  async findByIds(ids: string[]): Promise<MergeHistory[]> {
    if (ids.length === 0) return [];

    const sql = `
      SELECT * FROM merge_history
      WHERE id IN (${ids.map(() => '?').join(', ')})
      ORDER BY merged_at DESC
    `;

    const rows = this.executeQuery<any>(sql, ids);
    return rows.map((row) => this.rowToEntity(row));
  }

  /**
   * Delete merge history record (use with caution - prefer marking as undone)
   */
  async delete(id: string): Promise<boolean> {
    try {
      const sql = 'DELETE FROM merge_history WHERE id = ?';
      const result = this.executeStatement(sql, [id]);
      return result.changes > 0;
    } catch (error) {
      logger.error('Failed to delete merge history:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
      });
      throw error;
    }
  }

  /**
   * Count merge operations by strategy
   */
  async countByStrategy(
    strategy: 'manual' | 'auto' | 'ai_assisted'
  ): Promise<number> {
    try {
      const sql = `
        SELECT COUNT(*) as count
        FROM merge_history
        WHERE merge_strategy = ? AND is_undone = 0
      `;

      const result = this.executeQueryOne<{ count: number }>(sql, [strategy]);
      return result?.count || 0;
    } catch (error) {
      logger.error('Failed to count merge history by strategy:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        strategy,
      });
      throw error;
    }
  }

  /**
   * Count merge operations by user
   */
  async countByUser(merged_by: string): Promise<number> {
    try {
      const sql = `
        SELECT COUNT(*) as count
        FROM merge_history
        WHERE merged_by = ? AND is_undone = 0
      `;

      const result = this.executeQueryOne<{ count: number }>(sql, [merged_by]);
      return result?.count || 0;
    } catch (error) {
      logger.error('Failed to count merge history by user:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        merged_by,
      });
      throw error;
    }
  }
}
