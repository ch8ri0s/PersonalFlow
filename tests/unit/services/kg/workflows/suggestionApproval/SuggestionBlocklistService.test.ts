// SPDX-License-Identifier: EUPL-1.2
/**
 * SuggestionBlocklistService Unit Tests
 *
 * Exercises the dismissed-email blocklist against real SQLite (:memory:),
 * driving every method through the canonical IDatabaseAccess run()/get()/all()
 * API rather than the raw better-sqlite3 handle. Also covers the service's
 * fault-tolerance contract: a missing db or a missing table degrades silently
 * instead of throwing.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { SuggestionBlocklistService } from '../../../../../../src/services/kg/workflows/suggestionApproval/SuggestionBlocklistService';
import { createDatabaseWrapper } from '../../../../../helpers/facade-factory';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';

// Mirrors the dismissed_email_blocklist schema after all three migrations
// (base table + reason column + unique email index).
const BLOCKLIST_SCHEMA = `
  CREATE TABLE IF NOT EXISTS dismissed_email_blocklist (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    dismissed_at TEXT NOT NULL DEFAULT (datetime('now')),
    dismissed_by TEXT,
    suggestion_id TEXT,
    reason TEXT NOT NULL DEFAULT 'user_dismissed'
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_dismissed_email_blocklist_email
    ON dismissed_email_blocklist(email);
`;

describe('SuggestionBlocklistService', () => {
  let db: Database.Database;
  let idb: IDatabaseAccess;
  let service: SuggestionBlocklistService;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(BLOCKLIST_SCHEMA);
    idb = createDatabaseWrapper(db) as IDatabaseAccess;
    service = new SuggestionBlocklistService(idb);
  });

  afterEach(() => {
    if (db.open) db.close();
  });

  function countRows(): number {
    return (
      db
        .prepare('SELECT COUNT(*) AS n FROM dismissed_email_blocklist')
        .get() as { n: number }
    ).n;
  }

  // ── addToBlocklist ───────────────────────────────────────────────────────────

  describe('addToBlocklist', () => {
    it('inserts a normalized (lower-cased, trimmed) email row', async () => {
      await service.addToBlocklist('  John@Example.COM  ', 'spam', 'user-1');

      const row = db
        .prepare('SELECT * FROM dismissed_email_blocklist')
        .get() as Record<string, unknown>;
      expect(row.email).toBe('john@example.com');
      expect(row.reason).toBe('spam');
      expect(row.dismissed_by).toBe('user-1');
    });

    it('defaults reason and dismissed_by when omitted', async () => {
      await service.addToBlocklist('a@b.com');

      const row = db
        .prepare('SELECT reason, dismissed_by FROM dismissed_email_blocklist')
        .get() as { reason: string; dismissed_by: string };
      expect(row.reason).toBe('user_dismissed');
      expect(row.dismissed_by).toBe('system');
    });

    it('is idempotent — INSERT OR IGNORE skips a duplicate email', async () => {
      await service.addToBlocklist('dup@example.com');
      await service.addToBlocklist('dup@example.com', 'second attempt');

      expect(countRows()).toBe(1);
    });
  });

  // ── isEmailBlocked ───────────────────────────────────────────────────────────

  describe('isEmailBlocked', () => {
    it('returns true for a blocked email (case-insensitive input)', async () => {
      await service.addToBlocklist('blocked@example.com');

      expect(await service.isEmailBlocked('BLOCKED@Example.com')).toBe(true);
    });

    it('returns false for an email that is not blocked', async () => {
      expect(await service.isEmailBlocked('clean@example.com')).toBe(false);
    });
  });

  // ── getBlockedEmails ─────────────────────────────────────────────────────────

  describe('getBlockedEmails', () => {
    // Insert directly with explicit dismissed_at so DESC ordering is deterministic.
    function seed(email: string, dismissedAt: string): void {
      db.prepare(
        `INSERT INTO dismissed_email_blocklist (id, email, dismissed_at)
         VALUES (?, ?, ?)`
      ).run(`id-${email}`, email, dismissedAt);
    }

    it('returns all blocked emails ordered by dismissed_at DESC', async () => {
      seed('old@example.com', '2026-01-01 00:00:00');
      seed('mid@example.com', '2026-03-01 00:00:00');
      seed('new@example.com', '2026-06-01 00:00:00');

      const emails = await service.getBlockedEmails();
      expect(emails).toEqual([
        'new@example.com',
        'mid@example.com',
        'old@example.com',
      ]);
    });

    it('honours limit and offset', async () => {
      seed('old@example.com', '2026-01-01 00:00:00');
      seed('mid@example.com', '2026-03-01 00:00:00');
      seed('new@example.com', '2026-06-01 00:00:00');

      const page = await service.getBlockedEmails({ limit: 1, offset: 1 });
      expect(page).toEqual(['mid@example.com']);
    });

    it('returns an empty array when nothing is blocked', async () => {
      expect(await service.getBlockedEmails()).toEqual([]);
    });
  });

  // ── removeFromBlocklist ──────────────────────────────────────────────────────

  describe('removeFromBlocklist', () => {
    it('removes a blocked email and reports the change', async () => {
      await service.addToBlocklist('remove@example.com');

      const removed = await service.removeFromBlocklist('REMOVE@example.com');
      expect(removed).toBe(true);
      expect(countRows()).toBe(0);
    });

    it('returns false when the email was not blocked', async () => {
      expect(await service.removeFromBlocklist('ghost@example.com')).toBe(
        false
      );
    });
  });

  // ── fault tolerance ──────────────────────────────────────────────────────────

  describe('graceful degradation', () => {
    it('no-ops every method when constructed without a database', async () => {
      const noDb = new SuggestionBlocklistService(undefined);

      await expect(noDb.addToBlocklist('x@y.com')).resolves.toBeUndefined();
      expect(await noDb.isEmailBlocked('x@y.com')).toBe(false);
      expect(await noDb.getBlockedEmails()).toEqual([]);
      expect(await noDb.removeFromBlocklist('x@y.com')).toBe(false);
    });

    it('degrades silently when the table does not exist', async () => {
      const freshDb = new Database(':memory:'); // no schema created
      const wrapper = createDatabaseWrapper(freshDb) as IDatabaseAccess;
      const svc = new SuggestionBlocklistService(wrapper);

      // None of these should throw despite the missing table.
      await expect(svc.addToBlocklist('x@y.com')).resolves.toBeUndefined();
      expect(await svc.isEmailBlocked('x@y.com')).toBe(false);
      expect(await svc.getBlockedEmails()).toEqual([]);
      expect(await svc.removeFromBlocklist('x@y.com')).toBe(false);

      freshDb.close();
    });
  });
});
