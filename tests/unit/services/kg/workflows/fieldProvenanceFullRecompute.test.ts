// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-363 — a writer that recomputes an entity's whole provenance set
 * replaces it, so a row written while a since-tombstoned record won a field
 * does not keep naming that source.
 *
 * Real SQLite, real repositories (`ContactSourceRecordRepository`,
 * `FieldPinRepository`, `FieldProvenanceRepository`) and the real
 * `SurvivorshipService`, through the two survivorship writers:
 * - the manual-edit tap (`writeManualEditSourceRecord`);
 * - the merge writer (`writeProvenanceFromMerge`, survivorship path).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import Database from 'better-sqlite3';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import { ContactSourceRecordRepository } from '../../../../../src/repositories/ContactSourceRecordRepository';
import { FieldPinRepository } from '../../../../../src/repositories/FieldPinRepository';
import { FieldProvenanceRepository } from '../../../../../src/repositories/FieldProvenanceRepository';
import { SurvivorshipService } from '../../../../../src/services/kg/workflows/survivorship/SurvivorshipService';
import { writeManualEditSourceRecord } from '../../../../../src/services/kg/workflows/contactWorkflow/manualEditSourceRecordTap';
import { writeProvenanceFromMerge } from '../../../../../src/services/kg/workflows/merge/mergeProvenanceHelpers';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';

const SCHEMA = `
  CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL);
  CREATE TABLE contact_source_records (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    connector TEXT NOT NULL,
    source TEXT NOT NULL,
    remote_id TEXT,
    payload TEXT NOT NULL,
    provenance TEXT NOT NULL,
    observed_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
    UNIQUE (source, remote_id)
  );
  CREATE TABLE contact_field_pins (
    entity_id TEXT NOT NULL,
    field TEXT NOT NULL,
    value TEXT,
    pinned_at INTEGER NOT NULL,
    PRIMARY KEY (entity_id, field)
  );
  CREATE TABLE entity_field_provenance (
    entity_id TEXT NOT NULL,
    field TEXT NOT NULL,
    source TEXT NOT NULL,
    confidence REAL NOT NULL,
    set_at INTEGER NOT NULL,
    PRIMARY KEY (entity_id, field)
  );
`;

function access(raw: Database.Database): IDatabaseAccess {
  return {
    db: raw,
    prepare: (sql: string) => raw.prepare(sql),
    withTransaction: <T>(cb: () => T): T => raw.transaction(cb)(),
    exec: (sql: string) => raw.exec(sql),
  } as unknown as IDatabaseAccess;
}

describe('provenance is replaced on a full recompute (DW-363)', () => {
  let raw: Database.Database;
  let db: IDatabaseAccess;
  let sourceRecords: ContactSourceRecordRepository;
  let provenance: FieldProvenanceRepository;

  beforeEach(() => {
    raw = new Database(':memory:');
    raw.exec(SCHEMA);
    raw
      .prepare(`INSERT INTO entities (id, type) VALUES ('c1', 'Contact')`)
      .run();
    db = access(raw);
    sourceRecords = new ContactSourceRecordRepository(db);
    provenance = new FieldProvenanceRepository(db);
  });

  afterEach(() => {
    raw.close();
  });

  function insertAppleRecord(payload: Record<string, unknown>): void {
    raw
      .prepare(
        `INSERT INTO contact_source_records
           (id, entity_id, connector, source, remote_id, payload, provenance,
            observed_at, created_at, updated_at)
         VALUES ('sr-apple', 'c1', 'apple', 'apple', 'apple-1', ?, '{"source":"apple"}', 2000, 2000, 2000)`
      )
      .run(JSON.stringify(payload));
  }

  function tombstoneAppleRecord(): void {
    raw
      .prepare(
        `UPDATE contact_source_records
            SET provenance = '{"source":"apple","deleted":true}'
          WHERE id = 'sr-apple'`
      )
      .run();
  }

  const sources = () =>
    Object.fromEntries(
      provenance.getByEntity('c1').map((row) => [row.field, row.source])
    );

  function manualEdit(patch: Record<string, unknown>): void {
    writeManualEditSourceRecord(
      {
        contactSourceRecordRepository: sourceRecords,
        fieldProvenanceRepository: provenance,
        fieldPinRepository: new FieldPinRepository(db),
        survivorshipService: new SurvivorshipService(),
      },
      'c1',
      patch,
      'test'
    );
  }

  it('manual-edit tap: after the winning apple record is tombstoned, no row names it', () => {
    insertAppleRecord({ first_name: 'Ada', title: 'Analyst' });
    manualEdit({ first_name: 'Ada' });
    expect(sources().title).toBe('apple_contacts');

    tombstoneAppleRecord();
    manualEdit({ last_name: 'Lovelace' });

    // `title` is covered by no live record any more: its row is gone.
    expect(sources()).toEqual({ first_name: 'manual', last_name: 'manual' });
    expect(Object.values(sources())).not.toContain('apple_contacts');
  });

  it('merge writer (survivorship path): a stale row naming the tombstoned source is dropped', () => {
    insertAppleRecord({ title: 'Analyst' });
    tombstoneAppleRecord();
    raw
      .prepare(
        `INSERT INTO contact_source_records
           (id, entity_id, connector, source, remote_id, payload, provenance,
            observed_at, created_at, updated_at)
         VALUES ('sr-manual', 'c1', 'manual', 'manual', 'c1', '{"first_name":"Ada"}', '{"source":"manual"}', 3000, 3000, 3000)`
      )
      .run();
    // Written while the apple record still won `title`.
    provenance.upsertBatch('c1', [
      { field: 'title', source: 'apple_contacts', confidence: 1, set_at: 2000 },
    ]);

    writeProvenanceFromMerge(
      provenance,
      'c1',
      [
        {
          id: 'c1',
          type: 'Contact',
          properties: {},
          source: 'manual',
        } as Entity,
      ],
      { db, existingProperties: { first_name: 'Ada' } }
    );

    expect(sources()).toEqual({ first_name: 'manual' });
  });

  it('manual-edit tap with nothing to weigh leaves the existing set alone', () => {
    provenance.upsertBatch('c1', [
      { field: 'title', source: 'apple_contacts', confidence: 1, set_at: 2000 },
    ]);

    // The source-record write lands but reads back no live record, and there
    // are no pins: survivorship would answer "no provenance", which is not a
    // recompute and must not wipe the set.
    writeManualEditSourceRecord(
      {
        contactSourceRecordRepository: {
          getByConnectorRemoteId: () => undefined,
          upsert: () => {},
          getLiveByEntity: () => [],
        },
        fieldPinRepository: new FieldPinRepository(db),
        fieldProvenanceRepository: provenance,
        survivorshipService: new SurvivorshipService(),
      },
      'c1',
      { first_name: 'Ada' },
      'test'
    );

    expect(sources()).toEqual({ title: 'apple_contacts' });
  });
});
