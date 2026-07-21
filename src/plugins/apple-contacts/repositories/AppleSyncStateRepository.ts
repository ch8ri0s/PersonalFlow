// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Sync State Repository
 *
 * ARCHITECTURE DECISION:
 * Sync state is stored in dedicated table (not Knowledge Graph) because:
 * 1. It's operational metadata, not business data
 * 2. Platform-specific (Apple Contacts API) implementation details
 * 3. High-frequency updates (every sync operation)
 * 4. Complex querying requirements (conflict resolution, batch updates)
 * 5. Industry best practice (Salesforce, HubSpot use separate sync tables)
 *
 * See: /docs/architecture-decisions/ADR-003-apple-sync-state-storage.md
 *
 * @module AppleSyncStateRepository
 */

import { z } from 'zod';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { logger } from '../../../utils/logger';
import type { SyncState } from '../../../types/sync';
import {
  AppleIdentifierSchema,
  ConflictDataSchema,
  SyncMetadataSchema,
  SyncStateSchema,
} from '../../../validation/sync-schemas';

/**
 * All Zod validation schemas are now centralized in /src/validation/sync-schemas.ts
 * All types are centralized in /src/types/sync.ts
 */

/**
 * Apple Sync State Repository
 *
 * Encapsulates all database access for apple_sync_state table.
 * Provides clean abstraction layer for testability and maintainability.
 */
export class AppleSyncStateRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Find sync state by Apple identifier
   * @param appleId - Apple Contacts unique identifier
   * @returns Sync state or null if not found
   */
  async findByAppleId(appleId: string): Promise<SyncState | null> {
    try {
      // SECURITY: Validate Apple identifier format
      const validatedId = AppleIdentifierSchema.parse(appleId);

      const sql = `
        SELECT * FROM apple_sync_state
        WHERE apple_identifier = ?
        LIMIT 1
      `;

      const row = this.db.prepare(sql).get(validatedId) as any;

      if (!row) {
        return null;
      }

      return this.rowToSyncState(row);
    } catch (error) {
      logger.error('Failed to find sync state by Apple ID:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        appleId,
      });
      throw error;
    }
  }

  /**
   * Find sync state by internal ID
   * @param id - Sync state UUID (internal id column)
   * @returns Sync state or null if not found
   */
  async findById(id: string): Promise<SyncState | null> {
    try {
      const sql = `
        SELECT * FROM apple_sync_state
        WHERE id = ?
        LIMIT 1
      `;

      const row = this.db.prepare(sql).get(id) as any;

      if (!row) {
        return null;
      }

      return this.rowToSyncState(row);
    } catch (error) {
      logger.error('Failed to find sync state by ID:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        id,
      });
      throw error;
    }
  }

  /**
   * Find sync state by contact ID
   * @param contactId - Entity ID of the contact
   * @returns Sync state or null if not found
   */
  async findByContactId(contactId: string): Promise<SyncState | null> {
    try {
      const sql = `
        SELECT * FROM apple_sync_state
        WHERE contact_id = ?
        LIMIT 1
      `;

      const row = this.db.prepare(sql).get(contactId) as any;

      if (!row) {
        return null;
      }

      return this.rowToSyncState(row);
    } catch (error) {
      logger.error('Failed to find sync state by contact ID:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        contactId,
      });
      throw error;
    }
  }

  /**
   * Get all sync states with optional filtering
   * @param filter - Optional filters for status and direction
   * @returns Array of sync states
   */
  async findAll(filter?: {
    status?: 'pending' | 'synced' | 'conflict' | 'error';
    direction?: 'to_apple' | 'from_apple' | 'bidirectional';
  }): Promise<SyncState[]> {
    try {
      let sql = `SELECT s.*, e.name AS contact_name
        FROM apple_sync_state s
        LEFT JOIN entities e ON s.contact_id = e.id
        WHERE 1=1`;
      const params: any[] = [];

      if (filter?.status) {
        sql += ' AND s.sync_status = ?';
        params.push(filter.status);
      }

      if (filter?.direction) {
        sql += ' AND s.sync_direction = ?';
        params.push(filter.direction);
      }

      sql += ' ORDER BY s.last_synced DESC';

      const rows = this.db.prepare(sql).all(...params) as any[];

      return rows.map((row) => this.rowToSyncState(row));
    } catch (error) {
      logger.error('Failed to find sync states:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        filter,
      });
      throw error;
    }
  }

  /**
   * Find sync states with pending conflicts
   * @returns Array of sync states with status='conflict'
   */
  async findPendingConflicts(): Promise<SyncState[]> {
    try {
      const sql = `
        SELECT * FROM apple_sync_state
        WHERE sync_status = 'conflict'
        ORDER BY last_synced DESC
      `;

      const rows = this.db.prepare(sql).all() as any[];

      return rows.map((row) => this.rowToSyncState(row));
    } catch (error) {
      logger.error('Failed to find pending conflicts:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Save or update sync state
   * @param state - Sync state to save
   */
  async save(state: SyncState): Promise<void> {
    try {
      // SECURITY: Validate entire sync state structure. Built as an
      // explicit whitelist rather than `{ ...state, ... }` -- `state` may be
      // a value read back via rowToSyncState() (findByContactId, etc.),
      // which adds a `contact_name` display field and converts
      // created_at/updated_at into Date objects; SyncStateSchema is
      // `.strict()` and expects those two as ISO strings if present at all.
      // Neither is ever read back out of `validatedState` below (updated_at
      // comes from the SQL's own CURRENT_TIMESTAMP; created_at isn't written
      // at all), so omitting them here is safe.
      const validatedState = SyncStateSchema.parse({
        id: state.id,
        contact_id: state.contact_id,
        apple_identifier: state.apple_identifier,
        change_token: state.change_token,
        last_synced: state.last_synced.toISOString(),
        sync_status: state.sync_status,
        sync_direction: state.sync_direction,
        conflict_data: state.conflict_data,
        metadata: state.metadata,
      });

      // SECURITY: Validate and serialize conflict_data if present
      let safeConflictData: string | null = null;
      if (validatedState.conflict_data) {
        const validatedConflict = ConflictDataSchema.parse(
          validatedState.conflict_data
        );
        safeConflictData = JSON.stringify(validatedConflict);
      }

      // SECURITY: Validate and serialize metadata
      const validatedMetadata = SyncMetadataSchema.parse(
        validatedState.metadata
      );
      const safeMetadata = JSON.stringify(validatedMetadata);

      const sql = `
        INSERT OR REPLACE INTO apple_sync_state
        (id, contact_id, apple_identifier, change_token, last_synced, sync_status, sync_direction, conflict_data, metadata, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      `;

      this.db
        .prepare(sql)
        .run(
          validatedState.id,
          validatedState.contact_id || null,
          validatedState.apple_identifier,
          validatedState.change_token || null,
          validatedState.last_synced,
          validatedState.sync_status,
          validatedState.sync_direction,
          safeConflictData,
          safeMetadata
        );

      logger.info('Sync state saved successfully', {
        syncStateId: validatedState.id,
        contactId: validatedState.contact_id,
        status: validatedState.sync_status,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        logger.error('SECURITY: Invalid sync state data structure detected', {
          errors: error.issues,
          syncStateId: state.id,
        });
        throw new Error(
          `Sync state validation failed: ${error.issues[0].message}`
        );
      }

      logger.error('Failed to save sync state:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        syncStateId: state.id,
      });
      throw error;
    }
  }

  /**
   * Update sync status for a sync state
   * @param id - Sync state ID
   * @param status - New status
   * @param metadata - Optional updated metadata
   */
  async updateStatus(
    id: string,
    status: 'pending' | 'synced' | 'conflict' | 'error',
    metadata?: Partial<SyncState['metadata']>
  ): Promise<void> {
    try {
      let sql = `
        UPDATE apple_sync_state
        SET sync_status = ?, updated_at = CURRENT_TIMESTAMP
      `;
      const params: any[] = [status];

      if (metadata) {
        const validatedMetadata = SyncMetadataSchema.parse(metadata);
        sql += ', metadata = ?';
        params.push(JSON.stringify(validatedMetadata));
      }

      sql += ' WHERE id = ?';
      params.push(id);

      this.db.prepare(sql).run(...params);

      logger.info('Sync state status updated', {
        syncStateId: id,
        newStatus: status,
      });
    } catch (error) {
      logger.error('Failed to update sync state status:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        syncStateId: id,
        status,
      });
      throw error;
    }
  }

  /**
   * Delete sync state by ID
   * @param id - Sync state ID
   */
  async delete(id: string): Promise<void> {
    try {
      const sql = 'DELETE FROM apple_sync_state WHERE id = ?';
      this.db.prepare(sql).run(id);

      logger.info('Sync state deleted', { syncStateId: id });
    } catch (error) {
      logger.error('Failed to delete sync state:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        syncStateId: id,
      });
      throw error;
    }
  }

  /**
   * Delete all sync states and return affected contact IDs
   * @returns Array of contact IDs that had sync states
   */
  async deleteAll(): Promise<string[]> {
    try {
      const rows = this.db
        .prepare(
          'SELECT DISTINCT contact_id FROM apple_sync_state WHERE contact_id IS NOT NULL'
        )
        .all() as Array<{ contact_id: string }>;
      const contactIds = rows.map((r) => r.contact_id);

      this.db.prepare('DELETE FROM apple_sync_state').run();

      logger.info('All sync states deleted', { count: contactIds.length });
      return contactIds;
    } catch (error) {
      logger.error('Failed to delete all sync states:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Delete sync state by contact ID
   * @param contactId - Contact entity ID
   */
  async deleteByContactId(contactId: string): Promise<void> {
    try {
      const sql = 'DELETE FROM apple_sync_state WHERE contact_id = ?';
      this.db.prepare(sql).run(contactId);

      logger.info('Sync state deleted for contact', { contactId });
    } catch (error) {
      logger.error('Failed to delete sync state by contact ID:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        contactId,
      });
      throw error;
    }
  }

  /**
   * Get sync state statistics
   * @returns Statistics about sync states
   */
  async getStats(): Promise<{
    total: number;
    pending: number;
    synced: number;
    conflicts: number;
    errors: number;
  }> {
    try {
      const sql = `
        SELECT
          COUNT(*) as total,
          SUM(CASE WHEN sync_status = 'pending' THEN 1 ELSE 0 END) as pending,
          SUM(CASE WHEN sync_status = 'synced' THEN 1 ELSE 0 END) as synced,
          SUM(CASE WHEN sync_status = 'conflict' THEN 1 ELSE 0 END) as conflicts,
          SUM(CASE WHEN sync_status = 'error' THEN 1 ELSE 0 END) as errors
        FROM apple_sync_state
      `;

      const row = this.db.prepare(sql).get() as any;

      return {
        total: row.total || 0,
        pending: row.pending || 0,
        synced: row.synced || 0,
        conflicts: row.conflicts || 0,
        errors: row.errors || 0,
      };
    } catch (error) {
      logger.error('Failed to get sync state stats:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Convert database row to SyncState object
   * @private
   */
  private rowToSyncState(row: any): SyncState {
    return {
      id: row.id,
      contact_id: row.contact_id,
      apple_identifier: row.apple_identifier,
      change_token: row.change_token,
      last_synced: new Date(row.last_synced),
      sync_status: row.sync_status,
      sync_direction: row.sync_direction,
      conflict_data: row.conflict_data ? JSON.parse(row.conflict_data) : null,
      metadata: row.metadata ? JSON.parse(row.metadata) : {},
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      contact_name: row.contact_name ?? null,
    };
  }
}
