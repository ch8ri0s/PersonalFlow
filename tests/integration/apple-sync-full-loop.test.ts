// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration Test — Story 53.7 Task 6 (AC6): echo-free full-loop proof.
 *
 * Drives the REAL production wiring end to end against real SQLite (node-db
 * project, sequential, real better-sqlite3 — same setup discipline as
 * `apple-sync-cutover.test.ts`): the exported `composeAppleSyncEngine` /
 * `runAppleSyncOnce` composition root (real `SyncEngine`, real
 * `SyncStatusRepository` / `SyncConflictRepository` / `AppleLocalStore` /
 * `PolicyDrivenConflictSink`), plus the `AppleWriteBackTap` that projects a KG
 * contact edit onto the Apple connector's LOCAL side exactly as production
 * does. No mock-echo assertions — every assertion reads an actual value off a
 * real seam (engine summary, sync_status row, sync_conflicts row, the write
 * port's captured calls).
 *
 * Three scenarios:
 *   A. KG edit → Apple, no echo. A per-field KG edit lands in the local store,
 *      the engine uploads it exactly once tagged `transactionAuthor
 *      'PersonalFLOW'`, and — because the real echo suppression is Swift-side
 *      (`excludedTransactionAuthors: ["PersonalFLOW"]`, see
 *      `AppleSyncConnector.ts` module doc lines 37-39) so PersonalFLOW's own
 *      write never re-surfaces as a change event — a subsequent run with no new
 *      events is a full no-op (0 applied / 0 conflicts / 0 uploads / converged).
 *   B. Cosmetic remote rewrite (whitespace/case only; the normalized content
 *      hash is unchanged — the ping-pong killer, contentHash.ts) → 0 writes,
 *      0 uploads, no conflict.
 *   C. Real two-sided divergence (KG edit via the tap AND a differing remote
 *      event for the same ident) → decision CONFLICT, an OPEN sync_conflicts
 *      row, no silent overwrite, and — under the default `review` policy —
 *      neither side changed by the engine.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { randomUUID } from 'node:crypto';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { KG_SCHEMA } from '../setup/testSchema';

import { up as upContactSourceRecords } from '../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import { up as upSyncStatus } from '../../src/database/migrations/20260712000000-sync-status';
import { up as upSyncConflicts } from '../../src/database/migrations/20260713000000-sync-conflicts';
import { up as upSyncCursors } from '../../src/database/migrations/20260920010000-add-sync-cursors';
import { up as upQuarantine } from '../../src/database/migrations/20260719000000-add-sync-status-quarantine';

import { ContactSourceRecordRepository } from '../../src/repositories/ContactSourceRecordRepository';
import { SyncStatusRepository } from '../../src/services/kg/sync/SyncStatusRepository';
import { SyncConflictRepository } from '../../src/services/kg/sync/SyncConflictRepository';
import { contentHash } from '../../src/services/kg/sync/contentHash';
import type { RawRecord } from '../../src/services/kg/sync/SyncConnector.types';
import {
  AppleLocalStore,
  APPLE_SOURCE_CONNECTOR,
} from '../../src/plugins/apple-contacts/sync/AppleLocalStore';
import {
  AppleWriteBackTap,
  type AppleWriteBackTapDeps,
} from '../../src/plugins/apple-contacts/sync/AppleWriteBackTap';
import {
  composeAppleSyncEngine,
  makeDefaultEntityResolver,
  runAppleSyncOnce,
} from '../../src/plugins/apple-contacts/sync/composeAppleSyncEngine';
import { PERSONALFLOW_TRANSACTION_AUTHOR } from '../../src/plugins/apple-contacts/sync/AppleSyncConnector';
import type { AppleSyncTokenSettingsPort } from '../../src/plugins/apple-contacts/sync/AppleSyncTokenStore';
import type {
  AppleChangeHistoryBridge,
  AppleChangeHistoryEvent,
  AppleChangeHistoryFetchResult,
} from '../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types';
import type { IDatabaseAccess } from '../../src/types/IDatabaseAccess';
import type { EntityService } from '../../src/services/kg/EntityService.types';
import type { ConsentDecision } from '../../src/plugins/apple-contacts/services/appleConsentGate';
import type { PluginEntityChange } from '../../src/plugins/core/types';

type DatabaseInstance = BetterSqlite3.Database;

/** Adapts a raw better-sqlite3 handle to `IDatabaseAccess` (identical to the
 * cutover test's helper) so the REAL `composeAppleSyncEngine` and the sync
 * repositories run against this file's `better-sqlite3` test database. */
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

/** DW-160: the engine's upload-side write gate refuses unless write-back is
 * on AND consent allows. These scenarios assert real Apple writes (and
 * "zero writes" holds), so both are granted to keep those proofs non-vacuous. */
const WRITE_BACK_ON = { 'macContacts.writeBackEnabled': true };
const allowConsent = async (): Promise<ConsentDecision> => 'allow';

/** In-memory Map-backed `AppleSyncTokenSettingsPort` fake — an unset
 * `macContacts.conflictResolutionPolicy` makes the real composition default to
 * the `review` policy (Scenario C). */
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

/** Minimal fake `EntityService` — only `createEntity` is reachable, and only
 * for a brand-new ident (never exercised here, since every ident is
 * pre-seeded). Inserts a real row so any accidental provisioning is visible. */
function makeFakeEntityService(db: DatabaseInstance): EntityService {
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

/** Records every write-port call so the test can assert echo-suppression
 * (`transactionAuthor`) and exact upload counts without a native bridge. */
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

/** Scripted single-shot `getChanges()` (native-module-free). Ignores the
 * token — every run sees the same scripted batch, which is exactly what
 * Scenario A relies on to model "the echo never appears" (empty batch). */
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

async function createTestDatabase(): Promise<DatabaseInstance> {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(KG_SCHEMA);
  await upContactSourceRecords(db);
  await upSourceOnContactSourceRecords(db);
  await upSyncStatus(db);
  await upSyncConflicts(db);
  await upQuarantine(db); // the NEW Story 53.7 AC5 quarantine columns
  await upSyncCursors(db);
  return db;
}

const OBSERVED_AT = 1_700_000_000_000; // fixed — never a wall clock

/** The connector's `RawRecord` payload shape (mirrors
 * `AppleSyncConnector.appleContactToRawRecord`) so a locally-seeded payload
 * and a connector-translated remote event hash against the same baseline. */
function applePayload(
  ident: string,
  overrides: Partial<Record<string, unknown>> = {}
): RawRecord {
  return {
    ident,
    container_id: null,
    container_identifier: ident,
    first_name: 'Ada',
    last_name: 'Lovelace',
    middle_name: null,
    organization: 'Analytical Engines Inc',
    job_title: 'Engineer',
    department: null,
    note: null,
    birthday: null,
    methods: [],
    addresses: [],
    ...overrides,
  };
}

interface SeededContact {
  contactId: string;
  ident: string;
  payload: RawRecord;
  hash: string;
}

/** Seed a KG contact + linked `apple` source record + a CONVERGED sync_status
 * base row (both sides' hashes/versions == contentHash(payload)). */
function seedConvergedContact(
  db: DatabaseInstance,
  dbAccess: IDatabaseAccess,
  overrides: Partial<Record<string, unknown>> = {}
): SeededContact {
  const contactId = randomUUID();
  const ident = `apple-${randomUUID()}`;
  const payload = applePayload(ident, overrides);
  const hash = contentHash(payload);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
     VALUES (?, 'Contact', ?, ?, 1, ?, ?)`
  ).run(
    contactId,
    `${payload.first_name} ${payload.last_name}`,
    JSON.stringify({
      first_name: payload.first_name,
      last_name: payload.last_name,
      company: payload.organization,
      job_title: payload.job_title,
    }),
    now,
    now
  );

  new ContactSourceRecordRepository(dbAccess).upsert(
    {
      entityId: contactId,
      connector: APPLE_SOURCE_CONNECTOR,
      source: APPLE_SOURCE_CONNECTOR,
      remoteId: ident,
      payload,
      provenance: { source: 'apple', method: 'seed-converged' },
      observedAt: OBSERVED_AT,
    },
    APPLE_SOURCE_CONNECTOR
  );

  new SyncStatusRepository(dbAccess).upsert({
    source: 'apple',
    ident,
    remote_ref: `apple:${ident}`,
    remote_version: hash,
    local_version: hash,
    content_hash_remote: hash,
    content_hash_local: hash,
    tombstoned_at: null,
  });

  return { contactId, ident, payload, hash };
}

/** The `contact_source_records` payload currently stored for an apple ident. */
function storedPayload(db: DatabaseInstance, ident: string): RawRecord {
  const row = db
    .prepare(
      `SELECT payload FROM contact_source_records WHERE connector = 'apple' AND remote_id = ?`
    )
    .get(ident) as { payload: string } | undefined;
  return (row ? JSON.parse(row.payload) : {}) as RawRecord;
}

/** Build an `AppleWriteBackTap` over the same DB (its own repo + local store,
 * exactly the shape production wires) plus a trigger-call counter. An optional
 * hydration port lets a scenario drive the emails/phones union path (F1). */
function makeTap(
  db: DatabaseInstance,
  dbAccess: IDatabaseAccess,
  contactHydration?: AppleWriteBackTapDeps['contactHydration']
) {
  const sourceRepo = new ContactSourceRecordRepository(dbAccess);
  const localStore = new AppleLocalStore(
    sourceRepo,
    makeDefaultEntityResolver(sourceRepo, makeFakeEntityService(db))
  );
  const trigger = { count: 0 };
  const deps: AppleWriteBackTapDeps = {
    sourceRecordRepo: sourceRepo,
    localStore,
    triggerSync: () => {
      trigger.count += 1;
    },
    contactHydration,
    // Consent gate (Side A guarantee, ported into the tap): production wires
    // `ctx.settingsService`; write-back only projects edits when
    // `macContacts.writeBackEnabled` is on. Grant it here so the full loop
    // exercises the real copy/union path.
    settingsService: {
      async getSetting(_key: string) {
        return { success: true, data: true };
      },
    },
  };
  return { tap: new AppleWriteBackTap(deps), trigger };
}

/** A fake hydration port returning the given KG emails/phones -- exercises the
 * REAL tap union + AppleLocalStore write + engine upload + connector
 * read→write shape translation without a real ContactRelationRepository. */
function fakeHydration(
  emails: Array<{ address: string; type: string }>,
  phones: Array<{ number: string; type: string }> = []
): AppleWriteBackTapDeps['contactHydration'] {
  return {
    async hydrateContact(entity: unknown) {
      return {
        success: true,
        data: {
          ...(entity as Record<string, unknown>),
          properties: {
            emails: emails.map((e, i) => ({
              id: `em-${i}`,
              address: e.address,
              is_primary: false,
              type: e.type,
            })),
            phones: phones.map((p, i) => ({
              id: `ph-${i}`,
              number: p.number,
              is_primary: false,
              type: p.type,
            })),
          },
        },
      };
    },
  } as unknown as AppleWriteBackTapDeps['contactHydration'];
}

/** A per-field KG-edit change the tap consumes (only `entity.properties` is read). */
function kgEdit(
  contactId: string,
  properties: Record<string, unknown>
): PluginEntityChange {
  return {
    operation: 'updated',
    entityId: contactId,
    entityType: 'Contact',
    entity: { properties } as unknown as PluginEntityChange['entity'],
  };
}

describe('Story 53.7 — Apple sync full loop (echo-free)', () => {
  let db: DatabaseInstance;
  let dbAccess: IDatabaseAccess;

  beforeEach(async () => {
    db = await createTestDatabase();
    dbAccess = makeDbAccess(db);
  });

  it('Scenario A: a KG edit copies to Apple exactly once (transactionAuthor PersonalFLOW), and the echo-free follow-up run is a full no-op', async () => {
    const seeded = seedConvergedContact(db, dbAccess);

    // --- Simulate the KG edit the way production does: the write-back tap
    // projects the per-field change onto the apple LOCAL side. ---
    const { tap, trigger } = makeTap(db, dbAccess);
    await tap.handleChange(
      kgEdit(seeded.contactId, { job_title: 'Principal Engineer' })
    );

    // The tap landed the edit in the local store and fired the sync trigger.
    expect(trigger.count).toBe(1);
    const editedPayload = storedPayload(db, seeded.ident);
    expect(editedPayload.job_title).toBe('Principal Engineer');
    const editedHash = contentHash(editedPayload);
    expect(editedHash).not.toBe(seeded.hash); // the edit genuinely changed content

    // --- Run the composed engine with a bridge that surfaces NO remote events
    // (the echo never appears — suppressed Swift-side). ---
    const writePort = makeFakeWritePort();
    const composition = await composeAppleSyncEngine({
      db: dbAccess,
      bridge: makeFakeBridge([]),
      writePort,
      settings: makeFakeSettingsPort(WRITE_BACK_ON),
      entityService: makeFakeEntityService(db),
      checkMacContactsConsent: allowConsent,
    });

    const first = await runAppleSyncOnce(composition);

    // The local edit was copied to Apple exactly once — no conflict, no failure.
    expect(first.aborted).toBeNull();
    expect(first.applied).toBe(1);
    expect(first.conflicts).toBe(0);
    expect(first.failed).toBe(0);

    // Exactly one upload for this ident; it carries the new field AND the
    // echo-suppression author tag at the write-port seam.
    const updates = writePort.calls.filter((c) => c.op === 'update');
    expect(updates).toHaveLength(1);
    expect(updates[0].id).toBe(seeded.ident);
    expect(updates[0].fields?.job_title).toBe('Principal Engineer');
    expect(updates[0].options?.transactionAuthor).toBe(
      PERSONALFLOW_TRANSACTION_AUTHOR
    );
    expect(PERSONALFLOW_TRANSACTION_AUTHOR).toBe('PersonalFLOW');

    // sync_status converged after the copy: both hashes == the edited content.
    const statusRepo = new SyncStatusRepository(dbAccess);
    const afterCopy = statusRepo.getOne('apple', seeded.ident);
    expect(afterCopy).toBeDefined();
    expect(afterCopy!.content_hash_local).toBe(editedHash);
    expect(afterCopy!.content_hash_remote).toBe(editedHash);
    expect(afterCopy!.tombstoned_at).toBeNull();

    // --- Echo modelled as absence: PersonalFLOW's own write carries
    // transactionAuthor 'PersonalFLOW', which the Swift fetch side excludes
    // (`excludedTransactionAuthors`, AppleSyncConnector.ts:37-39), so it never
    // returns as a change event. The equivalent proof: a second run with no
    // new events is a FULL no-op. ---
    const uploadsBeforeSecondRun = writePort.calls.length;
    const second = await runAppleSyncOnce(composition);

    expect(second.aborted).toBeNull();
    expect(second.applied).toBe(0);
    expect(second.conflicts).toBe(0);
    expect(second.failed).toBe(0);
    expect(writePort.calls).toHaveLength(uploadsBeforeSecondRun); // zero new uploads

    // Still converged — no divergence introduced by the round trip.
    const afterSecond = statusRepo.getOne('apple', seeded.ident);
    expect(afterSecond!.content_hash_local).toBe(editedHash);
    expect(afterSecond!.content_hash_remote).toBe(editedHash);
    expect(
      new SyncConflictRepository(dbAccess).listOpen({ source: 'apple' })
    ).toHaveLength(0);
  });

  it('Scenario B: a cosmetic-only remote rewrite (same normalized content hash) applies no writes, no uploads, and raises no conflict', async () => {
    const seeded = seedConvergedContact(db, dbAccess);

    // A genuinely-cosmetic variant: whitespace + case only. contentHash.ts
    // trims + lowercases, so the normalized hash is UNCHANGED. This assertion
    // guards the "genuinely cosmetic" invariant at the hashing seam.
    const cosmetic = {
      ...seeded.payload,
      job_title: '  ENGINEER  ',
      organization: 'ANALYTICAL ENGINES INC',
    } as RawRecord;
    expect(contentHash(cosmetic)).toBe(seeded.hash);
    expect(cosmetic.job_title).not.toBe(seeded.payload.job_title); // textually different

    const events: AppleChangeHistoryEvent[] = [
      {
        type: 'update',
        contact_id: seeded.ident,
        container_id: null,
        contact: {
          id: seeded.ident,
          first_name: 'Ada',
          last_name: 'Lovelace',
          middle_name: null,
          organization: 'ANALYTICAL ENGINES INC',
          job_title: '  ENGINEER  ',
          department: null,
          note: null,
          birthday: null,
          methods: [],
          addresses: [],
        },
      },
    ];

    const writePort = makeFakeWritePort();
    const composition = await composeAppleSyncEngine({
      db: dbAccess,
      bridge: makeFakeBridge(events),
      writePort,
      settings: makeFakeSettingsPort(WRITE_BACK_ON),
      entityService: makeFakeEntityService(db),
      checkMacContactsConsent: allowConsent,
    });

    const summary = await runAppleSyncOnce(composition);

    // The ping-pong killer: a cosmetic rewrite is a no-op. A REAL content
    // change here would decide COPY_REMOTE_TO_LOCAL (applied 1) — so
    // applied 0 / skipped 1 is exactly what proves the hash was unchanged.
    expect(summary.aborted).toBeNull();
    expect(summary.applied).toBe(0);
    expect(summary.skipped).toBe(1);
    expect(summary.conflicts).toBe(0);
    expect(summary.failed).toBe(0);
    expect(writePort.calls).toHaveLength(0);
    expect(
      new SyncConflictRepository(dbAccess).listOpen({ source: 'apple' })
    ).toHaveLength(0);

    // The stored local payload was never rewritten by the cosmetic remote.
    expect(storedPayload(db, seeded.ident).job_title).toBe('Engineer');
  });

  it('Scenario C: a real two-sided divergence records an open conflict under the review policy without overwriting either side', async () => {
    const seeded = seedConvergedContact(db, dbAccess);

    // Local edit via the tap: job_title -> 'Senior Engineer'.
    const { tap } = makeTap(db, dbAccess);
    await tap.handleChange(
      kgEdit(seeded.contactId, { job_title: 'Senior Engineer' })
    );
    expect(storedPayload(db, seeded.ident).job_title).toBe('Senior Engineer');

    // Remote reports a DIFFERENT job_title for the same ident — both sides
    // changed, divergent content.
    const events: AppleChangeHistoryEvent[] = [
      {
        type: 'update',
        contact_id: seeded.ident,
        container_id: null,
        contact: {
          id: seeded.ident,
          first_name: 'Ada',
          last_name: 'Lovelace',
          middle_name: null,
          organization: 'Analytical Engines Inc',
          job_title: 'Engineering Manager',
          department: null,
          note: null,
          birthday: null,
          methods: [],
          addresses: [],
        },
      },
    ];

    const writePort = makeFakeWritePort();
    const composition = await composeAppleSyncEngine({
      db: dbAccess,
      bridge: makeFakeBridge(events),
      writePort,
      // No policy setting -> default 'review' (holds both sides open).
      settings: makeFakeSettingsPort(WRITE_BACK_ON),
      entityService: makeFakeEntityService(db),
      checkMacContactsConsent: allowConsent,
    });

    const summary = await runAppleSyncOnce(composition);

    // Decision CONFLICT — surfaced, not silently merged.
    expect(summary.aborted).toBeNull();
    expect(summary.conflicts).toBe(1);
    expect(summary.applied).toBe(0);
    expect(summary.failed).toBe(0);

    // An OPEN conflict row exists for this ident.
    const openConflicts = new SyncConflictRepository(dbAccess).listOpen({
      source: 'apple',
    });
    expect(openConflicts).toHaveLength(1);
    expect(openConflicts[0].ident).toBe(seeded.ident);
    expect(openConflicts[0].status).toBe('open');

    // No silent overwrite: the user's local edit survives untouched...
    expect(storedPayload(db, seeded.ident).job_title).toBe('Senior Engineer');
    // ...and the remote was never written (no upload to Apple).
    expect(writePort.calls).toHaveLength(0);

    // Neither side advanced the base snapshot (review holds; engine didn't
    // upsert on CONFLICT) — the base still carries the pre-divergence hash.
    const status = new SyncStatusRepository(dbAccess).getOne(
      'apple',
      seeded.ident
    );
    expect(status!.content_hash_local).toBe(seeded.hash);
    expect(status!.content_hash_remote).toBe(seeded.hash);
  });

  it('Scenario D: a KG email add unions into the payload and the engine uploads it exactly once, preserving the Apple-only email (F1/F2)', async () => {
    // Seed a converged contact whose Apple card already has ONE email that KG
    // does not know about (the Apple-only entry the union must preserve).
    const seeded = seedConvergedContact(db, dbAccess, {
      methods: [
        {
          method_type: 'email',
          subtype: 'work',
          value: 'apple.only@work.test',
          is_primary: false,
        },
      ],
    });

    // The KG edit adds a NEW email via the hydration port (no scalar change).
    const { tap, trigger } = makeTap(
      db,
      dbAccess,
      fakeHydration([{ address: 'from.kg@home.test', type: 'home' }])
    );
    await tap.handleChange(kgEdit(seeded.contactId, {}));

    // The tap unioned the KG email into the stored payload's `methods`,
    // preserving the Apple-only entry byte-for-byte, and fired the trigger.
    expect(trigger.count).toBe(1);
    const editedMethods = storedPayload(db, seeded.ident).methods as Array<
      Record<string, unknown>
    >;
    expect(editedMethods).toEqual([
      {
        method_type: 'email',
        subtype: 'work',
        value: 'apple.only@work.test',
        is_primary: false,
      },
      {
        method_type: 'email',
        subtype: 'home',
        value: 'from.kg@home.test',
        is_primary: false,
      },
    ]);
    expect(contentHash(storedPayload(db, seeded.ident))).not.toBe(seeded.hash);

    // Run the engine: the local methods change copies to Apple exactly once.
    const writePort = makeFakeWritePort();
    const composition = await composeAppleSyncEngine({
      db: dbAccess,
      bridge: makeFakeBridge([]),
      writePort,
      settings: makeFakeSettingsPort(WRITE_BACK_ON),
      entityService: makeFakeEntityService(db),
      checkMacContactsConsent: allowConsent,
    });

    const summary = await runAppleSyncOnce(composition);
    expect(summary.aborted).toBeNull();
    expect(summary.applied).toBe(1);
    expect(summary.conflicts).toBe(0);
    expect(summary.failed).toBe(0);

    // Exactly one upload, whose WRITE-shape `emails` array carries BOTH the
    // Apple-only entry AND the KG addition (READ `methods` → WRITE
    // `{label,value}` translated by the connector, echo-tagged PersonalFLOW).
    const updates = writePort.calls.filter((c) => c.op === 'update');
    expect(updates).toHaveLength(1);
    expect(updates[0].id).toBe(seeded.ident);
    expect(updates[0].fields?.emails).toEqual([
      { label: 'work', value: 'apple.only@work.test' },
      { label: 'home', value: 'from.kg@home.test' },
    ]);
    expect(updates[0].options?.transactionAuthor).toBe(
      PERSONALFLOW_TRANSACTION_AUTHOR
    );

    // Converged after the copy; no conflict raised.
    const status = new SyncStatusRepository(dbAccess).getOne(
      'apple',
      seeded.ident
    );
    const editedHash = contentHash(storedPayload(db, seeded.ident));
    expect(status!.content_hash_local).toBe(editedHash);
    expect(status!.content_hash_remote).toBe(editedHash);
    expect(
      new SyncConflictRepository(dbAccess).listOpen({ source: 'apple' })
    ).toHaveLength(0);
  });
});
