// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.6 AC7 — `event_type` and `integration` must be in ALLOWED_JSON_PATHS
 * so ConsentService.getConsentHistory and AuditLogService.getAuditLog (plus
 * its pagination total) actually filter.
 *
 * Fixture includes wrong-integration and wrong-event-type distractors: without
 * the allowlist, all three assertions would pass against the full table.
 */
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityQueryBuilder } from '../../../src/services/kg/query/EntityQueryBuilder';
import { ConsentService } from '../../../src/services/kg/privacy/ConsentService';
import { AuditLogService } from '../../../src/services/kg/privacy/AuditLogService';

describe('Story 62.6 AC7 — AuditLog event_type/integration allowlist', () => {
  let realDb: Database.Database;
  let builder: EntityQueryBuilder;
  let entityService: {
    queryEntities: (
      filters: unknown,
      options?: unknown
    ) => ReturnType<EntityQueryBuilder['buildEntityQuery']>;
    countEntities: (
      filters: unknown
    ) => ReturnType<EntityQueryBuilder['countEntities']>;
    createEntity: () => Promise<{ success: false; error: string }>;
    updateEntity: () => Promise<{ success: false; error: string }>;
  };
  let consentService: ConsentService;
  let auditLogService: AuditLogService;

  const insertAudit = (
    id: string,
    properties: Record<string, unknown>
  ): void => {
    realDb
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at)
         VALUES (?, 'AuditLog', 'Audit', ?, 1, ?)`
      )
      .run(id, JSON.stringify(properties), properties.timestamp);
  };

  beforeEach(() => {
    realDb = new Database(':memory:');
    realDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties JSON,
        confidence REAL DEFAULT 1.0,
        source TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        deleted_at DATETIME,
        is_current INTEGER DEFAULT 1,
        created_by TEXT,
        updated_by TEXT
      )
    `);

    const db = { db: realDb, prepare: (sql: string) => realDb.prepare(sql) };
    builder = new EntityQueryBuilder(db as never);
    entityService = {
      queryEntities: (filters, options) =>
        builder.buildEntityQuery(filters as never, options as never),
      countEntities: (filters) => builder.countEntities(filters as never),
      createEntity: async () => ({ success: false, error: 'unused' }),
      updateEntity: async () => ({ success: false, error: 'unused' }),
    };

    // Distractors that an unfixed allowlist would wrongly include
    insertAudit('a-gmail-consent-1', {
      event_type: 'consent_change',
      integration: 'gmail',
      description: 'gmail grant',
      metadata_json: JSON.stringify({ action: 'grant', scopes: [] }),
      timestamp: '2026-09-01T10:00:00.000Z',
    });
    insertAudit('a-gmail-consent-2', {
      event_type: 'consent_change',
      integration: 'gmail',
      description: 'gmail revoke',
      metadata_json: JSON.stringify({ action: 'revoke', scopes: [] }),
      timestamp: '2026-09-01T11:00:00.000Z',
    });
    insertAudit('a-mac-consent', {
      event_type: 'consent_change',
      integration: 'mac_contacts',
      description: 'mac grant',
      metadata_json: JSON.stringify({ action: 'grant', scopes: [] }),
      timestamp: '2026-09-01T12:00:00.000Z',
    });
    insertAudit('a-gmail-import', {
      event_type: 'import',
      integration: 'gmail',
      description: 'gmail import',
      metadata_json: null,
      timestamp: '2026-09-01T13:00:00.000Z',
    });

    const dbAccess = {
      db: realDb,
      prepare: (sql: string) => realDb.prepare(sql),
      withTransaction: <T>(fn: () => T) => fn(),
    };

    auditLogService = new AuditLogService(
      dbAccess as never,
      entityService as never
    );
    consentService = new ConsentService(
      dbAccess as never,
      entityService as never,
      auditLogService
    );
  });

  afterEach(() => {
    realDb.close();
  });

  it('filters getConsentHistory, getAuditLog list, and getAuditLog total', async () => {
    const history = await consentService.getConsentHistory('gmail');
    expect(history.success).toBe(true);
    expect(history.data).toHaveLength(2);
    expect(history.data!.every((e) => e.integration_type === 'gmail')).toBe(
      true
    );
    expect(history.data!.map((e) => e.action).sort()).toEqual([
      'grant',
      'revoke',
    ]);

    const audit = await auditLogService.getAuditLog({
      event_type: 'consent_change',
      integration: 'gmail',
    });
    expect(audit.success).toBe(true);
    expect(audit.data!.entries).toHaveLength(2);
    expect(
      audit.data!.entries.every(
        (e) => e.event_type === 'consent_change' && e.integration === 'gmail'
      )
    ).toBe(true);
    // total must be the filtered count, not the whole table (4 rows)
    expect(audit.data!.total).toBe(2);
  });

  // DW-183 — corrupt rows in the real stored shape come back flagged, never
  // dropped and never reported as a `grant`.
  it('returns corrupt gmail consent_change rows as unreadable next to the valid ones', async () => {
    const corrupt: Array<[string, unknown]> = [
      ['a-gmail-null-metadata', null],
      ['a-gmail-not-json', '{not json'],
      [
        'a-gmail-unknown-action',
        JSON.stringify({ action: 'approve', scopes: [] }),
      ],
      ['a-gmail-bad-scopes', JSON.stringify({ action: 'revoke', scopes: [7] })],
    ];
    corrupt.forEach(([id, metadata_json], index) =>
      insertAudit(id, {
        event_type: 'consent_change',
        integration: 'gmail',
        description: 'corrupt gmail audit',
        metadata_json,
        timestamp: `2026-09-02T1${index}:00:00.000Z`,
      })
    );

    const history = await consentService.getConsentHistory('gmail');

    expect(history.success).toBe(true);
    expect(history.data).toHaveLength(2 + corrupt.length);
    const byId = new Map(history.data!.map((entry) => [entry.id, entry]));
    expect(byId.get('a-gmail-consent-1')).toStrictEqual({
      id: 'a-gmail-consent-1',
      integration_type: 'gmail',
      action: 'grant',
      scopes: [],
      timestamp: '2026-09-01T10:00:00.000Z',
    });
    expect(byId.get('a-gmail-consent-2')).toStrictEqual({
      id: 'a-gmail-consent-2',
      integration_type: 'gmail',
      action: 'revoke',
      scopes: [],
      timestamp: '2026-09-01T11:00:00.000Z',
    });
    corrupt.forEach(([id], index) =>
      expect(byId.get(id)).toStrictEqual({
        id,
        integration_type: 'gmail',
        action: null,
        scopes: [],
        timestamp: `2026-09-02T1${index}:00:00.000Z`,
        unreadable: true,
      })
    );
  });
});
