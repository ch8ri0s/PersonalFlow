// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate Group Repository
 *
 * ARCHITECTURE DECISION:
 * Duplicate groups stored in dedicated table (not Knowledge Graph) because:
 * 1. Specialized relational queries (batch filtering, confidence scoring, status transitions)
 * 2. High-frequency status updates during review workflow
 * 3. Complex querying requirements (confidence ranges, batch sessions, review state)
 * 4. Temporary operational data (deleted after merge/dismiss)
 * 5. Matches PersonalFlow precedent (sync_state, workflow metadata in specialized tables)
 *
 * See: /specs/002-dedup-merge-optimization/plan.md (Complexity Tracking section)
 *
 * @module DuplicateGroupRepository
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { logger } from '../utils/logger';
import { BaseRepository } from './BaseRepository';

/**
 * Duplicate Group entity
 */
export interface DuplicateGroup {
  id: string;
  entity_type: 'Contact' | 'Company';
  confidence_score: number;
  detection_method: 'vector' | 'fuzzy' | 'manual';
  status: 'pending' | 'reviewed' | 'merged' | 'skipped' | 'dismissed';

  // Review metadata
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_decision: 'merge' | 'skip' | 'not_duplicate' | null;
  review_notes: string | null;

  // Timestamps
  created_at: string;
  updated_at: string;

  // Batch review
  batch_id: string | null;
  priority: number;

  // Hydrated members (optional, populated when requested)
  members?: DuplicateGroupMember[];
}

/**
 * Duplicate Group Member entity
 */
export interface DuplicateGroupMember {
  id: string;
  duplicate_group_id: string;
  entity_id: string;
  field_scores: Record<string, number>;
  is_representative: boolean;
  created_at: string;
}

/**
 * Create data for duplicate group
 */
export interface CreateDuplicateGroupData {
  id: string;
  entity_type: 'Contact' | 'Company';
  confidence_score: number;
  detection_method: 'vector' | 'fuzzy' | 'manual';
  status?: 'pending' | 'reviewed' | 'merged' | 'skipped' | 'dismissed';
  batch_id?: string | null;
  priority?: number;
}

/**
 * Update data for duplicate group
 */
export interface UpdateDuplicateGroupData {
  status?: 'pending' | 'reviewed' | 'merged' | 'skipped' | 'dismissed';
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  review_decision?: 'merge' | 'skip' | 'not_duplicate' | null;
  review_notes?: string | null;
  batch_id?: string | null;
  priority?: number;
}

/**
 * Filter options for querying duplicate groups
 */
export interface DuplicateGroupFilter {
  status?: 'pending' | 'reviewed' | 'merged' | 'skipped' | 'dismissed';
  entity_type?: 'Contact' | 'Company';
  confidence_min?: number;
  confidence_max?: number;
  batch_id?: string;
  detection_method?: 'vector' | 'fuzzy' | 'manual';
}

/**
 * Duplicate Group Repository
 *
 * Provides database access for duplicate_groups and duplicate_group_members tables
 */
export class DuplicateGroupRepository extends BaseRepository<
  DuplicateGroup,
  CreateDuplicateGroupData,
  UpdateDuplicateGroupData
> {
  constructor(db: IDatabaseAccess) {
    super(db, 'duplicate_groups');
  }

  /**
   * Find duplicate group by ID
   */
  async findById(id: string): Promise<DuplicateGroup | null> {
    try {
      const sql = `
        SELECT * FROM duplicate_groups
        WHERE id = ?
        LIMIT 1
      `;

      return this.executeQueryOne<DuplicateGroup>(sql, [id]);
    } catch (error) {
      logger.error('Failed to find duplicate group by ID:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
      });
      throw error;
    }
  }

  /**
   * Find all duplicate groups with optional filtering
   */
  async find(filter?: DuplicateGroupFilter): Promise<DuplicateGroup[]> {
    try {
      const { sql, params } = this.buildFindQuery(filter);
      return this.executeQuery<DuplicateGroup>(sql, params);
    } catch (error) {
      logger.error('Failed to find duplicate groups:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        filter,
      });
      throw error;
    }
  }

  /**
   * Build SQL query with WHERE clause based on filter criteria
   * Extracted to reduce cyclomatic complexity of find() method
   */
  private buildFindQuery(filter?: DuplicateGroupFilter): {
    sql: string;
    params: any[];
  } {
    let sql = 'SELECT * FROM duplicate_groups WHERE 1=1';
    const params: any[] = [];

    if (!filter) {
      sql += ' ORDER BY confidence_score DESC, created_at DESC';
      return { sql, params };
    }

    this.applyStatusFilter(filter, params, (clause) => {
      sql += clause;
    });
    this.applyEntityTypeFilter(filter, params, (clause) => {
      sql += clause;
    });
    this.applyConfidenceFilters(filter, params, (clause) => {
      sql += clause;
    });
    this.applyBatchIdFilter(filter, params, (clause) => {
      sql += clause;
    });
    this.applyDetectionMethodFilter(filter, params, (clause) => {
      sql += clause;
    });

    sql += ' ORDER BY confidence_score DESC, created_at DESC';

    return { sql, params };
  }

  /**
   * Apply status filter to query
   */
  private applyStatusFilter(
    filter: DuplicateGroupFilter,
    params: any[],
    addClause: (clause: string) => void
  ): void {
    if (filter.status) {
      addClause(' AND status = ?');
      params.push(filter.status);
    }
  }

  /**
   * Apply entity type filter to query
   */
  private applyEntityTypeFilter(
    filter: DuplicateGroupFilter,
    params: any[],
    addClause: (clause: string) => void
  ): void {
    if (filter.entity_type) {
      addClause(' AND entity_type = ?');
      params.push(filter.entity_type);
    }
  }

  /**
   * Apply confidence range filters to query
   */
  private applyConfidenceFilters(
    filter: DuplicateGroupFilter,
    params: any[],
    addClause: (clause: string) => void
  ): void {
    if (filter.confidence_min !== undefined) {
      addClause(' AND confidence_score >= ?');
      params.push(filter.confidence_min);
    }

    if (filter.confidence_max !== undefined) {
      addClause(' AND confidence_score <= ?');
      params.push(filter.confidence_max);
    }
  }

  /**
   * Apply batch ID filter to query
   */
  private applyBatchIdFilter(
    filter: DuplicateGroupFilter,
    params: any[],
    addClause: (clause: string) => void
  ): void {
    if (filter.batch_id) {
      addClause(' AND batch_id = ?');
      params.push(filter.batch_id);
    }
  }

  /**
   * Apply detection method filter to query
   */
  private applyDetectionMethodFilter(
    filter: DuplicateGroupFilter,
    params: any[],
    addClause: (clause: string) => void
  ): void {
    if (filter.detection_method) {
      addClause(' AND detection_method = ?');
      params.push(filter.detection_method);
    }
  }

  /**
   * Find duplicate groups by status
   */
  async findByStatus(
    status: 'pending' | 'reviewed' | 'merged' | 'skipped' | 'dismissed'
  ): Promise<DuplicateGroup[]> {
    return this.find({ status });
  }

  /**
   * Find duplicate groups by entity type
   */
  async findByEntityType(
    entity_type: 'Contact' | 'Company'
  ): Promise<DuplicateGroup[]> {
    return this.find({ entity_type });
  }

  /**
   * Create duplicate group
   */
  async create(data: CreateDuplicateGroupData): Promise<DuplicateGroup> {
    try {
      const sql = `
        INSERT INTO duplicate_groups (
          id, entity_type, confidence_score, detection_method, status, batch_id, priority
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `;

      this.executeStatement(sql, [
        data.id,
        data.entity_type,
        data.confidence_score,
        data.detection_method,
        data.status || 'pending',
        data.batch_id || null,
        data.priority || 0,
      ]);

      const created = await this.findById(data.id);
      if (!created) {
        throw new Error('Failed to retrieve created duplicate group');
      }

      return created;
    } catch (error) {
      logger.error('Failed to create duplicate group:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        data,
      });
      throw error;
    }
  }

  /**
   * Update duplicate group
   */
  async update(
    id: string,
    data: UpdateDuplicateGroupData
  ): Promise<DuplicateGroup> {
    try {
      const { updates, params } = this.buildUpdateClause(data);

      if (updates.length === 1) {
        // Only timestamp update, no actual fields
        throw new Error('No fields to update');
      }

      const sql = `
        UPDATE duplicate_groups
        SET ${updates.join(', ')}
        WHERE id = ?
      `;

      params.push(id);

      this.executeStatement(sql, params);

      const updated = await this.findById(id);
      if (!updated) {
        throw new Error('Failed to retrieve updated duplicate group');
      }

      return updated;
    } catch (error) {
      logger.error('Failed to update duplicate group:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
        data,
      });
      throw error;
    }
  }

  /**
   * Build UPDATE SET clause based on provided data
   * Extracted to reduce cyclomatic complexity of update() method
   */
  private buildUpdateClause(data: UpdateDuplicateGroupData): {
    updates: string[];
    params: any[];
  } {
    const updates: string[] = [];
    const params: any[] = [];

    if (data.status !== undefined) {
      updates.push('status = ?');
      params.push(data.status);
    }

    if (data.reviewed_at !== undefined) {
      updates.push('reviewed_at = ?');
      params.push(data.reviewed_at);
    }

    if (data.reviewed_by !== undefined) {
      updates.push('reviewed_by = ?');
      params.push(data.reviewed_by);
    }

    if (data.review_decision !== undefined) {
      updates.push('review_decision = ?');
      params.push(data.review_decision);
    }

    if (data.review_notes !== undefined) {
      updates.push('review_notes = ?');
      params.push(data.review_notes);
    }

    if (data.batch_id !== undefined) {
      updates.push('batch_id = ?');
      params.push(data.batch_id);
    }

    if (data.priority !== undefined) {
      updates.push('priority = ?');
      params.push(data.priority);
    }

    // Always update timestamp
    updates.push('updated_at = CURRENT_TIMESTAMP');

    return { updates, params };
  }

  /**
   * Create multiple duplicate groups in a single transaction
   */
  async createMany(
    data: CreateDuplicateGroupData[]
  ): Promise<DuplicateGroup[]> {
    return this.transaction(() => {
      const results: DuplicateGroup[] = [];
      for (const item of data) {
        const sql = `
          INSERT INTO duplicate_groups (
            id, entity_type, confidence_score, detection_method, status, batch_id, priority
          )
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `;

        this.executeStatement(sql, [
          item.id,
          item.entity_type,
          item.confidence_score,
          item.detection_method,
          item.status || 'pending',
          item.batch_id || null,
          item.priority || 0,
        ]);

        const created = this.executeQueryOne<DuplicateGroup>(
          'SELECT * FROM duplicate_groups WHERE id = ?',
          [item.id]
        );
        if (created) {
          results.push(created);
        }
      }
      return results;
    });
  }

  /**
   * Find multiple duplicate groups by IDs
   */
  async findByIds(ids: string[]): Promise<DuplicateGroup[]> {
    if (ids.length === 0) return [];

    const sql = `
      SELECT * FROM duplicate_groups
      WHERE id IN (${ids.map(() => '?').join(', ')})
      ORDER BY confidence_score DESC, created_at DESC
    `;

    return this.executeQuery<DuplicateGroup>(sql, ids);
  }

  /**
   * Delete duplicate group (and cascade delete members)
   */
  async delete(id: string): Promise<boolean> {
    try {
      const sql = 'DELETE FROM duplicate_groups WHERE id = ?';
      const result = this.executeStatement(sql, [id]);
      return result.changes > 0;
    } catch (error) {
      logger.error('Failed to delete duplicate group:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
      });
      throw error;
    }
  }

  /**
   * Add member to duplicate group
   */
  async addMember(
    duplicate_group_id: string,
    entity_id: string,
    field_scores: Record<string, number>,
    is_representative: boolean = false
  ): Promise<DuplicateGroupMember> {
    try {
      const id = `member_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      const sql = `
        INSERT INTO duplicate_group_members (
          id, duplicate_group_id, entity_id, field_scores, is_representative
        )
        VALUES (?, ?, ?, ?, ?)
      `;

      this.executeStatement(sql, [
        id,
        duplicate_group_id,
        entity_id,
        JSON.stringify(field_scores),
        is_representative ? 1 : 0,
      ]);

      return {
        id,
        duplicate_group_id,
        entity_id,
        field_scores,
        is_representative,
        created_at: new Date().toISOString(),
      };
    } catch (error) {
      logger.error('Failed to add member to duplicate group:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        duplicate_group_id,
        entity_id,
      });
      throw error;
    }
  }

  /**
   * Get members of duplicate group
   */
  async getMembers(
    duplicate_group_id: string
  ): Promise<DuplicateGroupMember[]> {
    try {
      const sql = `
        SELECT * FROM duplicate_group_members
        WHERE duplicate_group_id = ?
        ORDER BY is_representative DESC, created_at ASC
      `;

      const rows = this.executeQuery<any>(sql, [duplicate_group_id]);

      return rows.map((row) => ({
        id: row.id,
        duplicate_group_id: row.duplicate_group_id,
        entity_id: row.entity_id,
        field_scores: JSON.parse(row.field_scores || '{}'),
        is_representative: row.is_representative === 1,
        created_at: row.created_at,
      }));
    } catch (error) {
      logger.error('Failed to get members of duplicate group:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        duplicate_group_id,
      });
      throw error;
    }
  }

  /**
   * Remove member from duplicate group
   */
  async removeMember(member_id: string): Promise<void> {
    try {
      const sql = 'DELETE FROM duplicate_group_members WHERE id = ?';
      this.executeStatement(sql, [member_id]);
    } catch (error) {
      logger.error('Failed to remove member from duplicate group:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        member_id,
      });
      throw error;
    }
  }

  /**
   * Count duplicate groups by status
   */
  async countByStatus(
    status: 'pending' | 'reviewed' | 'merged' | 'skipped' | 'dismissed'
  ): Promise<number> {
    try {
      const sql = `
        SELECT COUNT(*) as count
        FROM duplicate_groups
        WHERE status = ?
      `;

      const result = this.executeQueryOne<{ count: number }>(sql, [status]);
      return result?.count || 0;
    } catch (error) {
      logger.error('Failed to count duplicate groups by status:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        status,
      });
      throw error;
    }
  }

  /**
   * Find an existing pending group that contains exactly the same entity IDs
   * Used to prevent creating duplicate groups for the same set of entities
   */
  async findPendingGroupByEntityIds(
    entity_ids: string[],
    entity_type: 'Contact' | 'Company'
  ): Promise<DuplicateGroup | null> {
    try {
      if (entity_ids.length === 0) return null;

      // Sort entity IDs for consistent comparison
      const sortedEntityIds = [...entity_ids].sort();

      // Find pending groups of the same entity type
      const pendingGroups = await this.find({
        status: 'pending',
        entity_type,
      });

      // Check each group for exact entity match
      for (const group of pendingGroups) {
        const members = await this.getMembers(group.id);
        const groupEntityIds = members.map((m) => m.entity_id).sort();

        // Check if entity sets are identical
        if (
          groupEntityIds.length === sortedEntityIds.length &&
          groupEntityIds.every((id, index) => id === sortedEntityIds[index])
        ) {
          return group;
        }
      }

      return null;
    } catch (error) {
      logger.error('Failed to find pending group by entity IDs:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        entity_ids,
        entity_type,
      });
      throw error;
    }
  }

  /**
   * Delete all pending groups for a given entity type
   * Used to clean up before a fresh detection scan
   */
  async deletePendingGroups(
    entity_type: 'Contact' | 'Company'
  ): Promise<number> {
    try {
      // First get the count
      const countSql = `
        SELECT COUNT(*) as count
        FROM duplicate_groups
        WHERE status = 'pending' AND entity_type = ?
      `;
      const countResult = this.executeQueryOne<{ count: number }>(countSql, [
        entity_type,
      ]);
      const deletedCount = countResult?.count || 0;

      // Delete members first (foreign key constraint)
      const deleteMembers = `
        DELETE FROM duplicate_group_members
        WHERE duplicate_group_id IN (
          SELECT id FROM duplicate_groups
          WHERE status = 'pending' AND entity_type = ?
        )
      `;
      this.executeStatement(deleteMembers, [entity_type]);

      // Then delete the groups
      const deleteGroups = `
        DELETE FROM duplicate_groups
        WHERE status = 'pending' AND entity_type = ?
      `;
      this.executeStatement(deleteGroups, [entity_type]);

      logger.info('Deleted pending duplicate groups', {
        entity_type,
        count: deletedCount,
      });

      return deletedCount;
    } catch (error) {
      logger.error('Failed to delete pending groups:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        entity_type,
      });
      throw error;
    }
  }
}
