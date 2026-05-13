// SPDX-License-Identifier: EUPL-1.2
/**
 * Suggestion blocklist sub-service — owns the
 * `dismissed_email_blocklist` table.
 *
 * Phase 2.9 split. Composed by the facade and by
 * `SuggestionWorkflowService` (dismissSuggestion / bulkDismiss both
 * add to the blocklist after the repo-level status flip).
 *
 * Errors are intentionally non-fatal (the table may not exist yet if
 * the migration hasn't run); each method logs and degrades gracefully.
 */

import { randomUUID } from 'node:crypto';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { logger } from '../../../../utils/logger';

export class SuggestionBlocklistService {
  constructor(private readonly db: IDatabaseAccess | undefined) {}

  /**
   * Add an email to the dismissed email blocklist
   */
  async addToBlocklist(
    email: string,
    reason?: string,
    userId?: string,
    suggestionId?: string
  ): Promise<void> {
    if (!this.db) {
      logger.warn('Cannot add to blocklist: database not available');
      return;
    }

    const normalizedEmail = email.toLowerCase().trim();

    try {
      this.db.db
        .prepare(
          `INSERT OR IGNORE INTO dismissed_email_blocklist
         (id, email, reason, dismissed_by, suggestion_id)
         VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          randomUUID(),
          normalizedEmail,
          reason || 'user_dismissed',
          userId || 'system',
          suggestionId || null
        );
    } catch (error) {
      // Table may not exist yet if migration hasn't run
      logger.warn('Failed to add email to blocklist', {
        email: normalizedEmail,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  /**
   * Check if an email is in the dismissed blocklist
   */
  async isEmailBlocked(email: string): Promise<boolean> {
    if (!this.db) return false;

    const normalizedEmail = email.toLowerCase().trim();

    try {
      const row = this.db.db
        .prepare(
          'SELECT 1 FROM dismissed_email_blocklist WHERE email = ? LIMIT 1'
        )
        .get(normalizedEmail);
      return !!row;
    } catch (err) {
      logger.warn('Failed to check email blocklist', {
        email: normalizedEmail,
        error: err,
      });
      return false;
    }
  }

  /**
   * Get blocked emails with optional pagination
   */
  async getBlockedEmails(options?: {
    limit?: number;
    offset?: number;
  }): Promise<string[]> {
    if (!this.db) return [];

    try {
      const limit = options?.limit ?? 1000;
      const offset = options?.offset ?? 0;
      const rows = this.db.db
        .prepare(
          'SELECT email FROM dismissed_email_blocklist ORDER BY dismissed_at DESC LIMIT ? OFFSET ?'
        )
        .all(limit, offset) as Array<{ email: string }>;
      return rows.map((r) => r.email);
    } catch (err) {
      logger.warn('Failed to get blocked emails', { error: err });
      return [];
    }
  }

  /**
   * Remove an email from the blocklist (for recovery)
   */
  async removeFromBlocklist(email: string): Promise<boolean> {
    if (!this.db) return false;

    const normalizedEmail = email.toLowerCase().trim();

    try {
      const result = this.db.db
        .prepare('DELETE FROM dismissed_email_blocklist WHERE email = ?')
        .run(normalizedEmail);
      return result.changes > 0;
    } catch (err) {
      logger.warn('Failed to remove email from blocklist', {
        email: normalizedEmail,
        error: err,
      });
      return false;
    }
  }
}
