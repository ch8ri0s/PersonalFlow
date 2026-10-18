// SPDX-License-Identifier: EUPL-1.2
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { EntityQueryBuilder } from '../../../../src/services/kg/query/EntityQueryBuilder';
import { ConsentService } from '../../../../src/services/kg/privacy/ConsentService';
import {
  EXTENSION_CAPTURE_CONSENT_TYPE,
  getExtensionCaptureConsent,
} from '../../../../src/plugins/linkedin/extensionCaptureConsent';
import { getDmaConsent } from '../../../../src/plugins/linkedin/dma/dmaConsent';

/**
 * Story 62.1 / AC1 — `Consent` is two stores wearing one entity type:
 * `ConsentService` keys on `integration_type`, five other production paths key
 * on `consent_type`. Neither key (nor `granted`) was in ALLOWED_JSON_PATHS, so
 * every Consent lookup silently read across ALL Consent rows of ALL purposes.
 *
 * The load-bearing regression here: `getExtensionCaptureConsent` returns a
 * hardcoded `granted: true` for whatever row it finds, and it is the sole
 * authorisation for the LinkedIn extension's local HTTP capture routes. With
 * the filter dropped, a grandfathered `mac_contacts` Consent entity (which
 * Story 62.1's backfill mints) would open remote-write capture for a user who
 * never granted it.
 *
 * These tests run against REAL SQLite through the real EntityQueryBuilder —
 * a hand-rolled fake store cannot reproduce the defect, because the defect
 * lives in the allowlist, not in the callers.
 */
describe('EntityQueryBuilder — JSON property filters', () => {
  let realDb: Database.Database;
  let builder: EntityQueryBuilder;
  let entityService: any;

  const insertConsent = (
    id: string,
    properties: Record<string, unknown>,
    createdAt: string
  ): void => {
    realDb
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at)
         VALUES (?, 'Consent', 'Unknown Entity', ?, 1, ?)`
      )
      .run(id, JSON.stringify(properties), createdAt);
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
    builder = new EntityQueryBuilder(db as any);
    entityService = {
      queryEntities: (filters: any, options?: any) =>
        builder.buildEntityQuery(filters, options),
    };
  });

  afterEach(() => {
    realDb.close();
  });

  it('getExtensionCaptureConsent returns null when the only Consent row is a grandfathered mac_contacts record', async () => {
    insertConsent(
      'grandfathered-mac',
      {
        integration_type: 'mac_contacts',
        granted: true,
        source: 'grandfathered',
        scopes: ['read_contacts'],
        granted_at: '2026-08-17T00:00:00.000Z',
      },
      '2026-08-17T00:00:00.000Z'
    );

    await expect(getExtensionCaptureConsent(entityService)).resolves.toBeNull();
  });

  it('getExtensionCaptureConsent still finds a genuine linkedin_extension_capture grant', async () => {
    insertConsent(
      'grandfathered-mac',
      { integration_type: 'mac_contacts', granted: true },
      '2026-08-17T00:00:00.000Z'
    );
    insertConsent(
      'real-capture-grant',
      {
        consent_type: EXTENSION_CAPTURE_CONSENT_TYPE,
        granted: true,
        granted_at: '2026-08-16T00:00:00.000Z',
        granted_scopes: ['profile_name'],
      },
      '2026-08-16T00:00:00.000Z'
    );

    const snapshot = await getExtensionCaptureConsent(entityService);
    expect(snapshot).not.toBeNull();
    expect(snapshot?.granted).toBe(true);
    expect(snapshot?.granted_scopes).toEqual(['profile_name']);
  });

  it('getExtensionCaptureConsent ignores a revoked capture consent (granted: false)', async () => {
    insertConsent(
      'revoked-capture',
      {
        consent_type: EXTENSION_CAPTURE_CONSENT_TYPE,
        granted: false,
        revoked_at: '2026-08-16T00:00:00.000Z',
      },
      '2026-08-16T00:00:00.000Z'
    );

    await expect(getExtensionCaptureConsent(entityService)).resolves.toBeNull();
  });

  // Task 1.5 — the same fail-open reached `getDmaConsent` and
  // `OpikService.hasExistingConsent`; both filter on `consent_type`, so the
  // allowlist fix closes them too. Pinned here so a future allowlist edit
  // cannot silently reopen them.
  it('getDmaConsent returns null when the only Consent row is a grandfathered mac_contacts record', async () => {
    insertConsent(
      'grandfathered-mac',
      {
        integration_type: 'mac_contacts',
        granted: true,
        source: 'grandfathered',
      },
      '2026-08-17T00:00:00.000Z'
    );

    await expect(getDmaConsent(entityService)).resolves.toBeNull();
  });

  it("ConsentService.getConsent('gmail') returns the Gmail record when a mac_contacts record is newer", async () => {
    insertConsent(
      'gmail-consent',
      {
        integration_type: 'gmail',
        granted: true,
        scopes: ['read_emails'],
        granted_at: '2026-08-10T00:00:00.000Z',
        revoked_at: null,
      },
      '2026-08-10T00:00:00.000Z'
    );
    insertConsent(
      'mac-consent',
      {
        integration_type: 'mac_contacts',
        granted: false,
        scopes: [],
        granted_at: null,
        revoked_at: '2026-08-17T00:00:00.000Z',
      },
      '2026-08-17T00:00:00.000Z'
    );

    const consentService = new ConsentService(
      { isConnected: () => true } as any,
      entityService
    );

    const result = await consentService.getConsent('gmail');
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      integration_type: 'gmail',
      granted: true,
      scopes: ['read_emails'],
    });
  });

  it.each([
    {
      predicate: 'equality',
      validProperties: { email: 'good@example.test' },
      filterProperties: { email: 'good@example.test' },
    },
    {
      predicate: 'LIKE',
      validProperties: { email: 'good@example.test' },
      filterProperties: { email: '%@example.test' },
    },
    {
      predicate: 'NULL',
      validProperties: { first_name: 'No email' },
      filterProperties: { email: null },
    },
  ])(
    'skips malformed Contact rows for the $predicate predicate',
    async ({ validProperties, filterProperties }) => {
      const insert = realDb.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES (?, 'Contact', ?, ?, 1)`
      );
      insert.run('corrupt-contact', 'Corrupt Contact', 'not json {');
      insert.run(
        'valid-contact',
        'Valid Contact',
        JSON.stringify(validProperties)
      );

      const result = await builder.buildEntityQuery({
        type: 'Contact',
        properties: filterProperties,
      });

      expect(result.success).toBe(true);
      expect(result.data?.entities.map(({ id }) => id)).toEqual([
        'valid-contact',
      ]);
      expect(result.data?.total).toBe(1);
    }
  );
});
