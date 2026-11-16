// SPDX-License-Identifier: EUPL-1.2
/**
 * ensureVecEntitiesTable — decision table against a recording fake
 * connection. Real-SQLite behaviour (vec0 table, schema parity with the
 * migrations, repair on reopen) is covered in
 * tests/integration/vector/ensure-vec-entities-table.integration.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockLogger = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));

vi.mock('../../../../src/utils/logger', () => ({ logger: mockLogger }));

import type BetterSqlite3 from 'better-sqlite3';
import {
  ensureVecEntitiesTable,
  VEC_ENTITIES_DDL,
} from '../../../../src/main/db/helpers/vec-entities-table';

interface FakeDb {
  exec: ReturnType<typeof vi.fn>;
  prepare: ReturnType<typeof vi.fn>;
  all: ReturnType<typeof vi.fn>;
}

function fakeDb(existing_rows: Array<{ name: string }>): FakeDb {
  const all = vi.fn(() => existing_rows);
  return { exec: vi.fn(), prepare: vi.fn(() => ({ all })), all };
}

function asDb(db: FakeDb): BetterSqlite3.Database {
  return db as unknown as BetterSqlite3.Database;
}

describe('ensureVecEntitiesTable', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates the table with the shared DDL when it is missing', () => {
    const db = fakeDb([]);

    const result = ensureVecEntitiesTable(asDb(db), {
      vector_extension_loaded: true,
      writable: true,
    });

    expect(result).toBe('created');
    expect(db.all).toHaveBeenCalledWith('vec_entities');
    expect(db.exec).toHaveBeenCalledTimes(1);
    expect(db.exec).toHaveBeenCalledWith(VEC_ENTITIES_DDL);
    expect(VEC_ENTITIES_DDL).toContain(
      'USING vec0(entity_id TEXT PRIMARY KEY, embedding FLOAT[384], is_current INTEGER)'
    );
    expect(mockLogger.info).toHaveBeenCalledTimes(1);
    expect(mockLogger.warn).not.toHaveBeenCalled();
  });

  it('runs no DDL when the table already exists', () => {
    const db = fakeDb([{ name: 'vec_entities' }]);

    const result = ensureVecEntitiesTable(asDb(db), {
      vector_extension_loaded: true,
      writable: true,
    });

    expect(result).toBe('present');
    expect(db.exec).not.toHaveBeenCalled();
    expect(mockLogger.info).not.toHaveBeenCalled();
    expect(mockLogger.warn).not.toHaveBeenCalled();
  });

  it('logs one warning and touches nothing when the extension is not loaded', () => {
    const db = fakeDb([]);

    const result = ensureVecEntitiesTable(asDb(db), {
      vector_extension_loaded: false,
      writable: true,
    });

    expect(result).toBe('skipped_no_extension');
    expect(db.prepare).not.toHaveBeenCalled();
    expect(db.exec).not.toHaveBeenCalled();
    expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    expect(mockLogger.warn.mock.calls[0][0]).toContain('sqlite-vec not loaded');
  });

  it('is silent and touches nothing on a read-only connection', () => {
    const db = fakeDb([]);

    const result = ensureVecEntitiesTable(asDb(db), {
      vector_extension_loaded: true,
      writable: false,
    });

    expect(result).toBe('skipped_read_only');
    expect(db.prepare).not.toHaveBeenCalled();
    expect(db.exec).not.toHaveBeenCalled();
    expect(mockLogger.warn).not.toHaveBeenCalled();
    expect(mockLogger.info).not.toHaveBeenCalled();
  });

  it('returns failed and logs instead of throwing when the DDL fails', () => {
    const db = fakeDb([]);
    db.exec.mockImplementation(() => {
      throw new Error('no such module: vec0');
    });

    const result = ensureVecEntitiesTable(asDb(db), {
      vector_extension_loaded: true,
      writable: true,
    });

    expect(result).toBe('failed');
    expect(mockLogger.warn).toHaveBeenCalledWith(
      'Failed to ensure vec_entities — vector search unavailable',
      { error: 'no such module: vec0' }
    );
  });

  it('stringifies a non-Error throw', () => {
    const db = fakeDb([]);
    db.prepare.mockImplementation(() => {
      throw 'disk I/O error';
    });

    const result = ensureVecEntitiesTable(asDb(db), {
      vector_extension_loaded: true,
      writable: true,
    });

    expect(result).toBe('failed');
    expect(mockLogger.warn).toHaveBeenCalledWith(
      'Failed to ensure vec_entities — vector search unavailable',
      { error: 'disk I/O error' }
    );
  });
});
