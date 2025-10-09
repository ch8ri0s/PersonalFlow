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
import type { DatabaseService } from '../types/services';
import { logger } from '../utils/logger';

/**
 * Zod validation schemas for secure data handling
 * SECURITY: Prevents SQL injection and validates all user-controlled data
 */

// Apple identifier validation - strict format to prevent injection
const AppleIdentifierSchema = z.string()
  .min(1)
  .max(255)
  .regex(/^[a-zA-Z0-9:\-_]+$/, 'Invalid Apple identifier format');

// Conflict data validation schema
const ConflictDataSchema = z.object({
  local_value: z.any(),
  apple_value: z.any(),
  field_name: z.string(),
  resolution_strategy: z.enum(['prefer_local', 'prefer_apple', 'newest', 'manual']).optional()
}).strict();

// Sync metadata validation schema
const SyncMetadataSchema = z.object({
  sync_started_at: z.string().datetime().optional(),
  sync_completed_at: z.string().datetime().optional(),
  error_count: z.number().optional(),
  last_error: z.string().max(1000).optional(),
  retry_count: z.number().optional(),
  last_retry: z.string().datetime().optional(),
  source: z.string().optional()
}).strict();

// Complete sync state validation schema
const SyncStateSchema = z.object({
  id: z.string().uuid(),
  contact_id: z.string().uuid().optional().nullable(),
  apple_identifier: AppleIdentifierSchema,
  change_token: z.string().nullable().optional(),
  last_synced: z.string().datetime(),
  sync_status: z.enum(['pending', 'synced', 'conflict', 'error']),
  sync_direction: z.enum(['to_apple', 'from_apple', 'bidirectional']),
  conflict_data: ConflictDataSchema.nullable().optional(),
  metadata: SyncMetadataSchema
});

/**
 * Sync State Interface
 */
export interface SyncState {
  id: string;
  contact_id?: string | null;
  apple_identifier: string;
  change_token?: string | null;
  last_synced: Date;
  sync_status: 'pending' | 'synced' | 'conflict' | 'error';
  sync_direction: 'to_apple' | 'from_apple' | 'bidirectional';
  conflict_data?: {
    local_value: any;
    apple_value: any;
    field_name: string;
    resolution_strategy?: 'prefer_local' | 'prefer_apple' | 'newest' | 'manual';
  } | null;
  metadata: {
    sync_started_at?: string;
    sync_completed_at?: string;
    error_count?: number;
    last_error?: string;
    retry_count?: number;
    last_retry?: string;
    source?: string;
  };
  created_at?: Date;
  updated_at?: Date;
}

/**
 * Apple Sync State Repository
 *
 * Encapsulates all database access for apple_sync_state table.
 * Provides clean abstraction layer for testability and maintainability.
 */
export class AppleSyncStateRepository {
  constructor(private db: DatabaseService) {}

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
        appleId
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
        contactId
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
      let sql = 'SELECT * FROM apple_sync_state WHERE 1=1';
      const params: any[] = [];

      if (filter?.status) {
        sql += ' AND sync_status = ?';
        params.push(filter.status);
      }

      if (filter?.direction) {
        sql += ' AND sync_direction = ?';
        params.push(filter.direction);
      }

      sql += ' ORDER BY last_synced DESC';

      const rows = this.db.prepare(sql).all(...params) as any[];

      return rows.map(row => this.rowToSyncState(row));
    } catch (error) {
      logger.error('Failed to find sync states:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        filter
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

      return rows.map(row => this.rowToSyncState(row));
    } catch (error) {
      logger.error('Failed to find pending conflicts:', {
        error: error instanceof Error ? error.message : 'Unknown error'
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
      // SECURITY: Validate entire sync state structure
      const validatedState = SyncStateSchema.parse({
        ...state,
        last_synced: state.last_synced.toISOString()
      });

      // SECURITY: Validate and serialize conflict_data if present
      let safeConflictData: string | null = null;
      if (validatedState.conflict_data) {
        const validatedConflict = ConflictDataSchema.parse(validatedState.conflict_data);
        safeConflictData = JSON.stringify(validatedConflict);
      }

      // SECURITY: Validate and serialize metadata
      const validatedMetadata = SyncMetadataSchema.parse(validatedState.metadata);
      const safeMetadata = JSON.stringify(validatedMetadata);

      const sql = `
        INSERT OR REPLACE INTO apple_sync_state
        (id, contact_id, apple_identifier, change_token, last_synced, sync_status, sync_direction, conflict_data, metadata, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      `;

      this.db.prepare(sql).run(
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
        status: validatedState.sync_status
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        logger.error('SECURITY: Invalid sync state data structure detected', {
          errors: error.issues,
          syncStateId: state.id
        });
        throw new Error(`Sync state validation failed: ${error.issues[0].message}`);
      }

      logger.error('Failed to save sync state:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        syncStateId: state.id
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
        newStatus: status
      });
    } catch (error) {
      logger.error('Failed to update sync state status:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        syncStateId: id,
        status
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
        syncStateId: id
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
        contactId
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
        errors: row.errors || 0
      };
    } catch (error) {
      logger.error('Failed to get sync state stats:', {
        error: error instanceof Error ? error.message : 'Unknown error'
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
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined
    };
  }
}
