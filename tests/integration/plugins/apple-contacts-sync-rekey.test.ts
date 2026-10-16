// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration Test — Apple sync engine: durable-ident REKEY + open-conflict
 * re-consult (closes GAP #10 of the 2026-08-07 gap review, 2026-08-08 MED
 * section).
 *
 * Behavior classes pinned — driven through the REAL production composition
 * (`composeAppleSyncEngine` / `runAppleSyncOnce`: real `SyncEngine`,
 * `AppleSyncConnector`, `AppleLocalStore`, `PolicyDrivenConflictSink`,
 * `ContactSourceRecordRepository`, `SyncStatusRepository`,
 * `SyncConflictRepository`) over real SQLite and the REAL
 * `EntityServiceFacade`. ONLY the native boundary is faked: the
 * change-history bridge (`AppleChangeHistoryBridge`, an in-memory scripted
 * fixture mutated between runs) and the Apple write port.
 *
 *   1. REKEY, not duplicate: a source contact whose durable Apple ident
 *      changes between runs (cross-container ident divergence — the Story
 *      53.6 Patch B residual risk) while its identity fields (email + name)
 *      stay stable must resolve to the SAME KG entity — never mint a
 *      duplicate Contact — with the new-ident source record keyed to the
 *      original entity and the durable known-ident map updated.
 *   2. Open-conflict re-consult: a both-changed conflict recorded on run N,
 *      whose remote event is NEVER redelivered (deltas report new changes,
 *      not still-pending ones), must still HOLD the ident on run N+1. The
 *      engine has to re-read its own persisted open conflicts instead of
 *      recomputing a silent one-sided COPY_LOCAL_TO_REMOTE from the stale
 *      base — which would destroy the divergent remote edit.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { randomUUID } from 'node:crypto';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { KG_SCHEMA } from '../../setup/testSchema';
import {
  createEntityServiceFacade,
  ensureMigratedContactListCacheTable,
  ensureMigratedContactSourceRecordsTable,
  ensureMigratedContactFieldPinsTable,
} from '../../helpers/facade-factory';

import { up as upContactSourceRecords } from '../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import { up as upSyncStatus } from '../../../src/database/migrations/20260712000000-sync-status';
import { up as upSyncConflicts } from '../../../src/database/migrations/20260713000000-sync-conflicts';
import { up as upQuarantine } from '../../../src/database/migrations/20260719000000-add-sync-status-quarantine';
import { up as upSyncCursors } from '../../../src/database/migrations/20260920010000-add-sync-cursors';

import { ContactSourceRecordRepository } from '../../../src/repositories/ContactSourceRecordRepository';
import { SyncStatusRepository } from '../../../src/services/kg/sync/SyncStatusRepository';
import { SyncConflictRepository } from '../../../src/services/kg/sync/SyncConflictRepository';
import { contentHash } from '../../../src/services/kg/sync/contentHash';
import type { RawRecord } from '../../../src/services/kg/sync/SyncConnector.types';
import { APPLE_SOURCE_CONNECTOR } from '../../../src/plugins/apple-contacts/sync/AppleLocalStore';
import {
  composeAppleSyncEngine,
  runAppleSyncOnce,
  type AppleSyncEngineComposition,
} from '../../../src/plugins/apple-contacts/sync/composeAppleSyncEngine';
import { AppleIdentMapStore } from '../../../src/plugins/apple-contacts/sync/AppleIdentMapStore';
import type { AppleSyncTokenSettingsPort } from '../../../src/plugins/apple-contacts/sync/AppleSyncTokenStore';
import type {
  AppleChangeHistoryBridge,
  AppleChangeHistoryContactRecord,
  AppleChangeHistoryEvent,
  AppleChangeHistoryFetchResult,
} from '../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';
import type { EntityService } from '../../../src/services/kg/EntityService.types';

type DatabaseInstance = BetterSqlite3.Database;

/** Adapts a raw better-sqlite3 handle to `IDatabaseAccess` (same helper shape
 * as `apple-sync-full-loop.test.ts` / `apple-sync-cutover.test.ts`) so the
 * REAL `composeAppleSyncEngine` runs against this file's test database. */
function makeDbAccess(rawDb: DatabaseInstance): IDatabaseAccess {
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

/** In-memory Map-backed `AppleSyncTokenSettingsPort` fake — the engine's
 * settings seam (token store, ident map, conflict policy, write-back toggle).
 * No conflict policy is seeded, so the composition defaults to `review`.
 * Write-back is seeded ON (DW-160): with it off the write gate defers every
 * upload, which would make the "zero uploads ever reached Apple" conflict-hold
 * proof below pass vacuously. */
function makeFakeSettingsPort(): AppleSyncTokenSettingsPort {
  const values = new Map<string, unknown>([
    ['macContacts.writeBackEnabled', true],
  ]);
  return {
    async getSetting(key: string) {
      return { success: true, data: values.get(key) };
    },
    async setSetting(options: { key: string; value: unknown }) {
      values.set(options.key, options.value);
      return { success: true };
    },
  };
}

/** Records every write-port call so the tests can assert exact upload counts
 * (the conflict-hold proof is "zero uploads ever reached Apple"). */
function makeFakeWritePort() {
  const calls: Array<{
    op: 'create' | 'update' | 'delete';
    id?: string;
    fields?: Record<string, unknown>;
  }> = [];
  return {
    calls,
    async create(contact: Record<string, unknown>) {
      calls.push({ op: 'create', fields: contact });
      return { id: `apple-new-${randomUUID()}` };
    },
    async update(id: string, fields: Record<string, unknown>) {
      calls.push({ op: 'update', id, fields });
      return { id };
    },
    async delete(id: string) {
      calls.push({ op: 'delete', id });
      return true;
    },
  };
}

/** The mutable in-memory source-of-truth the bridge fixture serves. Tests
 * mutate `events`/`nextToken` between runs; `receivedTokens` records the
 * cursor each drain was called with (proves cursor persistence across runs). */
interface BridgeScript {
  events: AppleChangeHistoryEvent[];
  nextToken: string;
  receivedTokens: Array<string | undefined>;
}

/** Scripted native-boundary fake for `AppleChangeHistoryBridge` — the ONLY
 * mocked seam besides the write port; everything downstream is production. */
function makeMutableBridge(script: BridgeScript): AppleChangeHistoryBridge {
  return {
    async getChanges(token?: string): Promise<AppleChangeHistoryFetchResult> {
      script.receivedTokens.push(token);
      return { events: [...script.events], new_token: script.nextToken };
    },
    on() {
      return this;
    },
    off() {
      return this;
    },
  } as AppleChangeHistoryBridge;
}

/** A change-history contact record with a stable identity email (the natural
 * key the Patch B rekey guard matches on when the durable ident diverges). */
function contactRecord(
  id: string,
  fields: {
    first_name: string;
    last_name: string;
    job_title?: string;
    email?: string;
  }
): AppleChangeHistoryContactRecord {
  return {
    id,
    first_name: fields.first_name,
    last_name: fields.last_name,
    middle_name: null,
    organization: null,
    job_title: fields.job_title ?? null,
    department: null,
    note: null,
    birthday: null,
    methods: fields.email
      ? [
          {
            method_type: 'email',
            subtype: 'work',
            value: fields.email,
            is_primary: false,
          },
        ]
      : [],
    addresses: [],
  } as AppleChangeHistoryContactRecord;
}

function changeEvent(
  type: 'add' | 'update',
  ident: string,
  record: AppleChangeHistoryContactRecord
): AppleChangeHistoryEvent {
  return {
    type,
    contact_id: ident,
    container_id: null,
    contact: record,
  } as AppleChangeHistoryEvent;
}

/** Current live Contact entity count — the duplicate-detection pin. */
function contactCount(db: DatabaseInstance): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS count FROM entities WHERE type = 'Contact' AND is_current = 1`
    )
    .get() as { count: number };
  return row.count;
}

/** The `contact_source_records` payload currently stored for an apple ident. */
function storedPayload(db: DatabaseInstance, ident: string): RawRecord {
  const row = db
    .prepare(
      `SELECT payload FROM contact_source_records WHERE connector = 'apple' AND remote_id = ?`
    )
    .get(ident) as { payload: string } | undefined;
  expect(row).toBeDefined();
  return JSON.parse(row!.payload) as RawRecord;
}

describe('Apple sync engine — durable-ident rekey + open-conflict re-consult (GAP #10)', () => {
  let db: DatabaseInstance;
  let dbAccess: IDatabaseAccess;
  let entityService: ReturnType<typeof createEntityServiceFacade>;
  let script: BridgeScript;
  let settings: AppleSyncTokenSettingsPort;
  let writePort: ReturnType<typeof makeFakeWritePort>;
  let composition: AppleSyncEngineComposition;

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    ensureMigratedContactListCacheTable(db);
    ensureMigratedContactSourceRecordsTable(db);
    ensureMigratedContactFieldPinsTable(db);
    // Migrations are typed against better-sqlite3-multiple-ciphers; the plain
    // better-sqlite3 handle is runtime-compatible (same API surface).
    const migrationDb = db as unknown as Parameters<typeof upSyncStatus>[0];
    await upContactSourceRecords(migrationDb);
    await upSourceOnContactSourceRecords(migrationDb);
    await upSyncStatus(migrationDb);
    await upSyncConflicts(migrationDb);
    await upQuarantine(migrationDb);
    await upSyncCursors(migrationDb);
    dbAccess = makeDbAccess(db);

    entityService = createEntityServiceFacade(db);
    await entityService.initialize();

    script = { events: [], nextToken: 'tok-1', receivedTokens: [] };
    settings = makeFakeSettingsPort();
    writePort = makeFakeWritePort();
    composition = await composeAppleSyncEngine({
      db: dbAccess,
      bridge: makeMutableBridge(script),
      writePort,
      settings,
      entityService: entityService as unknown as EntityService,
      // DW-160: consent allows, so the write gate is open and the
      // zero-upload assertions prove the conflict hold, not a refusal.
      checkMacContactsConsent: async () => 'allow',
    });
  });

  afterEach(async () => {
    await entityService.shutdown?.();
    db.close();
    vi.restoreAllMocks();
  });

  it('rekeys a contact whose durable source ident changes between runs to the SAME entity instead of duplicating it', async () => {
    // --- Run 1: two source contacts sync -> two KG contacts. ---
    script.events = [
      changeEvent(
        'add',
        'apple-ident-A1',
        contactRecord('apple-ident-A1', {
          first_name: 'Ada',
          last_name: 'Lovelace',
          job_title: 'Engineer',
          email: 'ada@lovelace.test',
        })
      ),
      changeEvent(
        'add',
        'apple-ident-B1',
        contactRecord('apple-ident-B1', {
          first_name: 'Grace',
          last_name: 'Hopper',
          job_title: 'Rear Admiral',
          email: 'grace@hopper.test',
        })
      ),
    ];
    script.nextToken = 'tok-1';

    const run1 = await runAppleSyncOnce(composition);

    expect(run1.aborted).toBeNull();
    expect(run1.applied).toBe(2);
    expect(run1.conflicts).toBe(0);
    expect(run1.failed).toBe(0);
    expect(run1.newToken).toBe('tok-1');

    // Exactly two REAL Contact entities were provisioned via the real
    // EntityServiceFacade, and the raw layer keys each ident to its entity.
    expect(contactCount(db)).toBe(2);
    const srcRepo = new ContactSourceRecordRepository(dbAccess);
    const recA1 = srcRepo.getByConnectorRemoteId(
      APPLE_SOURCE_CONNECTOR,
      'apple-ident-A1'
    );
    const recB1 = srcRepo.getByConnectorRemoteId(
      APPLE_SOURCE_CONNECTOR,
      'apple-ident-B1'
    );
    expect(recA1).toBeDefined();
    expect(recB1).toBeDefined();
    const entityA = recA1!.entityId;
    const entityB = recB1!.entityId;
    expect(entityA).not.toBe(entityB);

    // The provisioned entity carries the source contact's identity values.
    const entityRowA = db
      .prepare(`SELECT type, properties FROM entities WHERE id = ?`)
      .get(entityA) as { type: string; properties: string };
    expect(entityRowA.type).toBe('Contact');
    const propsA = JSON.parse(entityRowA.properties) as Record<string, unknown>;
    expect(propsA.first_name).toBe('Ada');
    expect(propsA.last_name).toBe('Lovelace');

    // --- Mutate the SOURCE: contact A's durable ident changes (e.g. a
    // cross-container relink reports a new per-container id) while the
    // identity fields — email + name — stay the same. ---
    script.events = [
      changeEvent(
        'update',
        'apple-ident-A2',
        contactRecord('apple-ident-A2', {
          first_name: 'Ada',
          last_name: 'Lovelace',
          job_title: 'Chief Engineer', // content change rides along
          email: 'ada@lovelace.test',
        })
      ),
    ];
    script.nextToken = 'tok-2';

    // --- Run 2: rekeyed, not duplicated. ---
    const run2 = await runAppleSyncOnce(composition);

    // The second drain resumed from the persisted run-1 cursor.
    expect(script.receivedTokens).toEqual([undefined, 'tok-1']);

    expect(run2.aborted).toBeNull();
    expect(run2.applied).toBe(1);
    expect(run2.conflicts).toBe(0);
    expect(run2.failed).toBe(0);

    // THE pin: still exactly 2 KG contacts. A broken natural-key rekey mints
    // a third entity here.
    expect(contactCount(db)).toBe(2);

    // The ident mapping updated: the NEW ident's source record hangs off the
    // ORIGINAL entity, with the new payload persisted verbatim.
    const recA2 = srcRepo.getByConnectorRemoteId(
      APPLE_SOURCE_CONNECTOR,
      'apple-ident-A2'
    );
    expect(recA2).toBeDefined();
    expect(recA2!.entityId).toBe(entityA);
    const payloadA2 = storedPayload(db, 'apple-ident-A2');
    expect(payloadA2.job_title).toBe('Chief Engineer');
    expect(payloadA2.first_name).toBe('Ada');

    // The engine's base snapshot converged for the new ident.
    const statusA2 = new SyncStatusRepository(dbAccess).getOne(
      'apple',
      'apple-ident-A2'
    );
    expect(statusA2).toBeDefined();
    expect(statusA2!.content_hash_local).toBe(contentHash(payloadA2));
    expect(statusA2!.content_hash_remote).toBe(contentHash(payloadA2));
    expect(statusA2!.tombstoned_at).toBeNull();

    // The DURABLE known-ident map learned the new ident (self-entry), so a
    // fresh connector instance after a restart recognizes it as known-on-Apple
    // instead of re-creating the contact on the next local edit.
    const identMap = await new AppleIdentMapStore(settings).load();
    expect(identMap.get('apple-ident-A2')).toBe('apple-ident-A2');

    // Nothing was uploaded to Apple in either run — both runs were pure
    // remote->local imports.
    expect(writePort.calls).toHaveLength(0);
  });

  it('re-consults a persisted open conflict on a later run with no redelivery instead of silently overwriting the remote side', async () => {
    // --- Seed one converged contact through the REAL entity service. ---
    const created = await entityService.createEntity('Contact', {
      first_name: 'Ada',
      last_name: 'Lovelace',
    });
    expect(created.success).toBe(true);
    const contactId = created.data!.id;

    const ident = 'apple-conflict-1';
    const basePayload: RawRecord = {
      ident,
      container_id: null,
      container_identifier: ident,
      first_name: 'Ada',
      last_name: 'Lovelace',
      middle_name: null,
      organization: null,
      job_title: 'Engineer',
      department: null,
      note: null,
      birthday: null,
      methods: [],
      addresses: [],
    };
    const baseHash = contentHash(basePayload);
    const srcRepo = new ContactSourceRecordRepository(dbAccess);
    srcRepo.upsert(
      {
        entityId: contactId,
        connector: APPLE_SOURCE_CONNECTOR,
        source: APPLE_SOURCE_CONNECTOR,
        remoteId: ident,
        payload: basePayload,
        provenance: { source: 'apple', method: 'seed-converged' },
        observedAt: 1_700_000_000_000,
      },
      APPLE_SOURCE_CONNECTOR
    );
    const statusRepo = new SyncStatusRepository(dbAccess);
    statusRepo.upsert({
      source: 'apple',
      ident,
      remote_ref: `apple:${ident}`,
      remote_version: baseHash,
      local_version: baseHash,
      content_hash_remote: baseHash,
      content_hash_local: baseHash,
      tombstoned_at: null,
    });

    // --- Diverge BOTH sides. Local: the KG edit lands on the connector-local
    // raw record (as the write-back tap does in production). ---
    const localEdited: RawRecord = {
      ...basePayload,
      job_title: 'Senior Engineer',
    };
    srcRepo.upsert(
      {
        entityId: contactId,
        connector: APPLE_SOURCE_CONNECTOR,
        source: APPLE_SOURCE_CONNECTOR,
        remoteId: ident,
        payload: localEdited,
        provenance: { source: 'apple', method: 'sync-engine' },
        observedAt: 1_700_000_000_001,
      },
      APPLE_SOURCE_CONNECTOR
    );
    // Remote: Apple reports a DIFFERENT edit for the same ident.
    script.events = [
      changeEvent(
        'update',
        ident,
        contactRecord(ident, {
          first_name: 'Ada',
          last_name: 'Lovelace',
          job_title: 'Engineering Manager',
        })
      ),
    ];
    script.nextToken = 'tok-1';

    // --- Run 1: a real both-changed conflict is recorded and stays open
    // (default `review` policy) — and the cursor ADVANCES past it (conflicts
    // are not failures). That advance is exactly what makes run 2 dangerous. ---
    const run1 = await runAppleSyncOnce(composition);
    expect(run1.aborted).toBeNull();
    expect(run1.conflicts).toBe(1);
    expect(run1.applied).toBe(0);
    expect(run1.failed).toBe(0);
    expect(run1.newToken).toBe('tok-1');

    const conflictRepo = new SyncConflictRepository(dbAccess);
    const openAfterRun1 = conflictRepo.listOpen({ source: 'apple' });
    expect(openAfterRun1).toHaveLength(1);
    expect(openAfterRun1[0].ident).toBe(ident);
    expect(openAfterRun1[0].status).toBe('open');

    // --- Run 2: the delta does NOT redeliver the conflicting remote event
    // (deltas report new changes, not still-pending ones). The local side is
    // still divergent from the stale base, so a non-re-consulting engine
    // would decide COPY_LOCAL_TO_REMOTE and destroy Apple's divergent edit. ---
    script.events = [];
    script.nextToken = 'tok-2';

    const run2 = await runAppleSyncOnce(composition);

    expect(run2.aborted).toBeNull();
    expect(run2.applied).toBe(0);
    expect(run2.failed).toBe(0);
    expect(run2.conflicts).toBe(0);
    // The held ident is counted as skipped — downgraded to NONE, not acted on.
    expect(run2.skipped).toBe(1);

    // The overwrite never happened: NOTHING was ever uploaded to Apple.
    expect(writePort.calls).toHaveLength(0);

    // The conflict is STILL open (not orphaned, not silently resolved)...
    const openAfterRun2 = conflictRepo.listOpen({ source: 'apple' });
    expect(openAfterRun2).toHaveLength(1);
    expect(openAfterRun2[0].ident).toBe(ident);
    expect(openAfterRun2[0].status).toBe('open');

    // ...the user's local edit survives untouched...
    expect(storedPayload(db, ident).job_title).toBe('Senior Engineer');

    // ...and the base snapshot still carries the pre-divergence hashes (no
    // side was silently committed past the conflict).
    const status = statusRepo.getOne('apple', ident);
    expect(status!.content_hash_local).toBe(baseHash);
    expect(status!.content_hash_remote).toBe(baseHash);
  });
});
