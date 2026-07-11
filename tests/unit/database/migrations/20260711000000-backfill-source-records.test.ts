/**
 * Migration Test: 20260711000000-backfill-source-records
 *
 * Story 52.7 (Phase A): verifies the one-time, reversible, idempotent
 * backfill of `contact_source_records` for contacts that predate the raw
 * source-record layer (Story 52.1). Covers the connector-inference ladder
 * (apple_sync_state -> properties.source/source column -> linkedin diff
 * observation -> 'unknown'), the observed_at fallback ladder, idempotency,
 * and down()'s scoped-to-backfill deletion.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { randomUUID } from 'node:crypto';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { up as upAppleSyncState } from '../../../../src/database/migrations/20251004120000-create-apple-sync-state-table';
import { up as upContactSourceRecords } from '../../../../src/database/migrations/20260707000000-add-contact-source-records';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260711000000-backfill-source-records';
import { KG_SCHEMA } from '../../../setup/testSchema';

type DatabaseInstance = BetterSqlite3.Database;

async function createTestDatabase(): Promise<DatabaseInstance> {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(KG_SCHEMA);
  await upAppleSyncState(db);
  await upContactSourceRecords(db);
  return db;
}

interface InsertContactOptions {
  id: string;
  name?: string;
  source?: string | null;
  properties?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
}

function insertContact(db: DatabaseInstance, opts: InsertContactOptions): void {
  const now = new Date().toISOString();
  db.prepare(
    `
    INSERT INTO entities (id, type, name, properties, source, is_current, created_at, updated_at)
    VALUES (?, 'Contact', ?, ?, ?, 1, ?, ?)
  `
  ).run(
    opts.id,
    opts.name ?? 'Test Contact',
    JSON.stringify(opts.properties ?? {}),
    opts.source ?? null,
    opts.createdAt ?? now,
    opts.updatedAt ?? now
  );
}

function insertAppleSyncState(
  db: DatabaseInstance,
  contactId: string,
  appleIdentifier: string,
  lastSynced: string
): void {
  db.prepare(
    `
    INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction)
    VALUES (?, ?, ?, ?, 'synced', 'bidirectional')
  `
  ).run(randomUUID(), contactId, appleIdentifier, lastSynced);
}

function insertLinkedInDiffObservation(
  db: DatabaseInstance,
  entityId: string,
  observedAt: string,
  observationType:
    | 'linkedin_diff_checked'
    | 'linkedin_diff_applied' = 'linkedin_diff_checked'
): void {
  db.prepare(
    `
    INSERT INTO observations (id, entity_id, observed_at, observer_type, observation_type, data)
    VALUES (?, ?, ?, 'system', ?, '{}')
  `
  ).run(randomUUID(), entityId, observedAt, observationType);
}

function getSourceRecord(
  db: DatabaseInstance,
  entityId: string
):
  | {
      connector: string;
      remote_id: string | null;
      observed_at: number;
      provenance: string;
    }
  | undefined {
  return db
    .prepare(
      `SELECT connector, remote_id, observed_at, provenance FROM contact_source_records WHERE entity_id = ?`
    )
    .get(entityId) as
    | {
        connector: string;
        remote_id: string | null;
        observed_at: number;
        provenance: string;
      }
    | undefined;
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Migration: 20260711000000-backfill-source-records', () => {
  describe('up() connector inference', () => {
    it('infers linkedin from properties.source, remote_id from linkedin_url', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, {
          id: 'c-linkedin',
          properties: {
            source: 'linkedin',
            linkedin_url: 'https://linkedin.com/in/jane',
          },
        });

        await up(db);

        const record = getSourceRecord(db, 'c-linkedin');
        expect(record?.connector).toBe('linkedin');
        expect(record?.remote_id).toBe('https://linkedin.com/in/jane');
      } finally {
        db.close();
      }
    });

    it('infers apple from apple_sync_state, remote_id from apple_identifier', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, { id: 'c-apple' });
        insertAppleSyncState(
          db,
          'c-apple',
          'apple-uuid-123',
          '2026-01-01 10:00:00'
        );

        await up(db);

        const record = getSourceRecord(db, 'c-apple');
        expect(record?.connector).toBe('apple');
        expect(record?.remote_id).toBe('apple-uuid-123');
      } finally {
        db.close();
      }
    });

    it('apple_sync_state takes priority over a conflicting properties.source', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, {
          id: 'c-apple-priority',
          properties: { source: 'gmail' },
        });
        insertAppleSyncState(
          db,
          'c-apple-priority',
          'apple-uuid-456',
          '2026-01-01 10:00:00'
        );

        await up(db);

        expect(getSourceRecord(db, 'c-apple-priority')?.connector).toBe(
          'apple'
        );
      } finally {
        db.close();
      }
    });

    it('falls back to the entities.source column when properties.source is absent', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, { id: 'c-column-source', source: 'gmail' });

        await up(db);

        expect(getSourceRecord(db, 'c-column-source')?.connector).toBe('gmail');
      } finally {
        db.close();
      }
    });

    it('infers linkedin from a linkedin_diff observation when no other signal exists', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, { id: 'c-diff-observed', source: 'csv' });
        insertLinkedInDiffObservation(
          db,
          'c-diff-observed',
          '2026-02-01 08:00:00'
        );

        await up(db);

        expect(getSourceRecord(db, 'c-diff-observed')?.connector).toBe(
          'linkedin'
        );
      } finally {
        db.close();
      }
    });

    it('falls back to unknown with remote_id = entity_id when no signal exists', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, { id: 'c-no-signal' });

        await up(db);

        const record = getSourceRecord(db, 'c-no-signal');
        expect(record?.connector).toBe('unknown');
        expect(record?.remote_id).toBe('c-no-signal');
      } finally {
        db.close();
      }
    });

    it('maps csv/import/api/sync sources to unknown, never guessing a real connector', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, { id: 'c-csv', source: 'csv' });
        insertContact(db, { id: 'c-import', source: 'import' });

        await up(db);

        expect(getSourceRecord(db, 'c-csv')?.connector).toBe('unknown');
        expect(getSourceRecord(db, 'c-import')?.connector).toBe('unknown');
      } finally {
        db.close();
      }
    });
  });

  describe('up() UNIQUE(connector, remote_id) collision (52.7 review)', () => {
    it('does not crash when two contacts share a linkedin_url — inserts one row via ON CONFLICT', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, {
          id: 'c-dup-1',
          properties: {
            source: 'linkedin',
            linkedin_url: 'https://linkedin.com/in/shared',
          },
        });
        insertContact(db, {
          id: 'c-dup-2',
          properties: {
            source: 'linkedin',
            linkedin_url: 'https://linkedin.com/in/shared',
          },
        });

        // Must not throw (previously the second row violated the UNIQUE
        // constraint and rolled back the whole migration).
        await expect(up(db)).resolves.not.toThrow();

        const rows = db
          .prepare(
            `SELECT entity_id FROM contact_source_records
             WHERE connector = 'linkedin' AND remote_id = 'https://linkedin.com/in/shared'`
          )
          .all() as { entity_id: string }[];
        expect(rows).toHaveLength(1);
      } finally {
        db.close();
      }
    });
  });

  describe('up() observed_at ladder', () => {
    it('prefers apple last_synced over entities.updated_at', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, {
          id: 'c-observed-apple',
          updatedAt: '2020-01-01T00:00:00.000Z',
        });
        insertAppleSyncState(
          db,
          'c-observed-apple',
          'apple-uuid-789',
          '2026-03-01 12:00:00'
        );

        await up(db);

        const record = getSourceRecord(db, 'c-observed-apple');
        const expectedMs = new Date('2026-03-01T12:00:00Z').getTime();
        expect(record?.observed_at).toBe(expectedMs);
      } finally {
        db.close();
      }
    });

    it('falls back to entities.updated_at when no apple/linkedin signal exists', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, {
          id: 'c-observed-updated',
          updatedAt: '2025-06-15T09:30:00.000Z',
        });

        await up(db);

        const record = getSourceRecord(db, 'c-observed-updated');
        expect(record?.observed_at).toBe(
          new Date('2025-06-15T09:30:00.000Z').getTime()
        );
      } finally {
        db.close();
      }
    });
  });

  describe('up() idempotency', () => {
    it('running up() twice produces exactly one row per contact', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, { id: 'c-idem-1', source: 'manual' });
        insertContact(db, { id: 'c-idem-2', source: 'gmail' });

        await up(db);
        await up(db);

        const rows = db
          .prepare(
            'SELECT entity_id FROM contact_source_records WHERE entity_id IN (?, ?)'
          )
          .all('c-idem-1', 'c-idem-2');
        expect(rows).toHaveLength(2);
      } finally {
        db.close();
      }
    });

    it('does not touch a contact that already has a source record', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, { id: 'c-pre-existing', source: 'manual' });
        const preExistingId = randomUUID();
        db.prepare(
          `
          INSERT INTO contact_source_records
            (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
          VALUES (?, ?, 'linkedin', 'remote-existing', '{}', '{}', 1, 1, 1)
        `
        ).run(preExistingId, 'c-pre-existing');

        await up(db);

        const rows = db
          .prepare(
            'SELECT id, connector FROM contact_source_records WHERE entity_id = ?'
          )
          .all('c-pre-existing') as { id: string; connector: string }[];
        expect(rows).toHaveLength(1);
        expect(rows[0].id).toBe(preExistingId);
        expect(rows[0].connector).toBe('linkedin');
      } finally {
        db.close();
      }
    });
  });

  describe('down()', () => {
    it('deletes only rows tagged provenance.method = backfill', async () => {
      const db = await createTestDatabase();
      try {
        insertContact(db, { id: 'c-down-backfilled' });
        insertContact(db, { id: 'c-down-live' });

        await up(db);

        // Seed a live (non-backfill) source record for a different contact.
        db.prepare(
          `
          INSERT INTO contact_source_records
            (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
          VALUES (?, ?, 'linkedin', 'remote-live', '{}', ?, 1, 1, 1)
        `
        ).run(
          randomUUID(),
          'c-down-live',
          JSON.stringify({ method: 'create' })
        );

        await down(db);

        expect(getSourceRecord(db, 'c-down-backfilled')).toBeUndefined();
        expect(getSourceRecord(db, 'c-down-live')).toBeDefined();
      } finally {
        db.close();
      }
    });

    it('is a no-op when contact_source_records has no backfilled rows', async () => {
      const db = await createTestDatabase();
      try {
        await expect(down(db)).resolves.not.toThrow();
      } finally {
        db.close();
      }
    });
  });
});
