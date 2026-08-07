// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, afterEach } from 'vitest';

import { vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import { JobChangeHintSuppressionRepository } from '../../../src/repositories/JobChangeHintSuppressionRepository';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';
// The REAL migration builds the table + unique pair index, so the ON CONFLICT
// semantics under test are the shipped schema's, not a hand-modeled mock's.
import { up as suppressionsUp } from '../../../src/database/migrations/20260713030000-add-job-change-hint-suppressions';

/**
 * Story 55.6 — the suppression store, tested against REAL SQLite semantics
 * (UNIQUE `(contact_id, sender_domain)` index + `ON CONFLICT … DO NOTHING`).
 * Idempotency cannot be proven against a mocked handle — the previous version
 * of this file implemented the conflict semantics inside its own Map mock.
 * Mirrors ContactInteractionRepository.test.ts; the table is created by
 * running the real migration 20260713030000's up().
 */
function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql, params) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql, params) => rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql, params) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb) => rawDb.transaction(cb as any)(),
    beginTransaction: () => rawDb.prepare('BEGIN').run(),
    commit: () => rawDb.prepare('COMMIT').run(),
    commitTransaction: () => rawDb.prepare('COMMIT').run(),
    rollback: () => rawDb.prepare('ROLLBACK').run(),
    rollbackTransaction: () => rawDb.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as IDatabaseAccess;
}

function countRows(rawDb: Database.Database): number {
  return (
    rawDb
      .prepare('SELECT COUNT(*) AS n FROM job_change_hint_suppressions')
      .get() as { n: number }
  ).n;
}

describe('JobChangeHintSuppressionRepository (Story 55.6)', () => {
  let rawDb: Database.Database;
  let repo: JobChangeHintSuppressionRepository;

  beforeEach(async () => {
    rawDb = new Database(':memory:');
    // FK targets referenced by the suppression table's schema (FKs are
    // enforced in this environment, so referenced rows must exist).
    rawDb.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY);
      CREATE TABLE ai_suggestions (id TEXT PRIMARY KEY);
      INSERT INTO entities (id) VALUES ('c-jane'), ('c-bob');
      INSERT INTO ai_suggestions (id) VALUES ('s-1');
    `);
    await suppressionsUp(rawDb as unknown as BetterSqlite3Ciphers.Database);
    repo = new JobChangeHintSuppressionRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
  });

  it('isSuppressed is false before any write, true after addSuppression for the same pair', () => {
    expect(repo.isSuppressed('c-jane', 'newco.com')).toBe(false);
    repo.addSuppression({
      contact_id: 'c-jane',
      sender_domain: 'newco.com',
      dismissed_by: 'user-1',
      suggestion_id: 's-1',
    });
    expect(repo.isSuppressed('c-jane', 'newco.com')).toBe(true);
    expect(countRows(rawDb)).toBe(1);
  });

  it('persists the full row (pair + dismissed_by + suggestion_id + dismissed_at default)', () => {
    repo.addSuppression({
      contact_id: 'c-jane',
      sender_domain: 'newco.com',
      dismissed_by: 'user-1',
      suggestion_id: 's-1',
    });
    const row = rawDb
      .prepare('SELECT * FROM job_change_hint_suppressions')
      .get() as Record<string, unknown>;
    expect(row).toMatchObject({
      contact_id: 'c-jane',
      sender_domain: 'newco.com',
      dismissed_by: 'user-1',
      suggestion_id: 's-1',
    });
    expect(typeof row.id).toBe('string');
    expect((row.id as string).length).toBeGreaterThan(0);
    // dismissed_at is stamped by the schema default.
    expect(typeof row.dismissed_at).toBe('string');
  });

  it('is scoped to the exact (contact_id, sender_domain) pair', () => {
    repo.addSuppression({ contact_id: 'c-jane', sender_domain: 'newco.com' });
    expect(repo.isSuppressed('c-jane', 'other.com')).toBe(false);
    expect(repo.isSuppressed('c-bob', 'newco.com')).toBe(false);
  });

  it('is idempotent: adding the same pair twice keeps exactly one row (real ON CONFLICT DO NOTHING)', () => {
    repo.addSuppression({
      contact_id: 'c-jane',
      sender_domain: 'newco.com',
      dismissed_by: 'user-1',
    });
    // Second dismiss of the same pair (different metadata) must be a no-op —
    // the FIRST row survives untouched.
    repo.addSuppression({
      contact_id: 'c-jane',
      sender_domain: 'newco.com',
      dismissed_by: 'user-2',
    });

    expect(countRows(rawDb)).toBe(1);
    const row = rawDb
      .prepare(
        'SELECT dismissed_by FROM job_change_hint_suppressions WHERE contact_id = ? AND sender_domain = ?'
      )
      .get('c-jane', 'newco.com') as { dismissed_by: string };
    expect(row.dismissed_by).toBe('user-1');
    expect(repo.isSuppressed('c-jane', 'newco.com')).toBe(true);
  });

  it('stores distinct pairs as distinct rows', () => {
    repo.addSuppression({ contact_id: 'c-jane', sender_domain: 'newco.com' });
    repo.addSuppression({ contact_id: 'c-jane', sender_domain: 'other.com' });
    repo.addSuppression({ contact_id: 'c-bob', sender_domain: 'newco.com' });
    expect(countRows(rawDb)).toBe(3);
  });
});
