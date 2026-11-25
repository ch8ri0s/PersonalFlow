/**
 * Blocking Keys Index Usage Integration Test (Story 52.3 Phase B, AC1/NFR-AR5)
 *
 * Applies migration 20260709000000-add-contact-blocking-keys on an
 * in-memory database, then proves via EXPLAIN QUERY PLAN that each per-key
 * candidate-generation SELECT (the building block of
 * `BlockingKeyRepository.getCandidates`) hits its `idx_cbk_*` index rather
 * than falling back to a full-table scan.
 *
 * DW-340: the child table `contact_blocking_key_values` (migration
 * 20261125120000-add-contact-blocking-key-values) adds one branch per
 * email/phone value; each must hit `idx_cbkv_kind_value`, and the ranked
 * GROUP BY wrapper the repository builds must not scan either table.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import {
  QueryPlanAssertions,
  createQueryPlanAssertions,
} from '../../helpers/queryPlanAssertions';
import { up } from '../../../src/database/migrations/20260709000000-add-contact-blocking-keys';
import { up as upKeyValues } from '../../../src/database/migrations/20261125120000-add-contact-blocking-key-values';
import { BlockingKeyRepository } from '../../../src/repositories/BlockingKeyRepository';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

describe('Blocking Keys Index Usage (AC1/NFR-AR5)', () => {
  let db: Database.Database;
  let queryPlan: QueryPlanAssertions;

  beforeAll(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Minimal `entities` table so the FK in the migration resolves.
    db.exec(`
      CREATE TABLE IF NOT EXISTS entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL
      );
    `);

    await up(db);
    upKeyValues(db);

    queryPlan = createQueryPlanAssertions(db);

    // Seed a handful of rows so the planner has something to reason about.
    const now = Date.now();
    const rows: Array<[string, string, string, string, string, string]> = [
      [
        uuidv4(),
        'jane@example.com',
        '+41791234567',
        'JN',
        'acme',
        'linkedin.com/in/jane',
      ],
      [
        uuidv4(),
        'john@example.com',
        '+41791234568',
        'JN',
        'acme',
        'linkedin.com/in/john',
      ],
      [
        uuidv4(),
        'other@example.com',
        '+41791234569',
        'OTR',
        'other-co',
        'linkedin.com/in/other',
      ],
    ];
    for (const [id, email, phone, nameDm, company, linkedin] of rows) {
      db.prepare(`INSERT INTO entities (id, type) VALUES (?, 'Contact')`).run(
        id
      );
      db.prepare(
        `INSERT INTO contact_blocking_keys
           (entity_id, email_norm, phone_e164, name_dm, company_domain, linkedin_url_norm, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, email, phone, nameDm, company, linkedin, now);
      db.prepare(
        `INSERT INTO contact_blocking_key_values (entity_id, kind, value)
         VALUES (?, 'email', ?), (?, 'phone', ?)`
      ).run(id, email, id, phone);
    }
  });

  afterAll(() => {
    db.close();
  });

  const perKeyColumns: Array<{ column: string; index: string; value: string }> =
    [
      {
        column: 'email_norm',
        index: 'idx_cbk_email_norm',
        value: 'jane@example.com',
      },
      {
        column: 'phone_e164',
        index: 'idx_cbk_phone_e164',
        value: '+41791234567',
      },
      { column: 'name_dm', index: 'idx_cbk_name_dm', value: 'JN' },
      {
        column: 'company_domain',
        index: 'idx_cbk_company_domain',
        value: 'acme',
      },
      {
        column: 'linkedin_url_norm',
        index: 'idx_cbk_linkedin_url_norm',
        value: 'linkedin.com/in/jane',
      },
    ];

  it.each(perKeyColumns)(
    'per-key candidate SELECT on $column uses $index, not a table scan',
    ({ column, index, value }) => {
      const sql = `SELECT entity_id FROM contact_blocking_keys WHERE ${column} = ? AND entity_id != ?`;
      const result = queryPlan.analyzeIndexUsage(sql, [value, 'self-id']);

      expect(result.usesIndex).toBe(true);
      expect(result.isTableScan).toBe(false);
      expect(
        result.detail.some((d) => d.includes(`USING INDEX ${index}`))
      ).toBe(true);
      expect(
        result.detail.some(
          (d) => d.includes('SCAN') && !d.includes('USING INDEX')
        )
      ).toBe(false);
    }
  );

  it.each([
    { kind: 'email', value: 'jane@example.com' },
    { kind: 'phone', value: '+41791234567' },
  ])(
    'the child-table $kind branch uses idx_cbkv_kind_value',
    ({ kind, value }) => {
      const sql = `SELECT entity_id, 0 AS strength FROM contact_blocking_key_values WHERE kind = '${kind}' AND value = ? AND entity_id != ?`;
      const result = queryPlan.analyzeIndexUsage(sql, [value, 'self-id']);

      expect(result.isTableScan).toBe(false);
      expect(result.detail.some((d) => d.includes('idx_cbkv_kind_value'))).toBe(
        true
      );
    }
  );

  it('the actual getCandidates query (ranked, one branch per email/phone value) stays index-backed', () => {
    const repo = new BlockingKeyRepository({
      prepare: (sql: string) => db.prepare(sql),
    } as unknown as IDatabaseAccess);
    const query = repo.buildCandidateQuery('self-id', {
      emailNorm: 'jane@example.com',
      phoneE164: '+41791234567',
      nameDm: 'JN',
      companyDomain: 'acme',
      linkedinUrlNorm: 'linkedin.com/in/jane',
      emailNorms: ['jane@example.com', 'jane@work.example.com'],
      phoneE164s: ['+41791234567', '+41790000000'],
    });
    expect(query).not.toBeNull();
    // 5 parent columns + 2 email + 2 phone child values, no OR anywhere.
    expect(query!.sql.match(/SELECT entity_id, /g)).toHaveLength(9);
    expect(query!.sql).not.toMatch(/\bOR\b/);

    const result = queryPlan.analyzeIndexUsage(query!.sql, query!.params);

    expect(result.usesIndex).toBe(true);
    // The GROUP BY wrapper scans its own (subquery), never a base table.
    const baseTableScans = result.detail.filter((d) =>
      /SCAN contact_blocking_key(s|_values)\b/.test(d)
    );
    expect(baseTableScans.filter((d) => !d.includes('USING'))).toEqual([]);
    expect(
      result.detail.filter((d) => d.includes('idx_cbkv_kind_value')).length
    ).toBe(4);
  });
});
