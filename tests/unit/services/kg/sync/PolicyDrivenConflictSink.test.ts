// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.2, AC3 -- PolicyDrivenConflictSink applies the per-source
 * resolution policy at sync time: `review` leaves the conflict open for the
 * Review Inbox; `prefer_local`/`prefer_remote` auto-resolve every field from
 * that side immediately, so the conflict is never left open.
 *
 * ⚠️ TODO(53.7): unit-green but wired NOWHERE in production. The composition
 * root (`composeAppleSyncEngine.ts`) constructs a plain
 * `RepositoryConflictSink` — the user's conflict-policy setting is decorative
 * until Story 53.7 swaps this sink in (see the composition-root pin test in
 * composeAppleSyncEngine.test.ts). Keep these tests green so 53.7 inherits a
 * working sink, but do not treat them as proof of live behavior.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { PolicyDrivenConflictSink } from '../../../../../src/services/kg/sync/PolicyDrivenConflictSink';
import { ConflictResolutionService } from '../../../../../src/services/kg/sync/ConflictResolutionService';
import { SyncConflictRepository } from '../../../../../src/services/kg/sync/SyncConflictRepository';
import { up as upSyncConflicts } from '../../../../../src/database/migrations/20260713000000-sync-conflicts';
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
    local: { ident: 'e1', first_name: 'Dave' },
    remote: { ident: 'e1', first_name: 'David' },
    localVersion: 'lv2',
    remoteVersion: 'rv2',
    ...overrides,
  };
}

describe('PolicyDrivenConflictSink (Story 53.2, AC3)', () => {
  let rawDb: Database.Database;
  let conflictRepo: SyncConflictRepository;
  let service: ConflictResolutionService;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    rawDb.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL, is_current INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE contact_source_records (
        id TEXT PRIMARY KEY, entity_id TEXT NOT NULL, connector TEXT NOT NULL,
        remote_id TEXT, payload TEXT NOT NULL, provenance TEXT NOT NULL,
        observed_at INTEGER NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        UNIQUE (connector, remote_id)
      );
      CREATE TABLE observations (
        id TEXT PRIMARY KEY, entity_id TEXT NOT NULL, observed_at DATETIME NOT NULL,
        observer_type TEXT NOT NULL, observation_type TEXT NOT NULL, data JSON,
        confidence REAL DEFAULT 1.0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );
      INSERT INTO entities VALUES ('e1', 'Contact', 1);
    `);
    // Review finding #7: exercise the real migration's up() instead of
    // hand-duplicating its DDL.
    await upSyncConflicts(rawDb);

    const dbAccess = makeDbAccess(rawDb);
    conflictRepo = new SyncConflictRepository(dbAccess);
    service = new ConflictResolutionService({
      conflictRepo,
      statusRepo: new FakeStatusStore(),
      sourceRecordRepo: new ContactSourceRecordRepository(dbAccess),
      observationRepo: new ObservationRepository(dbAccess),
      db: dbAccess,
    });
  });

  afterEach(() => {
    rawDb.close();
    vi.restoreAllMocks();
  });

  it('review policy (default): the conflict is persisted but left open, never auto-resolved', async () => {
    const sink = new PolicyDrivenConflictSink({
      conflictRepo,
      resolutionService: service,
      policyConfig: {},
    });

    await sink.record(outcome());

    const conflict = conflictRepo.getOpen('apple:default', 'e1');
    expect(conflict).toBeDefined();
    expect(conflict!.status).toBe('open');
  });

  it('prefer_local policy: auto-resolves every field from local immediately -- never left open', async () => {
    const sink = new PolicyDrivenConflictSink({
      conflictRepo,
      resolutionService: service,
      policyConfig: { 'apple:default': 'prefer_local' },
    });

    await sink.record(outcome());

    expect(conflictRepo.getOpen('apple:default', 'e1')).toBeUndefined();
    const rows = rawDb.prepare('SELECT * FROM sync_conflicts').all() as any[];
    expect(rows[0].status).toBe('resolved');
    expect(rows[0].resolution).toBe('prefer_local');

    const source = new ContactSourceRecordRepository(makeDbAccess(rawDb));
    const manual = source.getByConnectorRemoteId('manual', 'e1')!;
    expect(manual.payload).toMatchObject({ first_name: 'Dave' });
  });

  it('prefer_remote policy: auto-resolves every field from remote immediately', async () => {
    const sink = new PolicyDrivenConflictSink({
      conflictRepo,
      resolutionService: service,
      policyConfig: { 'apple:default': 'prefer_remote' },
    });

    await sink.record(outcome());

    const source = new ContactSourceRecordRepository(makeDbAccess(rawDb));
    const appleRecord = source.getByConnectorRemoteId('apple', 'e1')!;
    expect(appleRecord.payload).toMatchObject({ first_name: 'David' });
  });

  it('supersede delegates straight to the repository', async () => {
    const sink = new PolicyDrivenConflictSink({
      conflictRepo,
      resolutionService: service,
      policyConfig: {},
    });
    await sink.record(outcome());
    await sink.supersede('apple:default', 'e1');
    expect(conflictRepo.getOpen('apple:default', 'e1')).toBeUndefined();
  });

  it('an auto-resolution failure leaves the conflict OPEN and does not throw (no whole-source cursor stall)', async () => {
    // A prefer_local outcome whose local side carries no resolvable fields (only
    // the identity key) makes applyResolution throw EmptyResolutionChoicesError.
    // The sink must swallow it and leave the conflict open for manual review --
    // if the throw propagated, the engine would miscount this as a failed item
    // and hold the ENTIRE source's cursor, forcing every ident to redeliver
    // every run (a permanent stall).
    const sink = new PolicyDrivenConflictSink({
      conflictRepo,
      resolutionService: service,
      policyConfig: { 'apple:default': 'prefer_local' },
    });

    await expect(
      sink.record(outcome({ local: { ident: 'e1' } }))
    ).resolves.toBeUndefined();

    const conflict = conflictRepo.getOpen('apple:default', 'e1');
    expect(conflict).toBeDefined();
    expect(conflict!.status).toBe('open');
  });
});
