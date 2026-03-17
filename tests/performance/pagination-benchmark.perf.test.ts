// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import Database from 'better-sqlite3';
import path from 'path';
import os from 'os';
import fs from 'fs';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

const CONTACT_COUNT = 10_000;
const COMPANY_COUNT = 2_000;
const PAGE_SIZE = 20;
const MAX_QUERY_MS = 100;

let db: Database.Database;
let dbPath: string;

function seedDatabase(database: Database.Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties TEXT DEFAULT '{}',
      is_current INTEGER DEFAULT 1,
      confidence REAL DEFAULT 1.0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      valid_from TEXT DEFAULT (datetime('now')),
      valid_to TEXT
    );
  `);

  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_type_current_created
      ON entities(type, is_current, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_entities_created_desc_current
      ON entities(created_at DESC, is_current);
  `);

  const insertStmt = database.prepare(
    'INSERT INTO entities (id, type, name, properties, is_current, created_at) VALUES (?, ?, ?, ?, 1, ?)'
  );

  const insertMany = database.transaction(() => {
    for (let i = 0; i < COMPANY_COUNT; i++) {
      const id = `company-${String(i).padStart(5, '0')}`;
      const name = `Company ${i}`;
      const props = JSON.stringify({
        domain: `company${i}.com`,
        industry: 'Tech',
      });
      const createdAt = new Date(2025, 0, 1, 0, 0, i).toISOString();
      insertStmt.run(id, 'company', name, props, createdAt);
    }

    for (let i = 0; i < CONTACT_COUNT; i++) {
      const id = `contact-${String(i).padStart(6, '0')}`;
      const firstName = `First${i}`;
      const lastName = `Last${i}`;
      const name = `${firstName} ${lastName}`;
      const companyIdx = i % COMPANY_COUNT;
      const props = JSON.stringify({
        first_name: firstName,
        last_name: lastName,
        email: `user${i}@company${companyIdx}.com`,
        company_id: `company-${String(companyIdx).padStart(5, '0')}`,
      });
      const createdAt = new Date(2025, 0, 1, 0, 0, i).toISOString();
      insertStmt.run(id, 'contact', name, props, createdAt);
    }
  });

  insertMany();
}

function measureQuery(fn: () => any): { result: any; durationMs: number } {
  const start = performance.now();
  const result = fn();
  const durationMs = performance.now() - start;
  return { result, durationMs };
}

describe('pagination performance benchmarks', () => {
  beforeAll(() => {
    dbPath = path.join(os.tmpdir(), `pagination-bench-${Date.now()}.db`);
    db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('synchronous = NORMAL');
    seedDatabase(db);
  });

  afterAll(() => {
    db.close();
    try {
      fs.unlinkSync(dbPath);
    } catch {
      /* ignore */
    }
  });

  it(`should seed ${CONTACT_COUNT} contacts and ${COMPANY_COUNT} companies`, () => {
    const count = db.prepare('SELECT COUNT(*) as c FROM entities').get() as any;
    expect(count.c).toBe(CONTACT_COUNT + COMPANY_COUNT);
  });

  it('should paginate contacts at offset 0 within budget', () => {
    const { result, durationMs } = measureQuery(() =>
      db
        .prepare(
          `SELECT * FROM entities WHERE type = 'contact' AND is_current = 1
         ORDER BY created_at DESC LIMIT ? OFFSET ?`
        )
        .all(PAGE_SIZE, 0)
    );
    expect(result).toHaveLength(PAGE_SIZE);
    expect(durationMs).toBeLessThan(MAX_QUERY_MS);
  });

  it('should paginate contacts at offset 5000 (mid-range) within budget', () => {
    const { result, durationMs } = measureQuery(() =>
      db
        .prepare(
          `SELECT * FROM entities WHERE type = 'contact' AND is_current = 1
         ORDER BY created_at DESC LIMIT ? OFFSET ?`
        )
        .all(PAGE_SIZE, 5000)
    );
    expect(result).toHaveLength(PAGE_SIZE);
    expect(durationMs).toBeLessThan(MAX_QUERY_MS);
  });

  it('should paginate contacts at offset 9980 (last page) within budget', () => {
    const { result, durationMs } = measureQuery(() =>
      db
        .prepare(
          `SELECT * FROM entities WHERE type = 'contact' AND is_current = 1
         ORDER BY created_at DESC LIMIT ? OFFSET ?`
        )
        .all(PAGE_SIZE, 9980)
    );
    expect(result).toHaveLength(PAGE_SIZE);
    expect(durationMs).toBeLessThan(MAX_QUERY_MS);
  });

  it('should COUNT contacts within budget', () => {
    const { result, durationMs } = measureQuery(() =>
      db
        .prepare(
          `SELECT COUNT(*) as total FROM entities WHERE type = 'contact' AND is_current = 1`
        )
        .get()
    );
    expect((result as any).total).toBe(CONTACT_COUNT);
    expect(durationMs).toBeLessThan(MAX_QUERY_MS);
  });

  it('should COUNT with company filter within budget', () => {
    const { durationMs } = measureQuery(() =>
      db
        .prepare(
          `SELECT COUNT(*) as total FROM entities
         WHERE type = 'contact' AND is_current = 1
         AND json_extract(properties, '$.company_id') = ?`
        )
        .get('company-00001')
    );
    expect(durationMs).toBeLessThan(MAX_QUERY_MS);
  });

  it('should sort by name ASC within budget', () => {
    const { result, durationMs } = measureQuery(() =>
      db
        .prepare(
          `SELECT * FROM entities WHERE type = 'contact' AND is_current = 1
         ORDER BY name ASC LIMIT ? OFFSET ?`
        )
        .all(PAGE_SIZE, 0)
    );
    expect(result).toHaveLength(PAGE_SIZE);
    expect(durationMs).toBeLessThan(MAX_QUERY_MS);
  });

  it('should paginate companies at offset 0 within budget', () => {
    const { result, durationMs } = measureQuery(() =>
      db
        .prepare(
          `SELECT * FROM entities WHERE type = 'company' AND is_current = 1
         ORDER BY created_at DESC LIMIT ? OFFSET ?`
        )
        .all(PAGE_SIZE, 0)
    );
    expect(result).toHaveLength(PAGE_SIZE);
    expect(durationMs).toBeLessThan(MAX_QUERY_MS);
  });

  it('should handle 10 rapid sequential queries without error', () => {
    const durations: number[] = [];
    for (let i = 0; i < 10; i++) {
      const { durationMs } = measureQuery(() =>
        db
          .prepare(
            `SELECT * FROM entities WHERE type = 'contact' AND is_current = 1
           ORDER BY created_at DESC LIMIT ? OFFSET ?`
          )
          .all(PAGE_SIZE, i * PAGE_SIZE)
      );
      durations.push(durationMs);
    }
    const maxDuration = Math.max(...durations);
    const totalDuration = durations.reduce((a, b) => a + b, 0);
    expect(maxDuration).toBeLessThan(MAX_QUERY_MS);
    expect(totalDuration).toBeLessThan(1000);
  });
});
