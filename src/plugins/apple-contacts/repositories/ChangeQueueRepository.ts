// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Change Queue Repository
 * Manages detected_changes table for Mac Contacts change tracking.
 *
 * @module ChangeQueueRepository
 */

import { logger } from '../../../utils/logger';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { DetectedChange } from '../../../types/sync';

export class ChangeQueueRepository {
  constructor(private db: IDatabaseAccess) {}

  /**
   * Save a detected change to the queue
   */
  async save(change: DetectedChange): Promise<void> {
    try {
      const sql = `
        INSERT OR REPLACE INTO detected_changes
        (id, sync_state_id, contact_id, change_type, field_diffs, status, detected_at, resolved_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `;

      this.db
        .prepare(sql)
        .run(
          change.id,
          change.sync_state_id,
          change.contact_id,
          change.change_type,
          JSON.stringify(change.field_diffs),
          change.status,
          change.detected_at,
          change.resolved_at || null
        );
    } catch (error) {
      logger.error('Failed to save detected change:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        changeId: change.id,
      });
      throw error;
    }
  }

  /**
   * Find a single change by ID
   */
  async findById(id: string): Promise<DetectedChange | null> {
    try {
      const sql = `
        SELECT dc.*, e.name as contact_name
        FROM detected_changes dc
        LEFT JOIN entities e ON dc.contact_id = e.id
        WHERE dc.id = ?
      `;

      const row = this.db.prepare(sql).get(id) as any;
      return row ? this.rowToDetectedChange(row) : null;
    } catch (error) {
      logger.error('Failed to find change by ID:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        changeId: id,
      });
      throw error;
    }
  }

  /**
   * Find all pending changes
   */
  async findPending(): Promise<DetectedChange[]> {
    try {
      const sql = `
        SELECT dc.*, e.name as contact_name
        FROM detected_changes dc
        LEFT JOIN entities e ON dc.contact_id = e.id
        WHERE dc.status = 'pending'
        ORDER BY dc.detected_at DESC
      `;

      const rows = this.db.prepare(sql).all() as any[];
      return rows.map((row) => this.rowToDetectedChange(row));
    } catch (error) {
      logger.error('Failed to find pending changes:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Find changes by contact ID
   */
  async findByContactId(contactId: string): Promise<DetectedChange[]> {
    try {
      const sql = `
        SELECT dc.*, COALESCE(e.name, 'Unknown') as contact_name
        FROM detected_changes dc
        LEFT JOIN entities e ON dc.contact_id = e.id
        WHERE dc.contact_id = ?
        ORDER BY dc.detected_at DESC
      `;

      const rows = this.db.prepare(sql).all(contactId) as any[];
      return rows.map((row) => this.rowToDetectedChange(row));
    } catch (error) {
      logger.error('Failed to find changes by contact ID:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        contactId,
      });
      throw error;
    }
  }

  /**
   * Update change status
   */
  async updateStatus(
    id: string,
    status: DetectedChange['status']
  ): Promise<void> {
    try {
      const resolvedAt =
        status === 'accepted' || status === 'ignored' || status === 'applied'
          ? new Date().toISOString()
          : null;

      const sql = `
        UPDATE detected_changes
        SET status = ?, resolved_at = ?
        WHERE id = ?
      `;

      this.db.prepare(sql).run(status, resolvedAt, id);
    } catch (error) {
      logger.error('Failed to update change status:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        changeId: id,
        status,
      });
      throw error;
    }
  }

  /**
   * Get change queue statistics
   */
  async getStats(): Promise<{
    pending: number;
    accepted: number;
    ignored: number;
    applied: number;
  }> {
    try {
      const sql = `
        SELECT
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
          SUM(CASE WHEN status = 'accepted' THEN 1 ELSE 0 END) as accepted,
          SUM(CASE WHEN status = 'ignored' THEN 1 ELSE 0 END) as ignored,
          SUM(CASE WHEN status = 'applied' THEN 1 ELSE 0 END) as applied
        FROM detected_changes
      `;

      const row = this.db.prepare(sql).get() as any;
      return {
        pending: row?.pending || 0,
        accepted: row?.accepted || 0,
        ignored: row?.ignored || 0,
        applied: row?.applied || 0,
      };
    } catch (error) {
      logger.error('Failed to get change stats:', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      throw error;
    }
  }

  /**
   * Delete changes by contact ID
   */
  async deleteByContactId(contactId: string): Promise<void> {
    try {
      const sql = 'DELETE FROM detected_changes WHERE contact_id = ?';
      this.db.prepare(sql).run(contactId);
    } catch (error) {
      logger.error('Failed to delete changes by contact ID:', {
        error: error instanceof Error ? error.message : 'Unknown error',
        contactId,
      });
      throw error;
    }
  }

  /**
   * Convert database row to DetectedChange
   */
  private rowToDetectedChange(row: any): DetectedChange {
    return {
      id: row.id,
      sync_state_id: row.sync_state_id,
      contact_id: row.contact_id,
      contact_name: row.contact_name || 'Unknown',
      change_type: row.change_type,
      field_diffs: row.field_diffs ? JSON.parse(row.field_diffs) : [],
      status: row.status,
      detected_at: row.detected_at,
      resolved_at: row.resolved_at || undefined,
    };
  }
}
