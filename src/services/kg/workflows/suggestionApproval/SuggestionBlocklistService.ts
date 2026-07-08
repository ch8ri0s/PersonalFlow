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
    // Retained for caller compatibility (SuggestionWorkflowService threads
    // the originating suggestion through here) — the table dropped its
    // suggestion_id column in migration 20260214100000, so it can no longer
    // be persisted.
    _suggestionId?: string
  ): Promise<void> {
    if (!this.db) {
      logger.warn('Cannot add to blocklist: database not available');
      return;
    }
    // Hoist to a local const: the canonical IDatabaseAccess API is reached
    // through it (and a local avoids Sonar S2259 re-flagging the class field
    // as possibly-null after the guard).
    const db = this.db;

    const normalizedEmail = email.toLowerCase().trim();

    try {
      await db.run(
        `INSERT OR IGNORE INTO dismissed_email_blocklist
         (email, reason, dismissed_by)
         VALUES (?, ?, ?)`,
        [normalizedEmail, reason || 'user_dismissed', userId || 'system']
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
    const db = this.db;

    const normalizedEmail = email.toLowerCase().trim();

    try {
      const row = await db.get(
        'SELECT 1 FROM dismissed_email_blocklist WHERE email = ? LIMIT 1',
        [normalizedEmail]
      );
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
    const db = this.db;

    try {
      const limit = options?.limit ?? 1000;
      const offset = options?.offset ?? 0;
      const rows = await db.all<{ email: string }>(
        'SELECT email FROM dismissed_email_blocklist ORDER BY created_at DESC LIMIT ? OFFSET ?',
        [limit, offset]
      );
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
    const db = this.db;

    const normalizedEmail = email.toLowerCase().trim();

    try {
      const result = await db.run(
        'DELETE FROM dismissed_email_blocklist WHERE email = ?',
        [normalizedEmail]
      );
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
