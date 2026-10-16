// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Write-Back Queue Repository
 *
 * Manages the write_back_queue table for tracking changes
 * that need to be synced back to Apple Contacts.
 * Follows AppleSyncStateRepository pattern.
 *
 * @module WriteBackQueueRepository
 */

import { z } from 'zod';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { logger } from '../../../utils/logger';

/**
 * Write-back queue entry status
 */
export type WriteBackStatus = 'pending' | 'processing' | 'completed' | 'failed';

/**
 * Write-back queue entry interface
 */
export interface WriteBackEntry {
  id: string;
  contact_id: string;
  apple_identifier: string;
  field_name: string;
  old_value: string | null;
  new_value: string | null;
  queued_at: string;
  processed_at: string | null;
  status: WriteBackStatus;
  retry_count: number;
  error_message: string | null;
}

/**
 * Zod schema for write-back entry validation
 */
export const WriteBackEntrySchema = z.object({
  id: z.string().uuid(),
  contact_id: z.string().uuid(),
  apple_identifier: z.string().min(1).max(255),
  field_name: z.string().min(1),
  old_value: z.string().nullable(),
  new_value: z.string().nullable(),
  queued_at: z.string(),
  processed_at: z.string().nullable(),
  status: z.enum(['pending', 'processing', 'completed', 'failed']),
  retry_count: z.number().int().min(0),
  error_message: z.string().nullable(),
});

/**
 * Queue statistics
 */
export interface WriteBackQueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  total: number;
}

/**
 * Write-Back Queue Repository
 */
export class WriteBackQueueRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Add a new entry to the write-back queue
   */
  async enqueue(entry: WriteBackEntry): Promise<void> {
    try {
      const validated = WriteBackEntrySchema.parse(entry);

      const sql = `
        INSERT INTO write_back_queue
        (id, contact_id, apple_identifier, field_name, old_value, new_value, queued_at, status, retry_count)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      this.db
        .prepare(sql)
        .run(
          validated.id,
          validated.contact_id,
          validated.apple_identifier,
          validated.field_name,
          validated.old_value,
          validated.new_value,
          validated.queued_at,
          validated.status,
          validated.retry_count
        );

      logger.info('Write-back entry enqueued', {
        entryId: validated.id,
        contactId: validated.contact_id,
        fieldName: validated.field_name,
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        logger.error('SECURITY: Invalid write-back entry data', {
          errors: error.issues,
        });
        throw new Error(
          `Write-back entry validation failed: ${error.issues[0].message}`
        );
      }
      logger.error('Failed to enqueue write-back entry:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Get oldest pending entries and mark them as processing
   */
  async dequeue(batchSize: number): Promise<WriteBackEntry[]> {
    try {
      await this.db.beginTransaction();
      try {
        const selectSql = `
          SELECT * FROM write_back_queue
          WHERE status = 'pending'
          ORDER BY queued_at ASC
          LIMIT ?
        `;

        const rows = this.db.prepare(selectSql).all(batchSize) as any[];

        if (rows.length === 0) {
          await this.db.commitTransaction();
          return [];
        }

        const ids = rows.map((r) => r.id);
        const placeholders = ids.map(() => '?').join(',');
        const updateSql = `
          UPDATE write_back_queue
          SET status = 'processing'
          WHERE id IN (${placeholders})
        `;

        this.db.prepare(updateSql).run(...ids);
        await this.db.commitTransaction();

        return rows.map((row: any) => this.rowToEntry(row));
      } catch (innerError) {
        await this.db.rollbackTransaction();
        throw innerError;
      }
    } catch (error) {
      logger.error('Failed to dequeue write-back entries:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Mark an entry as completed
   */
  async markCompleted(id: string): Promise<void> {
    try {
      const sql = `
        UPDATE write_back_queue
        SET status = 'completed', processed_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `;

      this.db.prepare(sql).run(id);

      logger.info('Write-back entry completed', { entryId: id });
    } catch (error) {
      logger.error('Failed to mark write-back entry as completed:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        entryId: id,
      });
      throw error;
    }
  }

  /**
   * Mark an entry as failed with error message
   */
  async markFailed(id: string, errorMessage: string): Promise<void> {
    try {
      const sql = `
        UPDATE write_back_queue
        SET status = 'failed',
            processed_at = CURRENT_TIMESTAMP,
            error_message = ?,
            retry_count = retry_count + 1
        WHERE id = ?
      `;

      this.db.prepare(sql).run(errorMessage, id);

      logger.info('Write-back entry failed', {
        entryId: id,
        errorMessage,
      });
    } catch (error) {
      logger.error('Failed to mark write-back entry as failed:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        entryId: id,
      });
      throw error;
    }
  }

  /**
   * Put dequeued entries back to `pending` without counting a retry — a drain
   * that halted because writes are not allowed right now (privacy consent
   * refused, or write-back switched off mid-drain). The entries replay on the
   * next drain once writes are allowed again. Only `processing` rows move, so
   * a row another path already settled is left alone. Returns the number of
   * rows moved.
   */
  async requeue(ids: readonly string[]): Promise<number> {
    if (ids.length === 0) return 0;
    try {
      const placeholders = ids.map(() => '?').join(',');
      const sql = `
        UPDATE write_back_queue
        SET status = 'pending'
        WHERE status = 'processing' AND id IN (${placeholders})
      `;

      const result = this.db.prepare(sql).run(...ids);
      const count = result.changes || 0;

      logger.info('Write-back entries requeued', {
        requested: ids.length,
        requeued: count,
      });

      return count;
    } catch (error) {
      logger.error('Failed to requeue write-back entries:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Get queue statistics by status
   */
  async getQueueStats(): Promise<WriteBackQueueStats> {
    try {
      const sql = `
        SELECT
          COUNT(*) as total,
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
          SUM(CASE WHEN status = 'processing' THEN 1 ELSE 0 END) as processing,
          SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed
        FROM write_back_queue
      `;

      const row = this.db.prepare(sql).get() as any;

      return {
        total: row.total || 0,
        pending: row.pending || 0,
        processing: row.processing || 0,
        completed: row.completed || 0,
        failed: row.failed || 0,
      };
    } catch (error) {
      logger.error('Failed to get write-back queue stats:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Reset failed entries with retry_count < maxRetries back to pending
   */
  async retryFailed(maxRetries: number): Promise<number> {
    try {
      const sql = `
        UPDATE write_back_queue
        SET status = 'pending', error_message = NULL
        WHERE status = 'failed' AND retry_count < ?
      `;

      const result = this.db.prepare(sql).run(maxRetries);
      const count = result.changes || 0;

      logger.info('Write-back failed entries retried', {
        retriedCount: count,
        maxRetries,
      });

      return count;
    } catch (error) {
      logger.error('Failed to retry failed write-back entries:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Find entries by contact ID
   */
  async findByContactId(contactId: string): Promise<WriteBackEntry[]> {
    try {
      const sql = `
        SELECT * FROM write_back_queue
        WHERE contact_id = ?
        ORDER BY queued_at DESC
      `;

      const rows = this.db.prepare(sql).all(contactId) as any[];
      return rows.map((row) => this.rowToEntry(row));
    } catch (error) {
      logger.error('Failed to find write-back entries by contact ID:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        contactId,
      });
      throw error;
    }
  }

  /**
   * Convert database row to WriteBackEntry
   */
  private rowToEntry(row: any): WriteBackEntry {
    return {
      id: row.id,
      contact_id: row.contact_id,
      apple_identifier: row.apple_identifier,
      field_name: row.field_name,
      old_value: row.old_value,
      new_value: row.new_value,
      queued_at: row.queued_at,
      processed_at: row.processed_at,
      status: row.status,
      retry_count: row.retry_count,
      error_message: row.error_message,
    };
  }
}
