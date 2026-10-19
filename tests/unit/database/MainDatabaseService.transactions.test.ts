// SPDX-License-Identifier: EUPL-1.2
/**
 * Transaction depth bookkeeping against a real SQLite connection.
 *
 * A COMMIT can fail and leave the transaction open (a deferred foreign key
 * is the portable way to provoke it). The depth counter must still report
 * the open transaction so the caller's rollback() undoes it; otherwise the
 * rollback throws "No active transaction", masks the real error, and every
 * later BEGIN IMMEDIATE fails on the wedged connection.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');

vi.mock('../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../../src/electron/appSetup', () => ({
  paths: { dbPath: '/mock/data/database.db' },
}));

vi.mock(
  '../../../src/services/database/security/DatabaseEncryptionService',
  () => ({
    DatabaseEncryptionService: { isEncryptionEnabled: () => false },
  })
);

import Database from 'better-sqlite3';
import { MainDatabaseService } from '../../../src/main/db/MainDatabaseService';

const FK_ERROR = /FOREIGN KEY constraint failed/;

function connect(): { svc: MainDatabaseService; raw: Database.Database } {
  const raw = new Database(':memory:');
  raw.pragma('foreign_keys = ON');
  raw.exec(`
    CREATE TABLE parent (id INTEGER PRIMARY KEY);
    CREATE TABLE child (
      id INTEGER PRIMARY KEY,
      parent_id INTEGER REFERENCES parent(id) DEFERRABLE INITIALLY DEFERRED
    );
    CREATE TABLE note (body TEXT);
  `);
  const svc = new MainDatabaseService('/tmp/pf-tx-test.db');
  (svc as unknown as { _db: Database.Database })._db = raw;
  return { svc, raw };
}

function noteCount(raw: Database.Database): number {
  return (raw.prepare('SELECT COUNT(*) AS n FROM note').get() as { n: number })
    .n;
}

describe('MainDatabaseService transactions', () => {
  let svc: MainDatabaseService;
  let raw: Database.Database;

  beforeEach(() => {
    ({ svc, raw } = connect());
  });

  afterEach(() => {
    raw.close();
  });

  it('keeps the transaction rollback-able when COMMIT fails', () => {
    svc.beginTransaction();
    raw.prepare('INSERT INTO note (body) VALUES (?)').run('doomed');
    raw.prepare('INSERT INTO child (parent_id) VALUES (?)').run(42);

    expect(() => svc.commit()).toThrow(FK_ERROR);
    expect(raw.inTransaction).toBe(true);

    expect(() => svc.rollback()).not.toThrow();
    expect(raw.inTransaction).toBe(false);
    expect(noteCount(raw)).toBe(0);
  });

  it('withTransaction rethrows the COMMIT error and leaves the connection usable', () => {
    expect(() =>
      svc.withTransaction(() => {
        raw.prepare('INSERT INTO note (body) VALUES (?)').run('doomed');
        raw.prepare('INSERT INTO child (parent_id) VALUES (?)').run(42);
      })
    ).toThrow(FK_ERROR);

    expect(raw.inTransaction).toBe(false);

    svc.withTransaction(() => {
      raw.prepare('INSERT INTO note (body) VALUES (?)').run('kept');
    });
    expect(noteCount(raw)).toBe(1);
  });

  it('resets without throwing when SQLite already ended the transaction', () => {
    svc.beginTransaction();
    svc.beginTransaction();
    raw.prepare('ROLLBACK').run();

    expect(() => svc.rollback()).not.toThrow();

    // Depth is back to zero: the next begin is a real BEGIN, not a SAVEPOINT.
    svc.beginTransaction();
    raw.prepare('INSERT INTO note (body) VALUES (?)').run('fresh');
    svc.commit();
    expect(raw.inTransaction).toBe(false);
    expect(noteCount(raw)).toBe(1);
  });

  it('rolls back a nested savepoint and commits the outer work', () => {
    svc.beginTransaction();
    raw.prepare('INSERT INTO note (body) VALUES (?)').run('outer');
    svc.beginTransaction();
    raw.prepare('INSERT INTO note (body) VALUES (?)').run('inner');
    svc.rollback();
    svc.commit();

    expect(raw.inTransaction).toBe(false);
    expect(
      raw.prepare('SELECT body FROM note').all() as Array<{ body: string }>
    ).toEqual([{ body: 'outer' }]);
  });

  it('releases a nested savepoint and commits both levels', () => {
    svc.beginTransaction();
    svc.beginTransaction();
    raw.prepare('INSERT INTO note (body) VALUES (?)').run('inner');
    svc.commit();
    expect(raw.inTransaction).toBe(true);
    svc.commit();

    expect(raw.inTransaction).toBe(false);
    expect(noteCount(raw)).toBe(1);
  });

  it('still refuses commit and rollback with no transaction open', () => {
    expect(() => svc.commit()).toThrow('No active transaction to commit');
    expect(() => svc.rollback()).toThrow('No active transaction to rollback');
  });
});
