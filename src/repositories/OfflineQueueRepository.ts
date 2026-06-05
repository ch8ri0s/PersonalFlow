// SPDX-License-Identifier: EUPL-1.2
/**
 * OfflineQueueRepository
 * Persistence for the offline operation queue (Story 6-8: Offline Operation).
 *
 * Routes all SQLite access through the canonical IDatabaseAccess layer.
 * Payloads are stored as serialized JSON strings; JSON.parse/stringify stays
 * in OfflineQueueService (this layer treats `payload` as an opaque string).
 */

import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { BaseRepository } from './BaseRepository';

/** Row shape for the `offline_queue` table (snake_case). */
export interface OfflineQueueRow {
  id: string;
  type: string;
  /** Serialized JSON string; service handles parse/stringify. */
  payload: string;
  created_at: string;
  retry_count: number;
  max_retries: number;
  last_error: string | null;
}

export class OfflineQueueRepository extends BaseRepository<OfflineQueueRow> {
  constructor(db: IDatabaseAccess) {
    super(db, 'offline_queue');
  }

  /**
   * Load all persisted operations ordered by creation time (oldest first).
   */
  findAllOrdered(): OfflineQueueRow[] {
    return this.executeQuery<OfflineQueueRow>(
      'SELECT * FROM offline_queue ORDER BY created_at ASC'
    );
  }

  /**
   * Insert a new operation row.
   */
  insertOperation(row: OfflineQueueRow): void {
    this.executeStatement(
      'INSERT INTO offline_queue (id, type, payload, created_at, retry_count, max_retries, last_error) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        row.id,
        row.type,
        row.payload,
        row.created_at,
        row.retry_count,
        row.max_retries,
        row.last_error,
      ]
    );
  }

  /**
   * Update retry bookkeeping for an existing operation.
   *
   * Hand-rolled (not BaseRepository.updateBy) because this table has no
   * `updated_at` column, and updateBy appends `updated_at = CURRENT_TIMESTAMP`.
   */
  updateRetryState(
    id: string,
    retry_count: number,
    last_error: string | null
  ): void {
    this.executeStatement(
      'UPDATE offline_queue SET retry_count = ?, last_error = ? WHERE id = ?',
      [retry_count, last_error, id]
    );
  }

  /**
   * Remove a processed or permanently failed operation.
   */
  removeOperation(id: string): void {
    this.executeStatement('DELETE FROM offline_queue WHERE id = ?', [id]);
  }

  // ==================== Unsupported CRUD (abstract stubs) ====================
  // This repository exposes only the four queue-specific methods above; the
  // generic CRUD surface is not part of its contract.

  async create(): Promise<OfflineQueueRow> {
    throw new Error('OfflineQueueRepository: use insertOperation instead');
  }

  async createMany(): Promise<OfflineQueueRow[]> {
    throw new Error('OfflineQueueRepository: use insertOperation instead');
  }

  async findById(): Promise<OfflineQueueRow | null> {
    throw new Error('OfflineQueueRepository: use findAllOrdered instead');
  }

  async findByIds(): Promise<OfflineQueueRow[]> {
    throw new Error('OfflineQueueRepository: use findAllOrdered instead');
  }

  async update(): Promise<OfflineQueueRow | null> {
    throw new Error('OfflineQueueRepository: use updateRetryState instead');
  }

  async delete(): Promise<boolean> {
    throw new Error('OfflineQueueRepository: use removeOperation instead');
  }
}
