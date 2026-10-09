// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.2, Task 7.3 -- ConflictResolutionService: per-field choices route
 * to the correct raw source record, provenance observations are written,
 * the sync_status base snapshot advances, a second apply is a no-op (AC7),
 * no losing value is discarded (AC7), and the clock is frozen (AC8).
 *
 * Also covers the review-pass patches: an empty/all-invalid resolution is
 * rejected (finding #1), a field absent from its chosen side is skipped
 * rather than faked into provenance (finding #2), the whole write sequence
 * is transactional (finding #3), an unmapped sync source fails loudly
 * instead of silently colliding on 'unknown' (finding #4), and a conflict
 * whose `ident` has no entities row is rejected with a typed error before
 * any write is attempted (finding #5).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import {
  ConflictResolutionService,
  ConflictTargetEntityNotFoundError,
  EmptyResolutionChoicesError,
  UnmappedSyncSourceError,
  mapSyncSourceToConnector,
} from '../../../../../src/services/kg/sync/ConflictResolutionService';
import { SyncConflictRepository } from '../../../../../src/services/kg/sync/SyncConflictRepository';
import { up as upSyncConflicts } from '../../../../../src/database/migrations/20260713000000-sync-conflicts';
import { up as upContactSourceRecords } from '../../../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import { ContactSourceRecordRepository } from '../../../../../src/repositories/ContactSourceRecordRepository';
import { ObservationRepository } from '../../../../../src/repositories/ObservationRepository';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { ConflictOutcome } from '../../../../../src/services/kg/sync/SyncConnector.types';
import { FakeStatusStore } from './fakes/FakeStatusStore';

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

function outcome(overrides: Partial<ConflictOutcome> = {}): ConflictOutcome {
  return {
    source: 'apple:default',
    ident: 'e1',
    base: null,
    local: { ident: 'e1', first_name: 'Dave', last_name: 'Grohl' },
    remote: { ident: 'e1', first_name: 'David', last_name: 'Matthews' },
    localVersion: 'lv2',
    remoteVersion: 'rv2',
    ...overrides,
  };
}

describe('mapSyncSourceToConnector', () => {
  it.each([
    ['apple:default', 'apple'],
    ['apple_contacts:default', 'apple'],
    ['gmail:default', 'gmail'],
    ['linkedin:default', 'linkedin'],
    ['manual:default', 'manual'],
    // Story 54.2: once the connector union includes 'outlook', a per-account
    // Graph source maps by its prefix with no edit to the service.
    ['outlook:default', 'outlook'],
    ['outlook:00000000-aaaa-bbbb-cccc-000000000001', 'outlook'],
  ])('maps %s -> %s', (source, expected) => {
    expect(mapSyncSourceToConnector(source)).toBe(expected);
  });

  it('throws a typed error for a source with no known connector mapping (review finding #4)', () => {
    expect(() => mapSyncSourceToConnector('carddav:default')).toThrow(
      UnmappedSyncSourceError
    );
    expect(() => mapSyncSourceToConnector('carddav:default')).toThrow(
      /No SourceConnector mapping/
    );
  });
});

describe('ConflictResolutionService (Story 53.2, AC5/AC7/AC8)', () => {
  let rawDb: Database.Database;
  let conflictRepo: SyncConflictRepository;
  let sourceRecordRepo: ContactSourceRecordRepository;
  let observationRepo: ObservationRepository;
  let statusRepo: FakeStatusStore;
  let service: ConflictResolutionService;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    // `entities`/`observations` are minimal FK-target stubs (the real tables
    // live in the monolithic KG core migration, too heavy for this unit
    // fixture); `contact_source_records` and `sync_conflicts` run the REAL
    // migrations' up() so schema drift fails here instead of silently
    // diverging from production (test-debt review STRENGTHEN #3).
    rawDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE observations (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL,
        observed_at DATETIME NOT NULL,
        observer_type TEXT NOT NULL,
        observation_type TEXT NOT NULL,
        data JSON,
        confidence REAL DEFAULT 1.0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );
      INSERT INTO entities VALUES ('e1', 'Contact', 1);
    `);
    await upContactSourceRecords(rawDb);
    await upSourceOnContactSourceRecords(rawDb);
    // Review finding #7: exercise the real migration's up() for the
    // sync_conflicts table instead of hand-duplicating its DDL.
    await upSyncConflicts(rawDb);

    const dbAccess = makeDbAccess(rawDb);
    conflictRepo = new SyncConflictRepository(dbAccess);
    sourceRecordRepo = new ContactSourceRecordRepository(dbAccess);
    observationRepo = new ObservationRepository(dbAccess);
    statusRepo = new FakeStatusStore();
    service = new ConflictResolutionService({
      conflictRepo,
      statusRepo,
      sourceRecordRepo,
      observationRepo,
      db: dbAccess,
      now: () => Date.parse('2026-07-13T00:00:00.000Z'), // frozen clock (AC8)
    });
  });

  afterEach(() => {
    rawDb.close();
    vi.restoreAllMocks();
  });

  function seedOpenConflict(over: Partial<ConflictOutcome> = {}) {
    conflictRepo.upsertOpen(outcome(over));
    return conflictRepo.getOpen(
      over.source ?? 'apple:default',
      over.ident ?? 'e1'
    )!;
  }

  it('routes a local-chosen field to the manual source record and a remote-chosen field to the connector record', () => {
    const conflict = seedOpenConflict();

    const result = service.applyResolution(conflict.id, {
      perFieldChoices: { first_name: 'local', last_name: 'remote' },
    });

    expect(result.outcome).toBe('resolved');
    expect(result.appliedFields.sort()).toEqual(['first_name', 'last_name']);

    const manualRecord = sourceRecordRepo.getByConnectorRemoteId(
      'manual',
      'e1'
    )!;
    expect(manualRecord.payload).toMatchObject({ first_name: 'Dave' });

    const appleRecord = sourceRecordRepo.getByConnectorRemoteId('apple', 'e1')!;
    expect(appleRecord.payload).toMatchObject({ last_name: 'Matthews' });
  });

  it('merges onto an existing raw record instead of replacing it -- no losing value is discarded (AC7)', () => {
    sourceRecordRepo.upsert(
      {
        entityId: 'e1',
        connector: 'manual',
        source: 'manual',
        remoteId: 'e1',
        payload: { first_name: 'Dave', email: 'dave@example.com' },
        provenance: { source: 'manual' },
        observedAt: Date.now(),
      },
      'manual'
    );

    const conflict = seedOpenConflict();
    service.applyResolution(conflict.id, {
      perFieldChoices: { last_name: 'local' },
    });

    const manualRecord = sourceRecordRepo.getByConnectorRemoteId(
      'manual',
      'e1'
    )!;
    // Pre-existing fields survive; only the resolved field changed.
    expect(manualRecord.payload).toMatchObject({
      first_name: 'Dave',
      email: 'dave@example.com',
      last_name: 'Grohl',
    });
  });

  it('writes one provenance observation per resolved field with source/prior_value/new_value', () => {
    const conflict = seedOpenConflict();
    service.applyResolution(conflict.id, {
      perFieldChoices: { first_name: 'remote' },
    });

    const observations = rawDb
      .prepare(`SELECT * FROM observations WHERE entity_id = 'e1'`)
      .all() as any[];
    expect(observations).toHaveLength(1);
    const data = JSON.parse(observations[0].data);
    expect(data.properties).toMatchObject({
      source: 'apple',
      field: 'first_name',
      prior_value: null,
      new_value: 'David',
    });
  });

  it('advances the sync_status base snapshot for the ident so the resolved state becomes the new base (AC5)', () => {
    const conflict = seedOpenConflict();
    service.applyResolution(conflict.id, {
      perFieldChoices: { first_name: 'local', last_name: 'remote' },
    });

    const row = statusRepo.getOne('apple:default', 'e1')!;
    expect(row).toBeDefined();
    expect(row.local_version).toBe('lv2');
    expect(row.remote_version).toBe('rv2');
    expect(row.tombstoned_at).toBeNull();
  });

  it('is idempotent -- resolving the same conflict twice is a no-op the second time (AC7)', () => {
    const conflict = seedOpenConflict();
    const first = service.applyResolution(conflict.id, {
      perFieldChoices: { first_name: 'local' },
    });
    expect(first.outcome).toBe('resolved');

    const upsertCallsAfterFirst = statusRepo.upsertCalls;
    const second = service.applyResolution(conflict.id, {
      perFieldChoices: { last_name: 'remote' }, // even a different choice set -- still a no-op
    });

    expect(second.outcome).toBe('already_resolved');
    expect(second.appliedFields).toEqual([]);
    expect(statusRepo.upsertCalls).toBe(upsertCallsAfterFirst); // no extra base-snapshot write
    // The second call's field choice never took effect.
    const manualRecord = sourceRecordRepo.getByConnectorRemoteId(
      'manual',
      'e1'
    )!;
    expect(manualRecord.payload).not.toHaveProperty('last_name');
  });

  it('marks the conflict resolved with the manual resolution label by default', () => {
    const conflict = seedOpenConflict();
    service.applyResolution(conflict.id, {
      perFieldChoices: { first_name: 'local' },
    });
    const row = conflictRepo.getById(conflict.id)!;
    expect(row.status).toBe('resolved');
    expect(row.resolution).toBe('manual');
  });

  it('honors an explicit resolution label (policy-driven auto-resolution, AC3)', () => {
    const conflict = seedOpenConflict();
    service.applyResolution(conflict.id, {
      perFieldChoices: { first_name: 'local', last_name: 'local' },
      resolution: 'prefer_local',
    });
    const row = conflictRepo.getById(conflict.id)!;
    expect(row.resolution).toBe('prefer_local');
  });

  it('throws for an unknown conflict id', () => {
    expect(() =>
      service.applyResolution('nope', { perFieldChoices: {} })
    ).toThrow(/not found/);
  });

  describe('review finding #1 -- empty resolution guard', () => {
    it('throws and leaves the conflict open when perFieldChoices is empty', () => {
      const conflict = seedOpenConflict();

      expect(() =>
        service.applyResolution(conflict.id, { perFieldChoices: {} })
      ).toThrow(EmptyResolutionChoicesError);

      const row = conflictRepo.getById(conflict.id)!;
      expect(row.status).toBe('open');
      expect(statusRepo.getOne('apple:default', 'e1')).toBeUndefined();
    });

    it('throws when every named field is absent from its chosen side, converging nothing', () => {
      const conflict = seedOpenConflict();

      // 'nickname' exists on neither side's payload.
      expect(() =>
        service.applyResolution(conflict.id, {
          perFieldChoices: { nickname: 'local' },
        })
      ).toThrow(EmptyResolutionChoicesError);

      const row = conflictRepo.getById(conflict.id)!;
      expect(row.status).toBe('open');
    });
  });

  describe('review finding #2 -- field absent from its chosen side', () => {
    it('skips the invalid field and applies only the valid one, with no false provenance entry', () => {
      const conflict = seedOpenConflict({
        local: { ident: 'e1', first_name: 'Dave' },
        remote: { ident: 'e1', first_name: 'David', last_name: 'Matthews' },
      });

      // 'last_name' does not exist in the local payload -- choosing it as
      // 'local' must be skipped, not faked as an applied field.
      const result = service.applyResolution(conflict.id, {
        perFieldChoices: { first_name: 'local', last_name: 'local' },
      });

      expect(result.appliedFields).toEqual(['first_name']);

      const observations = rawDb
        .prepare(`SELECT * FROM observations WHERE entity_id = 'e1'`)
        .all() as any[];
      expect(observations).toHaveLength(1);
      const data = JSON.parse(observations[0].data);
      expect(data.properties.field).toBe('first_name');
    });
  });

  describe('review finding #4 -- unmapped sync source', () => {
    it('does not throw when every choice is local (no remote-connector mapping needed)', () => {
      const conflict = seedOpenConflict({ source: 'carddav:default' });

      const result = service.applyResolution(conflict.id, {
        perFieldChoices: { first_name: 'local' },
      });

      expect(result.outcome).toBe('resolved');
    });

    it('throws a typed error when a remote write is actually needed for an unmapped source', () => {
      const conflict = seedOpenConflict({ source: 'carddav:default' });

      expect(() =>
        service.applyResolution(conflict.id, {
          perFieldChoices: { first_name: 'remote' },
        })
      ).toThrow(UnmappedSyncSourceError);

      // Rejected before any write -- the conflict stays open.
      const row = conflictRepo.getById(conflict.id)!;
      expect(row.status).toBe('open');
    });
  });

  describe('review finding #5 -- target entity must exist', () => {
    it('throws a typed error instead of a raw FK violation when ident has no entities row', () => {
      const conflict = seedOpenConflict({ ident: 'ghost' });

      expect(() =>
        service.applyResolution(conflict.id, {
          perFieldChoices: { first_name: 'local' },
        })
      ).toThrow(ConflictTargetEntityNotFoundError);

      const row = conflictRepo.getById(conflict.id)!;
      expect(row.status).toBe('open');
    });
  });

  describe('post-Epic-53 ident translation (connector remote id -> entity id)', () => {
    // The engine records the connector's REMOTE id as the conflict ident
    // (e.g. the Apple per-container CNContact identifier) -- NOT a KG
    // entities.id. The earlier suite only ever seeded ident === entity id
    // ('e1'), a tautology that hid the missing translation: every real
    // Apple-ident conflict failed the entities existence guard and froze the
    // ident out of sync forever (held by the engine's openIdents guard).
    const APPLE_IDENT = 'ABContact:apple-per-container-123';

    function seedAppleSourceRecord() {
      sourceRecordRepo.upsert(
        {
          entityId: 'e1',
          connector: 'apple',
          source: 'apple',
          remoteId: APPLE_IDENT,
          payload: { first_name: 'David' },
          provenance: { source: 'apple' },
          observedAt: Date.now(),
        },
        'apple'
      );
    }

    it('resolves a conflict whose ident maps to an entity via a contact_source_records row', () => {
      seedAppleSourceRecord();
      const conflict = seedOpenConflict({ ident: APPLE_IDENT });

      const result = service.applyResolution(conflict.id, {
        perFieldChoices: { first_name: 'local', last_name: 'remote' },
      });

      expect(result.outcome).toBe('resolved');
      expect(result.appliedFields.sort()).toEqual(['first_name', 'last_name']);

      // The local choice lands on the mapped ENTITY's manual record...
      const manualRecord = sourceRecordRepo.getByConnectorRemoteId(
        'manual',
        'e1'
      )!;
      expect(manualRecord.entityId).toBe('e1');
      expect(manualRecord.payload).toMatchObject({ first_name: 'Dave' });

      // ...and the remote choice merges onto the EXISTING apple record,
      // still keyed by the Apple ident, still owned by the same entity.
      const appleRecord = sourceRecordRepo.getByConnectorRemoteId(
        'apple',
        APPLE_IDENT
      )!;
      expect(appleRecord.entityId).toBe('e1');
      expect(appleRecord.payload).toMatchObject({
        first_name: 'David',
        last_name: 'Matthews',
      });

      // Provenance observations target the KG entity, not the Apple ident.
      const observations = rawDb
        .prepare(`SELECT * FROM observations WHERE entity_id = 'e1'`)
        .all() as any[];
      expect(observations).toHaveLength(2);

      // The base-snapshot advance still keys on the ENGINE ident (the
      // sync_status table is (source, ident)-keyed, ident = remote id).
      expect(statusRepo.getOne('apple:default', APPLE_IDENT)).toBeDefined();
    });

    it('still throws the typed not-found error for an ident that neither maps via the raw layer nor names an entity', () => {
      const conflict = seedOpenConflict({ ident: 'ABContact:never-mapped' });

      expect(() =>
        service.applyResolution(conflict.id, {
          perFieldChoices: { first_name: 'local' },
        })
      ).toThrow(ConflictTargetEntityNotFoundError);

      const row = conflictRepo.getById(conflict.id)!;
      expect(row.status).toBe('open');
    });

    it('writes the remote choice onto the conflict ident, not a sibling apple card on the same entity', () => {
      // Merge re-homes the loser's apple row onto the survivor, so one
      // entity owns two (source, remote_id) cards. Insertion order makes
      // getByEntity().find(connector) return the first card (ident-A).
      const IDENT_A = 'ABContact:survivor-original';
      const IDENT_B = 'ABContact:reassigned-from-loser';
      sourceRecordRepo.upsert(
        {
          entityId: 'e1',
          connector: 'apple',
          source: 'apple',
          remoteId: IDENT_A,
          payload: { first_name: 'Alice', phone: '111' },
          provenance: { source: 'apple' },
          observedAt: Date.now(),
        },
        'apple'
      );
      sourceRecordRepo.upsert(
        {
          entityId: 'e1',
          connector: 'apple',
          source: 'apple',
          remoteId: IDENT_B,
          payload: { first_name: 'Alicia', phone: '222' },
          provenance: { source: 'apple' },
          observedAt: Date.now(),
        },
        'apple'
      );

      const conflict = seedOpenConflict({
        ident: IDENT_B,
        local: { ident: IDENT_B, last_name: 'Local' },
        remote: { ident: IDENT_B, last_name: 'Remote' },
      });

      const result = service.applyResolution(conflict.id, {
        perFieldChoices: { last_name: 'remote' },
      });

      expect(result.outcome).toBe('resolved');

      const cardB = sourceRecordRepo.getByConnectorRemoteId('apple', IDENT_B)!;
      expect(cardB.payload).toMatchObject({
        first_name: 'Alicia',
        phone: '222',
        last_name: 'Remote',
      });

      const cardA = sourceRecordRepo.getByConnectorRemoteId('apple', IDENT_A)!;
      expect(cardA.payload).toEqual({ first_name: 'Alice', phone: '111' });
      expect(cardA.payload).not.toHaveProperty('last_name');
    });

    it('falls back to treating the ident as the entity id for legacy conflicts (pre-cutover rows)', () => {
      // No contact_source_records mapping exists, but 'e1' IS an entity id.
      const conflict = seedOpenConflict({ ident: 'e1' });

      const result = service.applyResolution(conflict.id, {
        perFieldChoices: { first_name: 'local' },
      });

      expect(result.outcome).toBe('resolved');
      expect(
        sourceRecordRepo.getByConnectorRemoteId('manual', 'e1')!.entityId
      ).toBe('e1');
    });
  });

  describe('review finding #3 -- transactional resolution', () => {
    it('rolls back an already-written source record when a later provenance write fails', () => {
      const conflict = seedOpenConflict();

      const originalCreate = observationRepo.create.bind(observationRepo);
      vi.spyOn(observationRepo, 'create').mockImplementation((obs: any) => {
        if (obs.properties?.field === 'last_name') {
          throw new Error('simulated provenance write failure');
        }
        return originalCreate(obs);
      });

      expect(() =>
        service.applyResolution(conflict.id, {
          perFieldChoices: { first_name: 'local', last_name: 'remote' },
        })
      ).toThrow(/simulated provenance write failure/);

      // The 'first_name' source-record write happened first, inside the
      // same transaction -- it must be rolled back along with everything
      // else, not left half-applied.
      expect(
        sourceRecordRepo.getByConnectorRemoteId('manual', 'e1')
      ).toBeNull();
      expect(
        rawDb.prepare('SELECT COUNT(*) as n FROM observations').get()
      ).toMatchObject({ n: 0 });

      const row = conflictRepo.getById(conflict.id)!;
      expect(row.status).toBe('open');
      expect(statusRepo.getOne('apple:default', 'e1')).toBeUndefined();
    });
  });
});
