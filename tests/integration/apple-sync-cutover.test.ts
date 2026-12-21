// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration Test — Story 53.6 Cutover (AC5/AC6)
 *
 * Seeds a realistic legacy fixture (populated `apple_sync_state` rows with
 * hash `change_token` + `metadata.field_snapshot`, matching KG `Contact`
 * entities, and a non-empty `write_back_queue`), runs the cutover migration
 * (`20260713010000-cutover-apple-sync-state-to-sync-status`) followed by the
 * FIRST engine sync (mock `AppleChangeHistoryBridge` — native-module-free),
 * and asserts the epic's cutover safety proof:
 *
 *   - zero duplicate entities
 *   - every existing contact preserved
 *   - local-only KG data intact
 *   - the write-back queue drains through the engine (echo suppression tag)
 *   - a genuine conflict is surfaced (sync_conflicts), never silently merged
 *   - `down()` restores the pre-cutover state (sync_status rows removed,
 *     `detected_changes` schema recreated; `apple_sync_state` untouched
 *     throughout — Story 53.6 Q3 deviation: it is retained, never dropped)
 *
 * A second, lighter test proves the migration alone scales to ~5k contacts
 * without data loss or duplication (mirrors 52.7's 5k-corpus discipline).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { randomUUID } from 'node:crypto';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { KG_SCHEMA } from '../setup/testSchema';

import { up as upAppleSyncState } from '../../src/database/migrations/20251004120000-create-apple-sync-state-table';
import { up as upContactSourceRecords } from '../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import { up as upWriteBackQueue } from '../../src/database/migrations/20260309000000-create-write-back-queue-table';
import { up as upDetectedChanges } from '../../src/database/migrations/20260308000000-create-detected-changes-table';
import { up as upSyncStatus } from '../../src/database/migrations/20260712000000-sync-status';
import { up as upSyncConflicts } from '../../src/database/migrations/20260713000000-sync-conflicts';
import {
  up as cutoverUp,
  down as cutoverDown,
} from '../../src/database/migrations/20260713010000-cutover-apple-sync-state-to-sync-status';
import { up as upSyncCursors } from '../../src/database/migrations/20260920010000-add-sync-cursors';

import { ContactSourceRecordRepository } from '../../src/repositories/ContactSourceRecordRepository';
import { contentHash } from '../../src/services/kg/sync/contentHash';
import { SyncStatusRepository } from '../../src/services/kg/sync/SyncStatusRepository';
import { SyncConflictRepository } from '../../src/services/kg/sync/SyncConflictRepository';
import { SyncEngine } from '../../src/services/kg/sync/SyncEngine';
import { RepositoryConflictSink } from '../../src/services/kg/sync/RepositoryConflictSink';
import {
  AppleLocalStore,
  type AppleEntityResolver,
} from '../../src/plugins/apple-contacts/sync/AppleLocalStore';
import { AppleSyncConnector } from '../../src/plugins/apple-contacts/sync/AppleSyncConnector';
import { InMemoryAppleIdentMapStore } from '../../src/plugins/apple-contacts/sync/AppleIdentMapStore';
import {
  APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY,
  type AppleSyncTokenSettingsPort,
} from '../../src/plugins/apple-contacts/sync/AppleSyncTokenStore';
import { SyncCursorStore } from '../../src/repositories/SyncCursorStore';
import {
  composeAppleSyncEngine,
  makeDefaultEntityResolver,
} from '../../src/plugins/apple-contacts/sync/composeAppleSyncEngine';
import type {
  AppleChangeHistoryBridge,
  AppleChangeHistoryEvent,
  AppleChangeHistoryFetchResult,
} from '../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types';
import type { IDatabaseAccess } from '../../src/types/IDatabaseAccess';
import type { EntityService } from '../../src/services/kg/EntityService.types';
import type { ConsentDecision } from '../../src/plugins/apple-contacts/services/appleConsentGate';

type DatabaseInstance = BetterSqlite3.Database;

/** Adapts a raw better-sqlite3 handle to `IDatabaseAccess` — same shape as
 * `composeAppleSyncEngine.test.ts`'s helper — so `composeAppleSyncEngine()`
 * (which the new Patch A/B/C proof tests below drive directly, instead of a
 * bespoke fixture, so they prove the REAL production wiring) can run against
 * this file's `better-sqlite3` (not `-multiple-ciphers`) test database. */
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

/** Minimal fake `EntityService` — only `createEntity` is exercised by
 * `makeDefaultEntityResolver`. Inserts a real row so entity-count assertions
 * (zero-duplication proofs) reflect a genuinely new entity. */
function makeFakeEntityServiceForResolver(db: DatabaseInstance): EntityService {
  return {
    async createEntity(_type: unknown, data: any) {
      const id = randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES (?, 'Contact', ?, ?, 1, ?, ?)`
      ).run(
        id,
        `${data.first_name ?? ''} ${data.last_name ?? ''}`.trim(),
        JSON.stringify(data),
        now,
        now
      );
      return { success: true, data: { id } as any };
    },
  } as unknown as EntityService;
}

/** DW-160: the engine's upload-side write gate refuses unless write-back is
 * on AND consent allows. Patch C asserts a real Apple write, so both are
 * granted to keep that proof non-vacuous. */
const WRITE_BACK_ON = { 'macContacts.writeBackEnabled': true };
const allowConsent = async (): Promise<ConsentDecision> => 'allow';

/** In-memory `AppleSyncTokenSettingsPort` fake (Map-backed) so the Patch A
 * test can pre-seed a stale token/flag and observe what
 * `composeAppleSyncEngine` reads/writes back. */
function makeFakeSettingsPort(
  seed: Record<string, unknown> = {}
): AppleSyncTokenSettingsPort {
  const values = new Map<string, unknown>(Object.entries(seed));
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

async function createTestDatabase(): Promise<DatabaseInstance> {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(KG_SCHEMA);
  await upAppleSyncState(db);
  await upContactSourceRecords(db);
  await upWriteBackQueue(db);
  await upDetectedChanges(db);
  await upSyncStatus(db);
  await upSyncConflicts(db);
  await upSyncCursors(db);
  return db;
}

interface SeededContact {
  contactId: string;
  appleIdentifier: string;
  jobTitle: string;
}

function insertContact(
  db: DatabaseInstance,
  id: string,
  overrides: Record<string, unknown> = {}
): void {
  const properties = {
    first_name: 'Ada',
    last_name: 'Lovelace',
    company: 'Analytical Engines Inc',
    job_title: 'Engineer',
    custom_note: 'local-only-marker', // proves local-only KG data survives
    ...overrides,
  };
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
     VALUES (?, 'Contact', ?, ?, 1, ?, ?)`
  ).run(
    id,
    `${properties.first_name} ${properties.last_name}`,
    JSON.stringify(properties),
    now,
    now
  );
}

function insertAppleSyncState(
  db: DatabaseInstance,
  contactId: string,
  appleIdentifier: string
): void {
  db.prepare(
    `INSERT INTO apple_sync_state
       (id, contact_id, apple_identifier, change_token, last_synced, sync_status, sync_direction, metadata)
     VALUES (?, ?, ?, ?, ?, 'synced', 'bidirectional', ?)`
  ).run(
    randomUUID(),
    contactId,
    appleIdentifier,
    'legacy-sha256-hash-token', // discarded by the migration (AC1)
    new Date().toISOString(),
    JSON.stringify({
      field_snapshot: {
        given_name: 'Ada',
        family_name: 'Lovelace',
        organization_name: 'Analytical Engines Inc',
        job_title: 'Engineer',
        emails: [],
        phones: [],
      },
    })
  );
}

function seedLegacyFixture(
  db: DatabaseInstance,
  count: number
): SeededContact[] {
  const seeded: SeededContact[] = [];
  for (let i = 0; i < count; i++) {
    const contactId = randomUUID();
    const appleIdentifier = `apple-legacy-${i}`;
    insertContact(db, contactId, {
      job_title: i === 0 ? 'Engineer' : `Role ${i}`,
    });
    insertAppleSyncState(db, contactId, appleIdentifier);
    seeded.push({ contactId, appleIdentifier, jobTitle: `Role ${i}` });
  }
  return seeded;
}

function countContacts(db: DatabaseInstance): number {
  return (
    db
      .prepare(
        `SELECT COUNT(*) AS n FROM entities WHERE type = 'Contact' AND is_current = 1`
      )
      .get() as { n: number }
  ).n;
}

function getSourceRecordPayload(
  db: DatabaseInstance,
  ident: string
): Record<string, unknown> {
  const row = db
    .prepare(
      `SELECT payload FROM contact_source_records WHERE connector = 'apple' AND remote_id = ?`
    )
    .get(ident) as { payload: string } | undefined;
  return row ? JSON.parse(row.payload) : {};
}

/** Minimal fake write port -- records every call so the test can assert
 * echo-suppression (transactionAuthor) without spawning MacContactsBridge. */
function makeFakeWritePort() {
  const calls: Array<{
    op: 'create' | 'update' | 'delete';
    id?: string;
    fields?: Record<string, unknown>;
    options?: { transactionAuthor?: string };
  }> = [];
  return {
    calls,
    async create(
      contact: Record<string, unknown>,
      options?: { transactionAuthor?: string }
    ) {
      const id = `apple-new-${randomUUID()}`;
      calls.push({ op: 'create', fields: contact, options });
      return { id };
    },
    async update(
      id: string,
      fields: Record<string, unknown>,
      options?: { transactionAuthor?: string }
    ) {
      calls.push({ op: 'update', id, fields, options });
      return { id };
    },
    async delete(id: string, options?: { transactionAuthor?: string }) {
      calls.push({ op: 'delete', id, options });
      return true;
    },
  };
}

/** Minimal fake entity resolver -- creates a real KG entity for a brand-new
 * ident (the mock bridge's "add" event nobody has a source record for yet). */
function makeFakeEntityResolver(db: DatabaseInstance): AppleEntityResolver {
  return {
    async resolveEntityId(ident, payload) {
      const existing = db
        .prepare(
          `SELECT entity_id FROM contact_source_records WHERE connector = 'apple' AND remote_id = ?`
        )
        .get(ident) as { entity_id: string } | undefined;
      if (existing) return existing.entity_id;

      const id = randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES (?, 'Contact', ?, ?, 1, ?, ?)`
      ).run(
        id,
        `${payload.first_name ?? ''} ${payload.last_name ?? ''}`.trim(),
        JSON.stringify({
          first_name: payload.first_name ?? null,
          last_name: payload.last_name ?? null,
          source: 'apple_contacts',
        }),
        now,
        now
      );
      return id;
    },
  };
}

/** Fake AppleChangeHistoryBridge — a scripted, single-shot getChanges()
 * response (native-module-free, project rule). */
function makeFakeBridge(
  events: AppleChangeHistoryEvent[]
): AppleChangeHistoryBridge {
  return {
    async getChanges(): Promise<AppleChangeHistoryFetchResult> {
      return { events, new_token: 'engine-token-1' };
    },
    on() {
      return this;
    },
    off() {
      return this;
    },
  } as AppleChangeHistoryBridge;
}

describe('Story 53.6 — Apple sync cutover', () => {
  let db: DatabaseInstance;

  beforeEach(async () => {
    db = await createTestDatabase();
  });

  it('migrates legacy state, resyncs with zero duplicates, drains write-back, surfaces conflicts, and reverses cleanly', async () => {
    // --- Seed the legacy fixture (AC5) ---
    const seeded = seedLegacyFixture(db, 3);
    const [preserved, conflicted, untouched] = seeded;

    // A non-empty write-back queue entry for one contact.
    db.prepare(
      `INSERT INTO write_back_queue
         (id, contact_id, apple_identifier, field_name, old_value, new_value, queued_at, status, retry_count)
       VALUES (?, ?, ?, 'job_title', 'Engineer', 'Principal Engineer', ?, 'pending', 0)`
    ).run(
      randomUUID(),
      preserved.contactId,
      preserved.appleIdentifier,
      new Date().toISOString()
    );

    // A detected_changes row (hash-fallback review queue) -- superseded, must
    // not survive the cutover (Q1).
    db.prepare(
      `INSERT INTO apple_sync_state (id, contact_id, apple_identifier, last_synced, sync_status, sync_direction)
       VALUES (?, ?, 'apple-orphan-detected-change', ?, 'pending', 'from_apple')`
    ).run(randomUUID(), untouched.contactId, new Date().toISOString());
    const orphanSyncStateId = db
      .prepare(
        `SELECT id FROM apple_sync_state WHERE apple_identifier = 'apple-orphan-detected-change'`
      )
      .get() as { id: string };
    db.prepare(
      `INSERT INTO detected_changes (id, sync_state_id, contact_id, change_type, field_diffs, status, detected_at)
       VALUES (?, ?, ?, 'field_update', '[]', 'pending', ?)`
    ).run(
      randomUUID(),
      orphanSyncStateId.id,
      untouched.contactId,
      new Date().toISOString()
    );

    const preContactCount = countContacts(db);
    expect(preContactCount).toBe(3);

    // --- Task 1: run the cutover migration ---
    await cutoverUp(db);
    // Story 54.0: the source-scoping migration runs after the (already
    // shipped, immutable) cutover migration in real deployments -- mirror
    // that ordering so post-cutover reads see the `source` column.
    await upSourceOnContactSourceRecords(db);

    // AC7: apple_sync_state retained (documented Q3 deviation) -- untouched.
    const appleSyncStateCount = (
      db.prepare(`SELECT COUNT(*) AS n FROM apple_sync_state`).get() as {
        n: number;
      }
    ).n;
    expect(appleSyncStateCount).toBe(4); // 3 legacy + 1 orphan

    // Q1: detected_changes fully removed.
    const detectedChangesTable = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='detected_changes'`
      )
      .get();
    expect(detectedChangesTable).toBeUndefined();

    // AC1: one sync_status row per legacy ident, content_hash_remote NULL
    // (forces first-run reconcile), content_hash_local derived from the
    // current KG contact (via the seeded contact_source_records payload).
    const statusRepo = new SyncStatusRepository(db as any);
    for (const s of seeded) {
      const row = statusRepo.getOne('apple', s.appleIdentifier);
      expect(row).toBeDefined();
      expect(row!.content_hash_remote).toBeNull();
      expect(row!.content_hash_local).not.toBeNull();
      expect(row!.tombstoned_at).toBeNull();
    }

    // --- Simulate a local edit landing between cutover and first resync,
    // for the "conflicted" contact -- proves conflicts are surfaced, not
    // silently merged.
    const sourceRecordRepo = new ContactSourceRecordRepository(db as any);
    const conflictedPayloadBefore = getSourceRecordPayload(
      db,
      conflicted.appleIdentifier
    );
    sourceRecordRepo.upsert(
      {
        entityId: conflicted.contactId,
        connector: 'apple',
        source: 'apple',
        remoteId: conflicted.appleIdentifier,
        payload: { ...conflictedPayloadBefore, job_title: 'Senior Engineer' },
        provenance: { source: 'apple', method: 'local-edit-simulated' },
        observedAt: Date.now(),
      },
      'apple'
    );

    // --- Task 2/5: run the first engine sync via a mock bridge ---
    const events: AppleChangeHistoryEvent[] = [
      {
        type: 'dropEverything',
        contact_id: null,
        contact: null,
        container_id: null,
      },
      // `preserved`: identical content -- exercises the "clean resync,
      // idempotent overwrite" path (AC5: preserved, zero dup).
      {
        type: 'add',
        contact_id: preserved.appleIdentifier,
        container_id: null,
        contact: {
          id: preserved.appleIdentifier,
          first_name: 'Ada',
          last_name: 'Lovelace',
          organization: 'Analytical Engines Inc',
          job_title: 'Engineer',
        },
      },
      // `conflicted`: remote reports a DIFFERENT job title than the
      // just-simulated local edit -- both sides changed, divergent content.
      {
        type: 'add',
        contact_id: conflicted.appleIdentifier,
        container_id: null,
        contact: {
          id: conflicted.appleIdentifier,
          first_name: 'Ada',
          last_name: 'Lovelace',
          organization: 'Analytical Engines Inc',
          job_title: 'Engineering Manager',
        },
      },
      // `untouched`: identical content, no local edit.
      {
        type: 'add',
        contact_id: untouched.appleIdentifier,
        container_id: null,
        contact: {
          id: untouched.appleIdentifier,
          first_name: 'Ada',
          last_name: 'Lovelace',
          organization: 'Analytical Engines Inc',
          job_title: `Role 2`,
        },
      },
      // A brand-new contact Apple has never been told about before.
      {
        type: 'add',
        contact_id: 'apple-brand-new-1',
        container_id: null,
        contact: {
          id: 'apple-brand-new-1',
          first_name: 'Grace',
          last_name: 'Hopper',
          organization: 'Navy',
          job_title: 'Rear Admiral',
        },
      },
    ];

    const writePort = makeFakeWritePort();
    const entityResolver = makeFakeEntityResolver(db);
    const localStore = new AppleLocalStore(sourceRecordRepo, entityResolver);
    const sink = new RepositoryConflictSink(
      new SyncConflictRepository(db as any)
    );
    const engine = new SyncEngine({ statusRepo, localStore, sink });
    const connector = new AppleSyncConnector(
      makeFakeBridge(events),
      writePort,
      undefined,
      new InMemoryAppleIdentMapStore()
    );

    const summary = await engine.run(connector);

    expect(summary.aborted).toBeNull();
    expect(summary.failed).toBe(0);
    expect(summary.conflicts).toBe(1);

    // --- AC5 assertions ---

    // Zero duplicate entities: exactly one MORE contact than before (the
    // brand-new one) -- never 2x for the resynced idents.
    expect(countContacts(db)).toBe(preContactCount + 1);

    // Every existing contact preserved (still current, same id).
    for (const s of seeded) {
      const row = db
        .prepare(`SELECT is_current FROM entities WHERE id = ?`)
        .get(s.contactId) as { is_current: number };
      expect(row.is_current).toBe(1);
    }

    // Local-only KG data intact: the engine never touches `entities`
    // properties for an already-known ident.
    for (const s of seeded) {
      const row = db
        .prepare(`SELECT properties FROM entities WHERE id = ?`)
        .get(s.contactId) as { properties: string };
      expect(JSON.parse(row.properties).custom_note).toBe('local-only-marker');
    }

    // Conflict surfaced, not silently merged: the local edit (Senior
    // Engineer) is untouched by the engine, and an OPEN conflict is on file.
    const conflictedPayloadAfter = getSourceRecordPayload(
      db,
      conflicted.appleIdentifier
    );
    expect(conflictedPayloadAfter.job_title).toBe('Senior Engineer');
    const openConflicts = new SyncConflictRepository(db as any).listOpen({
      source: 'apple',
    });
    expect(openConflicts).toHaveLength(1);
    expect(openConflicts[0].ident).toBe(conflicted.appleIdentifier);

    // Write-back queue drains through the engine (AC3): reuse the SAME
    // connector the engine just ran (so its ident map already knows
    // `preserved.appleIdentifier`), call upload() directly the way
    // AppleContactsWriteBack now does, and assert echo suppression.
    await connector.upload(preserved.appleIdentifier, {
      ident: preserved.appleIdentifier,
      job_title: 'Principal Engineer',
    });
    const updateCall = writePort.calls.find(
      (c) => c.op === 'update' && c.id === preserved.appleIdentifier
    );
    expect(updateCall).toBeDefined();
    expect(updateCall!.options?.transactionAuthor).toBe('PersonalFLOW');

    // --- down() restores pre-cutover state ---
    await cutoverDown(db);

    for (const s of seeded) {
      expect(statusRepo.getOne('apple', s.appleIdentifier)).toBeUndefined();
    }
    const detectedChangesTableAfterDown = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='detected_changes'`
      )
      .get();
    expect(detectedChangesTableAfterDown).toBeDefined();
    // apple_sync_state was never touched by up() or down() (Q3 deviation).
    expect(
      (
        db.prepare(`SELECT COUNT(*) AS n FROM apple_sync_state`).get() as {
          n: number;
        }
      ).n
    ).toBe(4);
  });

  it('scales to ~5k legacy contacts without data loss or duplication', async () => {
    const COUNT = 5000;
    const seeded = seedLegacyFixture(db, COUNT);

    await cutoverUp(db);

    const statusRepo = new SyncStatusRepository(db as any);
    const statusRows = statusRepo.getBySource('apple');
    expect(statusRows).toHaveLength(COUNT);

    // Every migrated row is reconcile-ready (content_hash_remote NULL) and
    // carries a derived local hash -- no row lost, none duplicated (the
    // migration's ON CONFLICT upsert is keyed on the PK (source, ident)).
    for (const s of seeded) {
      const row = statusRepo.getOne('apple', s.appleIdentifier);
      expect(row).toBeDefined();
      expect(row!.content_hash_remote).toBeNull();
    }

    expect(countContacts(db)).toBe(COUNT);

    // Spot-check (test-debt review STRENGTHEN 8): the migration INLINES its
    // own copy of contentHash (migrations must be self-contained), so the
    // seeded content_hash_local must equal what the CANONICAL engine
    // contentHash computes for the same seeded source-record payload — any
    // behavioral drift between the two copies makes the first post-cutover
    // sync misread every contact as changed, and must fail right here.
    const spot = seeded[0];
    const spotRow = statusRepo.getOne('apple', spot.appleIdentifier)!;
    const spotPayload = getSourceRecordPayload(db, spot.appleIdentifier);
    expect(Object.keys(spotPayload).length).toBeGreaterThan(0); // record seeded
    expect(spotRow.content_hash_local).toBe(
      contentHash(spotPayload as Parameters<typeof contentHash>[0])
    );

    // Idempotent re-run: no growth in row count.
    await cutoverUp(db);
    expect(statusRepo.getBySource('apple')).toHaveLength(COUNT);
    expect(countContacts(db)).toBe(COUNT);
  }, 30_000);

  // ---------------------------------------------------------------------
  // Review-patch verification (Story 53.6 data-safety review): the tests
  // above hardcode ident coincidence (the mock bridge's `contact_id` always
  // equals the migrated legacy `apple_identifier`) and run the resync BEFORE
  // any write-back, so they cannot prove Patches A/B/C/E2. These four cases
  // close that gap by driving the REAL production wiring (the exported
  // `makeDefaultEntityResolver` and `composeAppleSyncEngine`, not a
  // re-implementation of their logic).
  // ---------------------------------------------------------------------

  it('Patch A: clears a stale persisted engine token at the cutover go-live boundary so the first run is a full DropEverything resync', async () => {
    // Post-cutover-boundary: every migration (incl. Story 54.0's source
    // column and its sync_cursors store) has already run by the time the
    // engine composes.
    await upSourceOnContactSourceRecords(db);
    const settings = makeFakeSettingsPort();
    // Story 54.0 AC8: the engine's persisted cursor now lives in
    // `sync_cursors`, not a settings key — simulate a pre-cutover dark-launch
    // run that already carried a live cursor into that table.
    const cursorStore = new SyncCursorStore(db as any);
    cursorStore.save('apple', 'stale-dark-launch-token');

    const seenTokens: Array<string | undefined> = [];
    const bridge: AppleChangeHistoryBridge = {
      async getChanges(token?: string) {
        seenTokens.push(token);
        return { events: [], new_token: 'fresh-token-1' };
      },
      on() {
        return this;
      },
      off() {
        return this;
      },
    } as AppleChangeHistoryBridge;

    const composition = await composeAppleSyncEngine({
      db: makeDbAccess(db),
      bridge,
      writePort: makeFakeWritePort(),
      settings,
      entityService: makeFakeEntityServiceForResolver(db),
      checkMacContactsConsent: allowConsent,
    });

    // The stale token was cleared BEFORE being seeded into the connector,
    // and the one-time cutover-resync flag is now recorded.
    expect(cursorStore.load('apple')).toBeNull();
    const flag = await settings.getSetting(APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY);
    expect(flag.data).toBe(true);

    await composition.engine.run(composition.connector);

    // The connector's first listChanges() call passed NO token -- a clean
    // empty-token resync, never the stale dark-launch cursor.
    expect(seenTokens).toEqual([undefined]);
  });

  it('Patch A: does not repeat the forced clear on a later composition once the cutover-resync flag is set', async () => {
    // Post-cutover-boundary: every migration (incl. Story 54.0's source
    // column and its sync_cursors store) has already run by the time the
    // engine composes.
    await upSourceOnContactSourceRecords(db);
    const settings = makeFakeSettingsPort({
      [APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY]: true, // already cut over once
    });
    // A genuinely persisted cursor from a completed post-cutover run.
    new SyncCursorStore(db as any).save('apple', 'stale-dark-launch-token');
    const seenTokens: Array<string | undefined> = [];
    const bridge: AppleChangeHistoryBridge = {
      async getChanges(token?: string) {
        seenTokens.push(token);
        return { events: [], new_token: 'fresh-token-2' };
      },
      on() {
        return this;
      },
      off() {
        return this;
      },
    } as AppleChangeHistoryBridge;

    const composition = await composeAppleSyncEngine({
      db: makeDbAccess(db),
      bridge,
      writePort: makeFakeWritePort(),
      settings,
      entityService: makeFakeEntityServiceForResolver(db),
      checkMacContactsConsent: allowConsent,
    });

    // The gate already fired once -- a genuinely persisted token from a
    // completed post-cutover run must NOT be wiped on every restart.
    await composition.engine.run(composition.connector);
    expect(seenTokens).toEqual(['stale-dark-launch-token']);
  });

  it('Patch B: a per-container resync ident that differs from the migrated legacy ident resolves to the SAME pre-existing entity (no duplicate)', async () => {
    const contactId = randomUUID();
    const legacyIdent = 'apple-legacy-cross-container-1';
    insertContact(db, contactId, {
      first_name: 'Katherine',
      last_name: 'Johnson',
      company: 'NASA',
      job_title: 'Mathematician',
    });
    insertAppleSyncState(db, contactId, legacyIdent);

    await cutoverUp(db);
    await upSourceOnContactSourceRecords(db);
    const preCount = countContacts(db);

    const sourceRecordRepo = new ContactSourceRecordRepository(db as any);
    const statusRepo = new SyncStatusRepository(db as any);
    const entityResolver = makeDefaultEntityResolver(
      sourceRecordRepo,
      makeFakeEntityServiceForResolver(db)
    );
    const localStore = new AppleLocalStore(sourceRecordRepo, entityResolver);
    const sink = new RepositoryConflictSink(
      new SyncConflictRepository(db as any)
    );
    const engine = new SyncEngine({ statusRepo, localStore, sink });

    // The live per-container bridge reports a DIFFERENT ident for the SAME
    // person (a cross-container linked card -- Story 53.6 Dev Notes Q2).
    const newIdent = 'apple-percontainer-katherine-1';
    const events: AppleChangeHistoryEvent[] = [
      {
        type: 'dropEverything',
        contact_id: null,
        contact: null,
        container_id: null,
      },
      {
        type: 'add',
        contact_id: newIdent,
        container_id: null,
        contact: {
          id: newIdent,
          first_name: 'Katherine',
          last_name: 'Johnson',
          organization: 'NASA',
          job_title: 'Mathematician',
        },
      },
    ];
    const connector = new AppleSyncConnector(
      makeFakeBridge(events),
      makeFakeWritePort(),
      undefined,
      new InMemoryAppleIdentMapStore()
    );

    await engine.run(connector);

    // No duplicate KG entity was minted for the divergent ident.
    expect(countContacts(db)).toBe(preCount);

    // The new ident's source record resolves to the SAME original entity.
    const newRecord = sourceRecordRepo.getByConnectorRemoteId(
      'apple',
      newIdent
    );
    expect(newRecord).not.toBeNull();
    expect(newRecord!.entityId).toBe(contactId);
  });

  it('Patch C: a write-back drained BEFORE the first resync updates (not creates) the existing Apple contact', async () => {
    const contactId = randomUUID();
    const legacyIdent = 'apple-legacy-writeback-first-1';
    insertContact(db, contactId, {
      first_name: 'Ada',
      last_name: 'Lovelace',
    });
    insertAppleSyncState(db, contactId, legacyIdent);

    await cutoverUp(db);
    await upSourceOnContactSourceRecords(db);

    const writePort = makeFakeWritePort();
    const composition = await composeAppleSyncEngine({
      db: makeDbAccess(db),
      bridge: makeFakeBridge([]), // never drained in this test
      writePort,
      settings: makeFakeSettingsPort(WRITE_BACK_ON),
      entityService: makeFakeEntityServiceForResolver(db),
      checkMacContactsConsent: allowConsent,
    });

    // A queued write-back drains through the connector BEFORE any
    // engine.run() ever executes -- exactly what `AppleContactsWriteBack`
    // does when a user edits a contact right after cutover.
    await composition.connector.upload(legacyIdent, {
      ident: legacyIdent,
      job_title: 'Principal Engineer',
    });

    expect(writePort.calls).toHaveLength(1);
    expect(writePort.calls[0].op).toBe('update');
    expect(writePort.calls[0].id).toBe(legacyIdent);
  });

  it('Patch E2: a locally-deleted-but-remote-present contact is NOT resurrected as a duplicate entity on the first resync', async () => {
    const contactId = randomUUID();
    const deletedIdent = 'apple-legacy-deleted-1';
    insertContact(db, contactId, {
      first_name: 'Grace',
      last_name: 'Hopper',
    });
    db.prepare(`UPDATE entities SET is_current = 0 WHERE id = ?`).run(
      contactId
    );
    insertAppleSyncState(db, contactId, deletedIdent);

    await cutoverUp(db);
    await upSourceOnContactSourceRecords(db);

    const sourceRecordRepo = new ContactSourceRecordRepository(db as any);
    // Patch E2: a tombstoned source record was seeded pointing at the SAME
    // entity (not just a tombstoned sync_status row).
    const seededRecord = sourceRecordRepo.getByConnectorRemoteId(
      'apple',
      deletedIdent
    );
    expect(seededRecord).not.toBeNull();
    expect(seededRecord!.entityId).toBe(contactId);

    const totalEntitiesBefore = (
      db.prepare(`SELECT COUNT(*) AS n FROM entities`).get() as { n: number }
    ).n;

    const statusRepo = new SyncStatusRepository(db as any);
    const entityResolver = makeDefaultEntityResolver(
      sourceRecordRepo,
      makeFakeEntityServiceForResolver(db)
    );
    const localStore = new AppleLocalStore(sourceRecordRepo, entityResolver);
    const sink = new RepositoryConflictSink(
      new SyncConflictRepository(db as any)
    );
    const engine = new SyncEngine({ statusRepo, localStore, sink });

    // Remote still reports this contact as present (the "remote-present"
    // half of the scenario): the first DropEverything resync sees an "add"
    // event for the SAME ident the migration tombstoned.
    const events: AppleChangeHistoryEvent[] = [
      {
        type: 'dropEverything',
        contact_id: null,
        contact: null,
        container_id: null,
      },
      {
        type: 'add',
        contact_id: deletedIdent,
        container_id: null,
        contact: {
          id: deletedIdent,
          first_name: 'Grace',
          last_name: 'Hopper',
        },
      },
    ];
    const connector = new AppleSyncConnector(
      makeFakeBridge(events),
      makeFakeWritePort(),
      undefined,
      new InMemoryAppleIdentMapStore()
    );

    await engine.run(connector);

    // No NEW entity minted for the deleted contact's remote-present ident.
    const totalEntitiesAfter = (
      db.prepare(`SELECT COUNT(*) AS n FROM entities`).get() as { n: number }
    ).n;
    expect(totalEntitiesAfter).toBe(totalEntitiesBefore);

    // The re-bound source record still points at the ORIGINAL entity --
    // never forked to a new one.
    const reboundRecord = sourceRecordRepo.getByConnectorRemoteId(
      'apple',
      deletedIdent
    );
    expect(reboundRecord!.entityId).toBe(contactId);
  });

  it('Patch E3: a unified card with TWO apple_sync_state rows on one contact_id migrates to exactly ONE sync_status row / source record (canonical ident)', async () => {
    const contactId = randomUUID();
    insertContact(db, contactId, {
      first_name: 'Two',
      last_name: 'Rows',
    });
    // Two apple_sync_state rows, same contact_id, different idents -- a
    // historical double-import of one unified card.
    insertAppleSyncState(db, contactId, 'apple-two-row-ident-a');
    insertAppleSyncState(db, contactId, 'apple-two-row-ident-b');

    await cutoverUp(db);
    await upSourceOnContactSourceRecords(db);

    const statusRepo = new SyncStatusRepository(db as any);
    const rowA = statusRepo.getOne('apple', 'apple-two-row-ident-a');
    const rowB = statusRepo.getOne('apple', 'apple-two-row-ident-b');
    // Exactly ONE of the two idents was migrated (the canonical one) -- never
    // both, which would double-count health/conflict readouts for one CRM
    // contact.
    const migratedCount = [rowA, rowB].filter(Boolean).length;
    expect(migratedCount).toBe(1);

    const sourceRecordRepo = new ContactSourceRecordRepository(db as any);
    const recordsForContact = sourceRecordRepo.getByEntity(contactId);
    const appleRecords = recordsForContact.filter(
      (r) => r.connector === 'apple'
    );
    expect(appleRecords).toHaveLength(1);
  });

  it('Patch H: down() removes ONLY the sync_status rows THIS migration created, never a pre-existing 53.5 dark-launch row for a different ident', async () => {
    const contactId = randomUUID();
    const legacyIdent = 'apple-legacy-down-fidelity-1';
    insertContact(db, contactId, {
      first_name: 'Ada',
      last_name: 'Lovelace',
    });
    insertAppleSyncState(db, contactId, legacyIdent);

    // Simulate a pre-existing 53.5 dark-launch row this migration did NOT
    // create -- a different (source, ident) pair already present in
    // sync_status before up() runs.
    const darkLaunchIdent = 'apple-dark-launch-preexisting-1';
    db.prepare(
      `INSERT INTO sync_status
         (source, ident, remote_ref, remote_version, local_version,
          content_hash_remote, content_hash_local, tombstoned_at, updated_at)
       VALUES ('apple', ?, ?, 'v1', 'v1', 'h1', 'h1', NULL, CURRENT_TIMESTAMP)`
    ).run(darkLaunchIdent, `apple:${darkLaunchIdent}`);

    await cutoverUp(db);

    const statusRepo = new SyncStatusRepository(db as any);
    expect(statusRepo.getOne('apple', legacyIdent)).toBeDefined();
    expect(statusRepo.getOne('apple', darkLaunchIdent)).toBeDefined();

    await cutoverDown(db);

    // down() removed the row THIS migration created...
    expect(statusRepo.getOne('apple', legacyIdent)).toBeUndefined();
    // ...but left the pre-existing dark-launch row untouched.
    expect(statusRepo.getOne('apple', darkLaunchIdent)).toBeDefined();
  });
});
