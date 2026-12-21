// SPDX-License-Identifier: EUPL-1.2
/**
 * Suggestion blocklist sub-service — owns the
 * `dismissed_email_blocklist` table.
 *
 * Phase 2.9 split. Composed by the facade and by
 * `SuggestionWorkflowService` (dismissSuggestion / bulkDismiss both
 * add to the blocklist after the repo-level status flip).
 *
 * Columns are the live ones, as rebuilt by migration 20260214100000:
 * `id INTEGER PRIMARY KEY AUTOINCREMENT, email (NOCASE, UNIQUE), reason,
 * dismissed_by, created_at`. There is no `suggestion_id` and no
 * `dismissed_at` (DW-334).
 *
 * Errors are non-fatal: a dismissal has already been recorded when the
 * blocklist is written, so each method logs and degrades. Logs never carry
 * the email address.
 */

import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { logger } from '../../../../utils/logger';

/**
 * SQLite constraint messages name columns, never values, so the message is
 * safe to log.
 */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}

/** Addresses per `IN (…)` read; well under SQLite's bound-parameter limit. */
const BLOCKLIST_LOOKUP_CHUNK = 500;

export class SuggestionBlocklistService {
  constructor(private readonly db: IDatabaseAccess | undefined) {}

  /**
   * Add an email to the dismissed email blocklist
   */
  async addToBlocklist(
    email: string,
    reason?: string,
    userId?: string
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
      // The dismissal itself is already stored; a blocklist write that fails
      // means the address can be suggested again, so log it as an error.
      logger.error('Failed to add email to blocklist', {
        error: errorMessage(error),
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
        error: errorMessage(err),
      });
      return false;
    }
  }

  /**
   * Story 77.3: which of `emails` are on the blocklist, lower-cased, in one
   * read per {@link BLOCKLIST_LOOKUP_CHUNK} addresses (an agent batch reads
   * it once, not once per person). Degrades to an empty set on error, like
   * {@link isEmailBlocked}.
   */
  async findBlockedEmails(emails: readonly string[]): Promise<Set<string>> {
    const blocked = new Set<string>();
    if (!this.db || emails.length === 0) return blocked;
    const db = this.db;
    const normalized = [
      ...new Set(emails.map((email) => email.toLowerCase().trim())),
    ];

    try {
      for (let i = 0; i < normalized.length; i += BLOCKLIST_LOOKUP_CHUNK) {
        const chunk = normalized.slice(i, i + BLOCKLIST_LOOKUP_CHUNK);
        const rows = await db.all<{ email: string }>(
          `SELECT email FROM dismissed_email_blocklist WHERE email IN (${chunk
            .map(() => '?')
            .join(', ')})`,
          chunk
        );
        for (const row of rows) blocked.add(row.email.toLowerCase());
      }
    } catch (err) {
      logger.warn('Failed to check email blocklist', {
        error: errorMessage(err),
      });
      return new Set<string>();
    }
    return blocked;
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
        'SELECT email FROM dismissed_email_blocklist ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?',
        [limit, offset]
      );
      return rows.map((r) => r.email);
    } catch (err) {
      logger.warn('Failed to get blocked emails', {
        error: errorMessage(err),
      });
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
        error: errorMessage(err),
      });
      return false;
    }
  }
}
