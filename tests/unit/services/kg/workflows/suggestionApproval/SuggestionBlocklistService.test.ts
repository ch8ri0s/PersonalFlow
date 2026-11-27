// SPDX-License-Identifier: EUPL-1.2
/**
 * SuggestionBlocklistService Unit Tests
 *
 * Exercises the dismissed-email blocklist against real SQLite (:memory:),
 * driving every method through the canonical IDatabaseAccess run()/get()/all()
 * API rather than the raw better-sqlite3 handle. Also covers the service's
 * fault-tolerance contract: a missing db or a missing table degrades silently
 * instead of throwing, and no log line carries the email address (DW-334).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { SuggestionBlocklistService } from '../../../../../../src/services/kg/workflows/suggestionApproval/SuggestionBlocklistService';
import { createDatabaseWrapper } from '../../../../../helpers/facade-factory';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';
import { logger } from '../../../../../../src/utils/logger';
import { DISMISSED_EMAIL_BLOCKLIST_DDL } from '../../../../../helpers/blocklist-schema';

// The live schema (see tests/helpers/blocklist-schema.ts), not a hand copy.
const BLOCKLIST_SCHEMA = DISMISSED_EMAIL_BLOCKLIST_DDL;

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

    it('lets SQLite assign the integer id', async () => {
      await service.addToBlocklist('a@b.com');
      await service.addToBlocklist('c@d.com');

      const ids = db
        .prepare('SELECT id FROM dismissed_email_blocklist ORDER BY id')
        .all() as Array<{ id: number }>;
      expect(ids.map((r) => r.id)).toEqual([1, 2]);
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

  // ── findBlockedEmails (Story 77.3) ──────────────────────────────────────────

  describe('findBlockedEmails', () => {
    it('returns which of the addresses are blocked, lower-cased', async () => {
      await service.addToBlocklist('ada@example.com');
      await service.addToBlocklist('bob@example.com');

      const blocked = await service.findBlockedEmails([
        ' ADA@example.com ',
        'carl@example.com',
        'bob@example.com',
        'bob@example.com',
      ]);
      expect([...blocked].sort((a, b) => a.localeCompare(b))).toEqual([
        'ada@example.com',
        'bob@example.com',
      ]);
    });

    it('reads more addresses than one IN list holds', async () => {
      await service.addToBlocklist('last@example.com');
      const emails = Array.from(
        { length: 1200 },
        (_, i) => `p${i}@example.com`
      );
      emails.push('last@example.com');
      expect([...(await service.findBlockedEmails(emails))]).toEqual([
        'last@example.com',
      ]);
    });

    it('answers an empty set for no addresses, no db, or a failed read', async () => {
      expect((await service.findBlockedEmails([])).size).toBe(0);
      expect(
        (
          await new SuggestionBlocklistService(undefined).findBlockedEmails([
            'a@b.com',
          ])
        ).size
      ).toBe(0);
      db.exec('DROP TABLE dismissed_email_blocklist');
      expect((await service.findBlockedEmails(['a@b.com'])).size).toBe(0);
    });
  });

  // ── getBlockedEmails ─────────────────────────────────────────────────────────

  describe('getBlockedEmails', () => {
    // Insert directly with explicit created_at so DESC ordering is deterministic.
    function seed(email: string, createdAt: string): void {
      db.prepare(
        `INSERT INTO dismissed_email_blocklist (email, created_at)
         VALUES (?, ?)`
      ).run(email, createdAt);
    }

    it('returns the newest of two rows written in the same second first', async () => {
      seed('first@example.com', '2026-06-01 00:00:00');
      seed('second@example.com', '2026-06-01 00:00:00');

      expect(await service.getBlockedEmails()).toEqual([
        'second@example.com',
        'first@example.com',
      ]);
    });

    it('returns all blocked emails ordered by created_at DESC', async () => {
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

    it('never logs the email address when a call fails', async () => {
      const freshDb = new Database(':memory:'); // no schema: every call fails
      const svc = new SuggestionBlocklistService(
        createDatabaseWrapper(freshDb) as IDatabaseAccess
      );
      const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
      const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});

      await svc.addToBlocklist('Secret.Person@Example.com');
      await svc.isEmailBlocked('Secret.Person@Example.com');
      await svc.getBlockedEmails();
      await svc.removeFromBlocklist('Secret.Person@Example.com');

      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledTimes(3);
      const logged = JSON.stringify([
        ...errorSpy.mock.calls,
        ...warnSpy.mock.calls,
      ]).toLowerCase();
      expect(logged).not.toContain('secret.person');
      expect(logged).toContain('no such table');

      errorSpy.mockRestore();
      warnSpy.mockRestore();
      freshDb.close();
    });
  });
});
