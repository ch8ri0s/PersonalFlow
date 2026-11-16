// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Snapshot Repository
 *
 * ARCHITECTURE DECISION:
 * Snapshots stored in dedicated table (not Knowledge Graph) because:
 * 1. Time-series data with TTL expiration (90-day retention policy)
 * 2. Performance-critical restoration operations (undo merge requires fast snapshot retrieval)
 * 3. Audit compliance (immutable historical records with indexed created_at)
 * 4. Large JSON blobs (complete entity + relationships) unsuitable for observations table
 * 5. Matches PersonalFlow precedent (operational/temporary data in specialized tables)
 *
 * See: /specs/002-dedup-merge-optimization/plan.md (Complexity Tracking section)
 *
 * @module ContactSnapshotRepository
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { logger } from '../utils/logger';
import { BaseRepository } from './BaseRepository';

/**
 * Contact Snapshot entity
 */
export interface ContactSnapshot {
  id: string;
  entity_id: string;
  entity_type: 'Contact' | 'Company';

  // Snapshot data
  snapshot_data: Record<string, any>; // Complete entity properties
  snapshot_relationships: Record<string, any[]> | null; // Related entities

  // Metadata
  created_at: string;
  snapshot_reason: 'pre_merge' | 'pre_update' | 'manual';

  // Link to merge operation
  merge_history_id: string | null;

  // TTL for automatic cleanup
  expires_at: string | null;

  /**
   * Merge loser snapshots only: ids of the `contact_interactions` rows the
   * merge re-homed from this entity onto the survivor, so undo can move
   * exactly those back. Absent on snapshots written before DW-55/DW-59 and
   * whenever nothing moved — undo treats absence as "nothing to move back".
   */
  moved_interaction_ids?: string[];

  /**
   * Merge snapshots only (Story 72.1): the entity's own pre-merge Sensitive
   * flag, so undo restores it. Absent on snapshots written before 72.1 (or
   * without the satellite) — undo then leaves the flag untouched.
   */
  sensitive?: boolean;
}

/**
 * Create data for contact snapshot
 */
export interface CreateContactSnapshotData {
  id: string;
  entity_id: string;
  entity_type: 'Contact' | 'Company';
  snapshot_data: Record<string, any>;
  snapshot_relationships?: Record<string, any[]> | null;
  snapshot_reason?: 'pre_merge' | 'pre_update' | 'manual';
  merge_history_id?: string | null;
  expires_at?: string | null;
  /** See {@link ContactSnapshot.moved_interaction_ids}. */
  moved_interaction_ids?: string[];
  /** See {@link ContactSnapshot.sensitive}. */
  sensitive?: boolean;
}

/**
 * `contact_snapshots` has no column for merge-moved interaction ids, and a
 * schema change would also break every hand-written test schema of this
 * table. The ids ride inside the `snapshot_relationships` JSON under this
 * reserved key instead — written on create, stripped on read — so no
 * consumer of `snapshot_relationships` (relation restore/revert, which
 * treat every key as a relation type) ever sees it.
 */
export const MOVED_INTERACTION_IDS_KEY = '__moved_interaction_ids';

/**
 * Story 72.1: the entity's pre-merge Sensitive flag rides under this reserved
 * key, for the same reason as {@link MOVED_INTERACTION_IDS_KEY}.
 */
export const SENSITIVE_KEY = '__sensitive';

/** Serialize relationships plus the reserved keys (moved ids, sensitive). */
export function serializeSnapshotRelationships(
  data: Pick<
    CreateContactSnapshotData,
    'snapshot_relationships' | 'moved_interaction_ids' | 'sensitive'
  >
): string | null {
  const reserved: Record<string, unknown> = {};
  const moved = data.moved_interaction_ids ?? [];
  if (moved.length > 0) reserved[MOVED_INTERACTION_IDS_KEY] = moved;
  if (typeof data.sensitive === 'boolean') {
    reserved[SENSITIVE_KEY] = data.sensitive;
  }
  if (Object.keys(reserved).length === 0) {
    return data.snapshot_relationships
      ? JSON.stringify(data.snapshot_relationships)
      : null;
  }
  return JSON.stringify({ ...data.snapshot_relationships, ...reserved });
}

/**
 * Inverse of {@link serializeSnapshotRelationships}: split the stored JSON
 * back into the relation groups and the reserved keys.
 */
export function parseSnapshotRelationships(raw: string | null | undefined): {
  snapshot_relationships: Record<string, any[]> | null;
  moved_interaction_ids?: string[];
  sensitive?: boolean;
} {
  if (!raw) return { snapshot_relationships: null };
  const parsed = JSON.parse(raw) as Record<string, any[]> | null;
  if (
    !parsed ||
    (!Object.hasOwn(parsed, MOVED_INTERACTION_IDS_KEY) &&
      !Object.hasOwn(parsed, SENSITIVE_KEY))
  ) {
    return { snapshot_relationships: parsed };
  }
  const {
    [MOVED_INTERACTION_IDS_KEY]: moved,
    [SENSITIVE_KEY]: sensitive,
    ...relationships
  } = parsed as Record<string, unknown>;
  const ids = Array.isArray(moved)
    ? moved.filter((id): id is string => typeof id === 'string')
    : [];
  return {
    snapshot_relationships: relationships as NonNullable<
      ContactSnapshot['snapshot_relationships']
    >,
    ...(ids.length > 0 ? { moved_interaction_ids: ids } : {}),
    ...(typeof sensitive === 'boolean' ? { sensitive } : {}),
  };
}

/**
 * Filter options for querying contact snapshots
 */
export interface ContactSnapshotFilter {
  entity_id?: string;
  entity_type?: 'Contact' | 'Company';
  merge_history_id?: string;
  snapshot_reason?: 'pre_merge' | 'pre_update' | 'manual';
  date_from?: string;
  date_to?: string;
  include_expired?: boolean;
}

/**
 * Contact Snapshot Repository
 *
 * Provides database access for contact_snapshots table
 */
export class ContactSnapshotRepository extends BaseRepository<
  ContactSnapshot,
  CreateContactSnapshotData,
  never // No update operations - snapshots are immutable
> {
  constructor(db: IDatabaseAccess) {
    super(db, 'contact_snapshots');
  }

  /**
   * Transform database row to ContactSnapshot entity
   */
  private rowToEntity(row: any): ContactSnapshot {
    return {
      id: row.id,
      entity_id: row.entity_id,
      entity_type: row.entity_type,
      snapshot_data: JSON.parse(row.snapshot_data || '{}'),
      ...parseSnapshotRelationships(row.snapshot_relationships),
      created_at: row.created_at,
      snapshot_reason: row.snapshot_reason,
      merge_history_id: row.merge_history_id,
      expires_at: row.expires_at,
    };
  }

  /**
   * Build WHERE clause and parameters from filter options
   */
  protected buildWhereClause(filter?: ContactSnapshotFilter): {
    clause: string;
    params: any[];
  } {
    const conditions: string[] = [];
    const params: any[] = [];

    this.addEntityIdFilter(filter?.entity_id, conditions, params);
    this.addEntityTypeFilter(filter?.entity_type, conditions, params);
    this.addMergeHistoryFilter(filter?.merge_history_id, conditions, params);
    this.addSnapshotReasonFilter(filter?.snapshot_reason, conditions, params);
    this.addDateRangeFilters(
      filter?.date_from,
      filter?.date_to,
      conditions,
      params
    );
    this.addExpirationFilter(filter?.include_expired, conditions, params);

    const clause =
      conditions.length > 0 ? ` AND ${conditions.join(' AND ')}` : '';
    return { clause, params };
  }

  /**
   * Add entity_id filter to query
   */
  private addEntityIdFilter(
    entityId: string | undefined,
    conditions: string[],
    params: any[]
  ): void {
    if (entityId) {
      conditions.push('entity_id = ?');
      params.push(entityId);
    }
  }

  /**
   * Add entity_type filter to query
   */
  private addEntityTypeFilter(
    entityType: 'Contact' | 'Company' | undefined,
    conditions: string[],
    params: any[]
  ): void {
    if (entityType) {
      conditions.push('entity_type = ?');
      params.push(entityType);
    }
  }

  /**
   * Add merge_history_id filter to query
   */
  private addMergeHistoryFilter(
    mergeHistoryId: string | undefined,
    conditions: string[],
    params: any[]
  ): void {
    if (mergeHistoryId) {
      conditions.push('merge_history_id = ?');
      params.push(mergeHistoryId);
    }
  }

  /**
   * Add snapshot_reason filter to query
   */
  private addSnapshotReasonFilter(
    snapshotReason: 'pre_merge' | 'pre_update' | 'manual' | undefined,
    conditions: string[],
    params: any[]
  ): void {
    if (snapshotReason) {
      conditions.push('snapshot_reason = ?');
      params.push(snapshotReason);
    }
  }

  /**
   * Add date range filters to query
   */
  private addDateRangeFilters(
    dateFrom: string | undefined,
    dateTo: string | undefined,
    conditions: string[],
    params: any[]
  ): void {
    if (dateFrom) {
      conditions.push('created_at >= ?');
      params.push(dateFrom);
    }
    if (dateTo) {
      conditions.push('created_at <= ?');
      params.push(dateTo);
    }
  }

  /**
   * Add expiration filter to query
   */
  private addExpirationFilter(
    includeExpired: boolean | undefined,
    conditions: string[],
    _params: any[]
  ): void {
    if (!includeExpired) {
      conditions.push("(expires_at IS NULL OR expires_at > datetime('now'))");
    }
  }

  /**
   * Find snapshot by ID
   */
  async findById(id: string): Promise<ContactSnapshot | null> {
    try {
      const sql = `
        SELECT * FROM contact_snapshots
        WHERE id = ?
        LIMIT 1
      `;

      const row = this.executeQueryOne<any>(sql, [id]);
      return row ? this.rowToEntity(row) : null;
    } catch (error) {
      logger.error('Failed to find contact snapshot by ID:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
      });
      throw error;
    }
  }

  /**
   * Find all snapshots with optional filtering
   */
  async find(filter?: ContactSnapshotFilter): Promise<ContactSnapshot[]> {
    try {
      const { clause, params } = this.buildWhereClause(filter);
      const sql = `SELECT * FROM contact_snapshots WHERE 1=1${clause} ORDER BY created_at DESC`;

      const rows = this.executeQuery<any>(sql, params);
      return rows.map((row) => this.rowToEntity(row));
    } catch (error) {
      logger.error('Failed to find contact snapshots:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        filter,
      });
      throw error;
    }
  }

  /**
   * Find snapshots by entity ID
   */
  async findByEntity(entity_id: string): Promise<ContactSnapshot[]> {
    return this.find({ entity_id });
  }

  /**
   * Find snapshots by merge history ID
   */
  async findByMergeHistory(
    merge_history_id: string
  ): Promise<ContactSnapshot[]> {
    return this.find({ merge_history_id });
  }

  /**
   * Find most recent snapshot for entity
   */
  async findLatestForEntity(
    entity_id: string
  ): Promise<ContactSnapshot | null> {
    try {
      const sql = `
        SELECT * FROM contact_snapshots
        WHERE entity_id = ?
          AND (expires_at IS NULL OR expires_at > datetime('now'))
        ORDER BY created_at DESC
        LIMIT 1
      `;

      const row = this.executeQueryOne<any>(sql, [entity_id]);
      return row ? this.rowToEntity(row) : null;
    } catch (error) {
      logger.error('Failed to find latest snapshot for entity:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        entity_id,
      });
      throw error;
    }
  }

  /**
   * Find snapshots that are eligible for restoration (not expired)
   */
  async findRestorable(entity_id: string): Promise<ContactSnapshot[]> {
    return this.find({ entity_id, include_expired: false });
  }

  /**
   * Create snapshot
   */
  async create(data: CreateContactSnapshotData): Promise<ContactSnapshot> {
    try {
      const sql = `
        INSERT INTO contact_snapshots (
          id, entity_id, entity_type, snapshot_data, snapshot_relationships,
          snapshot_reason, merge_history_id, expires_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `;

      this.executeStatement(sql, [
        data.id,
        data.entity_id,
        data.entity_type,
        JSON.stringify(data.snapshot_data),
        serializeSnapshotRelationships(data),
        data.snapshot_reason || 'pre_merge',
        data.merge_history_id || null,
        data.expires_at || null,
      ]);

      const created = await this.findById(data.id);
      if (!created) {
        throw new Error('Failed to retrieve created contact snapshot');
      }

      return created;
    } catch (error) {
      logger.error('Failed to create contact snapshot:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        data,
      });
      throw error;
    }
  }

  /**
   * Create multiple snapshots in a single transaction
   */
  async createMany(
    data: CreateContactSnapshotData[]
  ): Promise<ContactSnapshot[]> {
    return this.transaction(() => {
      const results: ContactSnapshot[] = [];
      for (const item of data) {
        const sql = `
          INSERT INTO contact_snapshots (
            id, entity_id, entity_type, snapshot_data, snapshot_relationships,
            snapshot_reason, merge_history_id, expires_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `;

        this.executeStatement(sql, [
          item.id,
          item.entity_id,
          item.entity_type,
          JSON.stringify(item.snapshot_data),
          serializeSnapshotRelationships(item),
          item.snapshot_reason || 'pre_merge',
          item.merge_history_id || null,
          item.expires_at || null,
        ]);

        const created = this.executeQueryOne<any>(
          'SELECT * FROM contact_snapshots WHERE id = ?',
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
   * Find multiple snapshots by IDs
   */
  async findByIds(ids: string[]): Promise<ContactSnapshot[]> {
    if (ids.length === 0) return [];

    const sql = `
      SELECT * FROM contact_snapshots
      WHERE id IN (${ids.map(() => '?').join(', ')})
      ORDER BY created_at DESC
    `;

    const rows = this.executeQuery<any>(sql, ids);
    return rows.map((row) => this.rowToEntity(row));
  }

  /**
   * Update snapshot (throws error - snapshots are immutable)
   */
  async update(_id: string, _data: never): Promise<ContactSnapshot | null> {
    throw new Error('Contact snapshots are immutable and cannot be updated');
  }

  /**
   * Delete snapshot by ID
   */
  async delete(id: string): Promise<boolean> {
    try {
      const sql = 'DELETE FROM contact_snapshots WHERE id = ?';
      const result = this.executeStatement(sql, [id]);
      return result.changes > 0;
    } catch (error) {
      logger.error('Failed to delete contact snapshot:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
      });
      throw error;
    }
  }

  /**
   * Delete all snapshots for an entity
   */
  async deleteByEntity(entity_id: string): Promise<number> {
    try {
      const sql = 'DELETE FROM contact_snapshots WHERE entity_id = ?';
      const result = this.executeStatement(sql, [entity_id]);
      return result.changes;
    } catch (error) {
      logger.error('Failed to delete snapshots for entity:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        entity_id,
      });
      throw error;
    }
  }

  /**
   * Delete expired snapshots (cleanup operation)
   */
  async deleteExpired(): Promise<number> {
    try {
      const sql = `
        DELETE FROM contact_snapshots
        WHERE expires_at IS NOT NULL
          AND expires_at <= datetime('now')
      `;

      const result = this.executeStatement(sql, []);
      return result.changes;
    } catch (error) {
      logger.error('Failed to delete expired snapshots:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Count snapshots by entity
   */
  async countByEntity(entity_id: string): Promise<number> {
    try {
      const sql = `
        SELECT COUNT(*) as count
        FROM contact_snapshots
        WHERE entity_id = ?
          AND (expires_at IS NULL OR expires_at > datetime('now'))
      `;

      const result = this.executeQueryOne<{ count: number }>(sql, [entity_id]);
      return result?.count || 0;
    } catch (error) {
      logger.error('Failed to count snapshots for entity:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        entity_id,
      });
      throw error;
    }
  }

  /**
   * Count expired snapshots (for monitoring/cleanup)
   */
  async countExpired(): Promise<number> {
    try {
      const sql = `
        SELECT COUNT(*) as count
        FROM contact_snapshots
        WHERE expires_at IS NOT NULL
          AND expires_at <= datetime('now')
      `;

      const result = this.executeQueryOne<{ count: number }>(sql, []);
      return result?.count || 0;
    } catch (error) {
      logger.error('Failed to count expired snapshots:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Set expiration date for a snapshot (90 days default)
   */
  async setExpiration(id: string, days: number = 90): Promise<ContactSnapshot> {
    try {
      const sql = `
        UPDATE contact_snapshots
        SET expires_at = datetime('now', '+' || ? || ' days')
        WHERE id = ?
      `;

      this.executeStatement(sql, [days, id]);

      const updated = await this.findById(id);
      if (!updated) {
        throw new Error('Failed to retrieve updated contact snapshot');
      }

      return updated;
    } catch (error) {
      logger.error('Failed to set expiration for snapshot:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
        days,
      });
      throw error;
    }
  }
}
