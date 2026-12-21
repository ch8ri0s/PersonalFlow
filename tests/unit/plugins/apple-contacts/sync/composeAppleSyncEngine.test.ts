/**
 * Story 53.5 Task 4 -- composition wiring tests.
 *
 * Proves `composeAppleSyncEngine`/`runAppleSyncOnce` build a genuinely
 * working engine+connector+local-store+sink+token-store stack end to end
 * (real in-memory sqlite for the three 52.x/53.x tables), and that
 * `wireChangeNotificationTrigger` connects the 53.4 bridge's wake-up ping to
 * the EXISTING auto-sync scheduler (Task 3.2). Story 53.6 flipped this
 * composition LIVE: `../index.ts#onLoad()` now calls
 * `composeAppleSyncEngine`/`runAppleSyncOnce` (the 53.5 "ships dark (AC8)"
 * note is history — see AppleContactsPlugin.test.ts for the onLoad wiring).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { EntityService } from '../../../../../src/services/kg/EntityService.types';
import { MockAppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge';
import type { AppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types';
import { AppleChangeHistoryTokenError } from '../../../../../src/plugins/apple-contacts/sync/AppleSyncConnector';
import { AppleContactsAutoSyncScheduler } from '../../../../../src/plugins/apple-contacts/services/AppleContactsAutoSyncScheduler';
import type { AppleContactWritePort } from '../../../../../src/plugins/apple-contacts/sync/AppleSyncConnector';
import type { AppleSyncTokenSettingsPort } from '../../../../../src/plugins/apple-contacts/sync/AppleSyncTokenStore';
import {
  APPLE_SOURCE_CONNECTOR,
  AppleLocalStore,
} from '../../../../../src/plugins/apple-contacts/sync/AppleLocalStore';
import {
  composeAppleSyncEngine,
  makeDefaultEntityResolver,
  runAppleSyncOnce,
  wireChangeNotificationTrigger,
} from '../../../../../src/plugins/apple-contacts/sync/composeAppleSyncEngine';
import { ContactSourceRecordRepository } from '../../../../../src/repositories/ContactSourceRecordRepository';
import { RepositoryConflictSink } from '../../../../../src/services/kg/sync/RepositoryConflictSink';
import { PolicyDrivenConflictSink } from '../../../../../src/services/kg/sync/PolicyDrivenConflictSink';
import { up as upContactSourceRecords } from '../../../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';
import { up as upSyncStatus } from '../../../../../src/database/migrations/20260712000000-sync-status';
import { up as upSyncStatusQuarantine } from '../../../../../src/database/migrations/20260719000000-add-sync-status-quarantine';
import { up as upSyncConflicts } from '../../../../../src/database/migrations/20260713000000-sync-conflicts';
import { up as upSyncCursors } from '../../../../../src/database/migrations/20260920010000-add-sync-cursors';
import type { ConsentDecision } from '../../../../../src/plugins/apple-contacts/services/appleConsentGate';

/** DW-160: the composition's consent dep. Suites that never upload pass the
 * allowing gate; write-back stays unset, so the write gate still refuses. */
const allowConsent = async (): Promise<ConsentDecision> => 'allow';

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

function makeWritePort(): AppleContactWritePort {
  return {
    async create() {
      return { id: 'apple-assigned' };
    },
    async update(id) {
      return { id };
    },
    async delete() {
      return true;
    },
  };
}

/** DW-160: a raw write port that records every call that reaches it. */
function makeRecordingWritePort(): AppleContactWritePort & {
  calls: Array<{ op: 'create' | 'update' | 'delete'; id?: string }>;
} {
  const calls: Array<{ op: 'create' | 'update' | 'delete'; id?: string }> = [];
  return {
    calls,
    async create() {
      calls.push({ op: 'create' });
      return { id: 'apple-assigned' };
    },
    async update(id) {
      calls.push({ op: 'update', id });
      return { id };
    },
    async delete(id) {
      calls.push({ op: 'delete', id });
      return true;
    },
  };
}

function makeFakeEntityService(rawDb: Database.Database): EntityService {
  let counter = 0;
  return {
    async createEntity(_type: unknown, _data: unknown) {
      counter += 1;
      const id = `entity-${counter}`;
      rawDb
        .prepare(
          "INSERT INTO entities (id, type, is_current) VALUES (?, 'Contact', 1)"
        )
        .run(id);
      return { success: true, data: { id } as any };
    },
  } as unknown as EntityService;
}

function makeFakeSettings(): AppleSyncTokenSettingsPort {
  const values = new Map<string, unknown>();
  return {
    async getSetting(key) {
      return { success: true, data: values.get(key) };
    },
    async setSetting(options) {
      values.set(options.key, options.value);
      return { success: true };
    },
  };
}

describe('composeAppleSyncEngine (Story 53.5 Task 4)', () => {
  let rawDb: Database.Database;
  let db: IDatabaseAccess;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    // `entities` is a minimal FK-target stub (the real table lives in the
    // monolithic KG core migration, too heavy for this unit fixture); the
    // three sync tables run the REAL migrations' up() so schema drift in
    // them fails here instead of silently diverging from production
    // (test-debt review STRENGTHEN #3, same pattern as
    // SyncConflictRepository.test.ts).
    rawDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1,
        properties TEXT
      );
    `);
    await upContactSourceRecords(rawDb);
    await upSourceOnContactSourceRecords(rawDb);
    await upSyncStatus(rawDb);
    await upSyncConflicts(rawDb);
    await upSyncCursors(rawDb);
    db = makeDbAccess(rawDb);
  });

  afterEach(() => {
    rawDb.close();
    vi.restoreAllMocks();
  });

  it('builds a working engine that syncs Apple contacts into the raw layer end to end', async () => {
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({
      type: 'add',
      contact_id: 'c1',
      container_id: 'container-1',
      contact: { first_name: 'Ann' },
    });

    const composition = await composeAppleSyncEngine({
      db,
      bridge,
      writePort: makeWritePort(),
      settings: makeFakeSettings(),
      entityService: makeFakeEntityService(rawDb),
      checkMacContactsConsent: allowConsent,
    });

    const summary = await runAppleSyncOnce(composition);

    expect(summary.applied).toBe(1);
    expect(summary.aborted).toBeNull();
    const row = rawDb
      .prepare("SELECT * FROM contact_source_records WHERE connector = 'apple'")
      .all() as any[];
    expect(row).toHaveLength(1);
    expect(JSON.parse(row[0].payload)).toMatchObject({
      container_id: 'container-1',
      container_identifier: 'c1',
    });
  });

  it('drainCreatedEntityIds returns the contacts the run provisioned, once (DW-282)', async () => {
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({
      type: 'add',
      contact_id: 'c1',
      contact: { first_name: 'Ann' },
    });
    bridge.change({
      type: 'add',
      contact_id: 'c2',
      contact: { first_name: 'Bo' },
    });

    const composition = await composeAppleSyncEngine({
      db,
      bridge,
      writePort: makeWritePort(),
      settings: makeFakeSettings(),
      entityService: makeFakeEntityService(rawDb),
      checkMacContactsConsent: allowConsent,
    });
    expect(composition.drainCreatedEntityIds()).toEqual([]);

    await runAppleSyncOnce(composition);

    const entityIds = (
      rawDb.prepare('SELECT id FROM entities ORDER BY id').all() as Array<{
        id: string;
      }>
    ).map((row) => row.id);
    expect(entityIds).toHaveLength(2);
    expect([...composition.drainCreatedEntityIds()].sort()).toEqual(entityIds);
    // Drained: a second call returns nothing until the next creation.
    expect(composition.drainCreatedEntityIds()).toEqual([]);
  });

  it('drainUpdatedEntityIds returns existing contacts a later run updated, never the created ones (DW-302)', async () => {
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({
      type: 'add',
      contact_id: 'c1',
      contact: { first_name: 'Ann' },
    });
    const composition = await composeAppleSyncEngine({
      db,
      bridge,
      writePort: makeWritePort(),
      settings: makeFakeSettings(),
      entityService: makeFakeEntityService(rawDb),
      checkMacContactsConsent: allowConsent,
    });

    await runAppleSyncOnce(composition);
    const created = composition.drainCreatedEntityIds();
    expect(created).toHaveLength(1);
    // A created contact is checked (and so re-keyed) — never re-keyed twice.
    expect(composition.drainUpdatedEntityIds()).toEqual([]);

    bridge.change({
      type: 'update',
      contact_id: 'c1',
      contact: {
        first_name: 'Ann',
        methods: [
          { method_type: 'email', value: 'ann@example.com', is_primary: true },
        ],
      },
    });
    const second = await runAppleSyncOnce(composition);
    expect(second.applied).toBe(1);

    expect(composition.drainCreatedEntityIds()).toEqual([]);
    expect(composition.drainUpdatedEntityIds()).toEqual(created);
    expect(composition.drainUpdatedEntityIds()).toEqual([]);
  });

  it('drainUpdatedEntityIds excludes created ids even when drained before drainCreatedEntityIds (DW-302)', async () => {
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({
      type: 'add',
      contact_id: 'c1',
      contact: { first_name: 'Ann' },
    });
    const composition = await composeAppleSyncEngine({
      db,
      bridge,
      writePort: makeWritePort(),
      settings: makeFakeSettings(),
      entityService: makeFakeEntityService(rawDb),
      checkMacContactsConsent: allowConsent,
    });

    await runAppleSyncOnce(composition);

    expect(composition.drainUpdatedEntityIds()).toEqual([]);
    expect(composition.drainCreatedEntityIds()).toHaveLength(1);
  });

  it('runAppleSyncOnce persists the token and advances the connector cursor after a clean run', async () => {
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({ type: 'add', contact_id: 'c1', contact: {} });
    bridge.finalToken('token-v1');
    const settings = makeFakeSettings();

    const composition = await composeAppleSyncEngine({
      db,
      bridge,
      writePort: makeWritePort(),
      settings,
      entityService: makeFakeEntityService(rawDb),
      checkMacContactsConsent: allowConsent,
    });

    await runAppleSyncOnce(composition);

    expect(composition.cursorStore.load(APPLE_SOURCE_CONNECTOR)).toBe(
      'token-v1'
    );
  });

  it('wires per-item status commits through db.withTransaction (SyncEngine AC8, hardening B5)', async () => {
    const txSpy = vi.spyOn(db, 'withTransaction');
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({ type: 'add', contact_id: 'c1', contact: {} });

    const composition = await composeAppleSyncEngine({
      db,
      bridge,
      writePort: makeWritePort(),
      settings: makeFakeSettings(),
      entityService: makeFakeEntityService(rawDb),
      checkMacContactsConsent: allowConsent,
    });
    const summary = await runAppleSyncOnce(composition);

    expect(summary.applied).toBe(1);
    // Without the composition wiring the engine's default pass-through
    // runner never touches db.withTransaction at all.
    expect(txSpy).toHaveBeenCalled();
  });

  it('clears the PERSISTED token on change-history expiry so a restart cannot replay the stale cursor (hardening B4)', async () => {
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({ type: 'add', contact_id: 'c1', contact: {} });
    bridge.finalToken('tok-1');

    const composition = await composeAppleSyncEngine({
      db,
      bridge,
      writePort: makeWritePort(),
      settings: makeFakeSettings(),
      entityService: makeFakeEntityService(rawDb),
      checkMacContactsConsent: allowConsent,
    });
    await runAppleSyncOnce(composition);
    expect(composition.cursorStore.load(APPLE_SOURCE_CONNECTOR)).toBe('tok-1');

    bridge.expireToken('change-history-expired');
    await expect(runAppleSyncOnce(composition)).rejects.toThrow(
      AppleChangeHistoryTokenError
    );

    // Pre-fix only the connector's in-memory cursor was cleared; the
    // persisted token survived and replayed one guaranteed-failing run
    // after a process restart.
    expect(composition.cursorStore.load(APPLE_SOURCE_CONNECTOR)).toBeNull();
  });

  it('a null-contact fetch miss fails the item, holds the token, and never tombstones the source record (hardening B3)', async () => {
    let call = 0;
    const stub = {
      async getChanges() {
        call += 1;
        if (call === 1) {
          return {
            events: [
              {
                type: 'dropEverything',
                contact_id: null,
                contact: null,
                container_id: null,
              },
              {
                type: 'add',
                contact_id: 'c1',
                contact: {
                  id: 'c1',
                  first_name: 'Ann',
                  methods: [],
                  addresses: [],
                },
                container_id: null,
              },
            ],
            new_token: 'tok-1',
          };
        }
        // Second run: the same contact's add/update arrives but the
        // Swift-side contact fetch transiently missed (contact: null).
        return {
          events: [
            {
              type: 'update',
              contact_id: 'c1',
              contact: null,
              container_id: null,
            },
          ],
          new_token: 'tok-2',
        };
      },
      on() {
        return stub;
      },
      off() {
        return stub;
      },
    };
    const bridge = stub as unknown as AppleChangeHistoryBridge;

    const composition = await composeAppleSyncEngine({
      db,
      bridge,
      writePort: makeWritePort(),
      settings: makeFakeSettings(),
      entityService: makeFakeEntityService(rawDb),
      checkMacContactsConsent: allowConsent,
    });

    const first = await runAppleSyncOnce(composition);
    expect(first.applied).toBe(1);
    expect(composition.cursorStore.load(APPLE_SOURCE_CONNECTOR)).toBe('tok-1');

    const second = await runAppleSyncOnce(composition);
    expect(second.failed).toBe(1);
    expect(second.applied).toBe(0);
    expect(second.failures[0]).toMatchObject({ ident: 'c1' });
    // Token NOT advanced -- the item redelivers and retries next run.
    expect(second.newToken).toBeUndefined();
    expect(composition.cursorStore.load(APPLE_SOURCE_CONNECTOR)).toBe('tok-1');
    // The live source record was NOT tombstoned (pre-fix it was).
    const rows = rawDb
      .prepare(
        "SELECT provenance FROM contact_source_records WHERE connector = 'apple'"
      )
      .all() as any[];
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0].provenance).deleted).toBeUndefined();
  });

  // Composition-root guard (test-debt review GAP 1, flipped for Story 53.7):
  // the per-source conflict-resolution policy is LIVE — composeAppleSyncEngine
  // wires PolicyDrivenConflictSink, so the macContacts.conflictResolutionPolicy
  // setting drives auto-resolution at sync time. This pin fails if a refactor
  // silently reverts to the plain repository sink (the pre-53.7 dead wiring).
  it('wires the PolicyDrivenConflictSink at the composition root (Story 53.7)', async () => {
    const composition = await composeAppleSyncEngine({
      db,
      bridge: new MockAppleChangeHistoryBridge(),
      writePort: makeWritePort(),
      settings: makeFakeSettings(),
      entityService: makeFakeEntityService(rawDb),
      checkMacContactsConsent: allowConsent,
    });

    // The engine keeps its sink private; bracket access pins the concrete
    // class without widening the production surface.
    const sink = (composition.engine as unknown as { sink: unknown }).sink;
    expect(sink).toBeInstanceOf(PolicyDrivenConflictSink);
  });

  // TODO(53.7): this wiring is live in onLoad, but the ping source is dead —
  // production never calls `AppleChangeHistoryBridge.enable()`, so the
  // native CNContactStoreDidChange watch never starts and 'changed' can
  // never fire outside tests. External Apple edits arrive only via the poll
  // interval until 53.7 enables the bridge (see the pin test in
  // AppleContactsPlugin.test.ts).
  it('wireChangeNotificationTrigger connects the bridge "changed" ping to scheduler.triggerSyncNow()', async () => {
    const bridge = new MockAppleChangeHistoryBridge();
    const scheduler = new AppleContactsAutoSyncScheduler({
      changeService: {
        detectChanges: async () => ({ success: true, data: { total: 0 } }),
      },
      settingsService: {
        getSetting: async () => ({ success: true, data: true }),
      },
      syncService: {
        getPermissionStatus: async () => ({
          success: true,
          data: { status: 'authorized' },
        }),
      },
    });
    await scheduler.start();
    const triggerSpy = vi.spyOn(scheduler, 'triggerSyncNow');

    const unwire = wireChangeNotificationTrigger(bridge, scheduler);
    bridge.simulateChangeNotification();

    expect(triggerSpy).toHaveBeenCalledTimes(1);

    unwire();
    bridge.simulateChangeNotification();
    expect(triggerSpy).toHaveBeenCalledTimes(1); // unwired -- no further calls

    scheduler.stop();
  });

  describe('natural-key entity resolver (Patch B)', () => {
    function entityIdsForAppleCards(): string[] {
      return (
        rawDb
          .prepare(
            "SELECT entity_id FROM contact_source_records WHERE connector = 'apple' ORDER BY remote_id"
          )
          .all() as Array<{ entity_id: string }>
      ).map((row) => row.entity_id);
    }

    it('does not collapse two same-name cards with different emails onto one entity', async () => {
      // Sequential uniqueness trap: the first Jane Doe is the only name
      // match when the second arrives, so a name fallback after a failed
      // email match would silently merge two different people.
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({
        type: 'add',
        contact_id: 'jane-acme',
        contact: {
          first_name: 'Jane',
          last_name: 'Doe',
          methods: [
            { method_type: 'email', value: 'jane@acme.com', is_primary: true },
          ],
        },
      });
      bridge.change({
        type: 'add',
        contact_id: 'jane-personal',
        contact: {
          first_name: 'Jane',
          last_name: 'Doe',
          methods: [
            {
              method_type: 'email',
              value: 'jane@personal.com',
              is_primary: true,
            },
          ],
        },
      });

      const composition = await composeAppleSyncEngine({
        db,
        bridge,
        writePort: makeWritePort(),
        settings: makeFakeSettings(),
        entityService: makeFakeEntityService(rawDb),
        checkMacContactsConsent: allowConsent,
      });
      const summary = await runAppleSyncOnce(composition);

      expect(summary.applied).toBe(2);
      const entityIds = entityIdsForAppleCards();
      expect(entityIds).toHaveLength(2);
      expect(new Set(entityIds).size).toBe(2);
    });

    it('still reuses the entity when a new ident carries the same email', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({
        type: 'add',
        contact_id: 'ada-legacy',
        contact: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          methods: [
            {
              method_type: 'email',
              value: 'ada@lovelace.test',
              is_primary: true,
            },
          ],
        },
      });

      const composition = await composeAppleSyncEngine({
        db,
        bridge,
        writePort: makeWritePort(),
        settings: makeFakeSettings(),
        entityService: makeFakeEntityService(rawDb),
        checkMacContactsConsent: allowConsent,
      });
      await runAppleSyncOnce(composition);

      bridge.change({
        type: 'add',
        contact_id: 'ada-per-container',
        contact: {
          first_name: 'Ada',
          last_name: 'Lovelace',
          methods: [
            {
              method_type: 'email',
              value: 'ada@lovelace.test',
              is_primary: true,
            },
          ],
        },
      });
      await runAppleSyncOnce(composition);

      const entityIds = entityIdsForAppleCards();
      expect(entityIds).toHaveLength(2);
      expect(new Set(entityIds).size).toBe(1);
    });

    it('still reuses a unique name match when neither card has an email', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({
        type: 'add',
        contact_id: 'katherine-legacy',
        contact: { first_name: 'Katherine', last_name: 'Johnson' },
      });

      const composition = await composeAppleSyncEngine({
        db,
        bridge,
        writePort: makeWritePort(),
        settings: makeFakeSettings(),
        entityService: makeFakeEntityService(rawDb),
        checkMacContactsConsent: allowConsent,
      });
      await runAppleSyncOnce(composition);

      bridge.change({
        type: 'add',
        contact_id: 'katherine-per-container',
        contact: { first_name: 'Katherine', last_name: 'Johnson' },
      });
      await runAppleSyncOnce(composition);

      const entityIds = entityIdsForAppleCards();
      expect(entityIds).toHaveLength(2);
      expect(new Set(entityIds).size).toBe(1);
    });
  });

  describe('cursor store wiring (Story 54.0 AC8)', () => {
    it('persists the cursor into sync_cursors under the apple source', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'c1', contact: {} });
      bridge.finalToken('token-v1');

      const composition = await composeAppleSyncEngine({
        db,
        bridge,
        writePort: makeWritePort(),
        settings: makeFakeSettings(),
        entityService: makeFakeEntityService(rawDb),
        checkMacContactsConsent: allowConsent,
      });
      await runAppleSyncOnce(composition);

      const row = rawDb
        .prepare(
          `SELECT source, token FROM sync_cursors WHERE source = 'apple'`
        )
        .get() as { source: string; token: string } | undefined;
      expect(row?.token).toBeDefined();
    });

    it('exposes a cursor store scoped to the apple source', async () => {
      const composition = await composeAppleSyncEngine({
        db,
        bridge: new MockAppleChangeHistoryBridge(),
        writePort: makeWritePort(),
        settings: makeFakeSettings(),
        entityService: makeFakeEntityService(rawDb),
        checkMacContactsConsent: allowConsent,
      });

      composition.cursorStore.save('apple', 'PROBE');
      expect(composition.cursorStore.load('apple')).toBe('PROBE');
      expect(composition.cursorStore.load('outlook:acct-a')).toBeNull();
    });
  });

  // DW-160 (FR32/FR33): the production composition wraps the write port in the
  // upload-side gate. With write-back off or consent not 'allow', the engine
  // pass keeps importing but never reaches the raw Apple port; once both
  // allow, the deferred local change is written exactly once.
  describe('upload-side write gate (DW-160)', () => {
    const WRITE_BACK_KEY = 'macContacts.writeBackEnabled';
    const LOCAL_IDENT = 'local-only-1';

    let settings: AppleSyncTokenSettingsPort;
    let entityService: EntityService;
    let writePort: ReturnType<typeof makeRecordingWritePort>;
    let consent: ConsentDecision;

    beforeEach(async () => {
      await upSyncStatusQuarantine(rawDb);
      settings = makeFakeSettings();
      entityService = makeFakeEntityService(rawDb);
      writePort = makeRecordingWritePort();
      consent = 'allow';
    });

    async function setWriteBack(value: boolean): Promise<void> {
      await settings.setSetting({
        key: WRITE_BACK_KEY,
        value,
        category: 'mac_contacts',
      });
    }

    /** A KG-side row on the apple source with no sync_status row yet --
     * the decision table seeds it remote (COPY_LOCAL_TO_REMOTE). */
    async function seedLocalOnlyRow(): Promise<void> {
      const repo = new ContactSourceRecordRepository(db);
      const store = new AppleLocalStore(
        repo,
        makeDefaultEntityResolver(repo, entityService)
      );
      await store.write({
        ident: LOCAL_IDENT,
        payload: { ident: LOCAL_IDENT, first_name: 'Lou', last_name: 'Local' },
      });
    }

    async function compose(bridge: MockAppleChangeHistoryBridge) {
      return composeAppleSyncEngine({
        db,
        bridge,
        writePort,
        settings,
        entityService,
        checkMacContactsConsent: async () => consent,
      });
    }

    function statusRow(ident: string): Record<string, unknown> | undefined {
      return rawDb
        .prepare(
          `SELECT * FROM sync_status WHERE source = 'apple' AND ident = ?`
        )
        .get(ident) as Record<string, unknown> | undefined;
    }

    /** Local-only row + a remote add, with the cursor scripted to 'tok-1'. */
    async function refusedRunFixture() {
      await seedLocalOnlyRow();
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({
        type: 'add',
        contact_id: 'remote-1',
        contact: { first_name: 'Rae', last_name: 'Remote' },
      });
      bridge.finalToken('tok-1');
      return { bridge, composition: await compose(bridge) };
    }

    it.each([
      ['write-back is unset (consent allow)', undefined, 'allow'],
      ['write-back is off (consent allow)', false, 'allow'],
      [
        'consent is withdrawn (write-back on)',
        true,
        'CONSENT_REQUIRED' as ConsentDecision,
      ],
      [
        'consent is unreadable (write-back on)',
        true,
        'CONSENT_UNAVAILABLE' as ConsentDecision,
      ],
    ] as const)(
      'when %s: zero Apple writes, remote add imported, local row deferred, cursor saved',
      async (_label, writeBack, decision) => {
        if (writeBack !== undefined) await setWriteBack(writeBack);
        consent = decision;
        const { composition } = await refusedRunFixture();

        const summary = await runAppleSyncOnce(composition);

        expect(writePort.calls).toEqual([]);
        expect(summary.deferred).toBe(1);
        expect(summary.failed).toBe(0);
        expect(summary.applied).toBe(1); // the remote add
        expect(
          rawDb
            .prepare(
              `SELECT remote_id FROM contact_source_records WHERE source = 'apple' ORDER BY remote_id`
            )
            .all()
        ).toEqual([{ remote_id: LOCAL_IDENT }, { remote_id: 'remote-1' }]);
        expect(statusRow(LOCAL_IDENT)).toBeUndefined();
        expect(statusRow('remote-1')).toBeDefined();
        expect(composition.cursorStore.load(APPLE_SOURCE_CONNECTOR)).toBe(
          'tok-1'
        );
      }
    );

    it('once write-back is on and consent allows, the deferred row is written exactly once and recorded', async () => {
      const { composition } = await refusedRunFixture();
      await runAppleSyncOnce(composition); // write-back unset: deferred
      expect(writePort.calls).toEqual([]);

      await setWriteBack(true);
      const allowed = await runAppleSyncOnce(composition);

      // Exactly one write. It is an update: the live apple source record makes
      // the ident known-on-Apple to the connector (Story 53.6 Patch C).
      expect(writePort.calls).toEqual([{ op: 'update', id: LOCAL_IDENT }]);
      expect(allowed.deferred).toBe(0);
      expect(allowed.failed).toBe(0);
      expect(statusRow(LOCAL_IDENT)).toMatchObject({
        remote_ref: `apple:${LOCAL_IDENT}`,
        tombstoned_at: null,
      });

      const settled = await runAppleSyncOnce(composition);
      expect(writePort.calls).toHaveLength(1); // never written twice
      expect(settled.deferred).toBe(0);
    });

    it('re-reads consent on every pass of the same composition (never captured at compose time)', async () => {
      await setWriteBack(true);
      consent = 'CONSENT_REQUIRED';
      const { composition } = await refusedRunFixture(); // composed ONCE

      const refused = await runAppleSyncOnce(composition);
      expect(writePort.calls).toEqual([]);
      expect(refused.deferred).toBe(1);

      consent = 'allow';
      const allowed = await runAppleSyncOnce(composition);

      expect(writePort.calls).toEqual([{ op: 'update', id: LOCAL_IDENT }]);
      expect(allowed.deferred).toBe(0);
    });

    it('a local delete is deferred while refused (base kept) and propagates once allowed', async () => {
      const bridge = new MockAppleChangeHistoryBridge();
      bridge.change({ type: 'add', contact_id: 'doomed', contact: {} });
      bridge.change({ type: 'add', contact_id: 'anchor', contact: {} });
      const composition = await compose(bridge);
      await runAppleSyncOnce(composition); // import both

      const repo = new ContactSourceRecordRepository(db);
      await new AppleLocalStore(
        repo,
        makeDefaultEntityResolver(repo, entityService)
      ).tombstone('doomed');

      const refused = await runAppleSyncOnce(composition);

      expect(writePort.calls).toEqual([]);
      expect(refused.deferred).toBe(1);
      expect(refused.failed).toBe(0);
      expect(statusRow('doomed')?.tombstoned_at).toBeNull();

      await setWriteBack(true);
      const allowed = await runAppleSyncOnce(composition);

      expect(writePort.calls).toEqual([{ op: 'delete', id: 'doomed' }]);
      expect(allowed.deferred).toBe(0);
      expect(statusRow('doomed')?.tombstoned_at).not.toBeNull();
    });

    it('repeated deferral never quarantines the row and never counts a failure', async () => {
      const { composition } = await refusedRunFixture();

      for (let run = 1; run <= 7; run += 1) {
        const summary = await runAppleSyncOnce(composition);
        expect(summary.deferred).toBe(1);
        expect(summary.failed).toBe(0);
        expect(summary.quarantinedNew).toBe(0);
        expect(summary.quarantinedSkipped).toBe(0);
      }

      expect(writePort.calls).toEqual([]);
      // No inert failure-counter row was ever created for the deferred ident.
      expect(statusRow(LOCAL_IDENT)).toBeUndefined();
      expect(
        rawDb
          .prepare(
            `SELECT COUNT(*) AS n FROM sync_status WHERE quarantined_at IS NOT NULL OR failure_count > 0`
          )
          .get()
      ).toEqual({ n: 0 });
    });
  });
});

describe('makeDefaultEntityResolver — Settings Import source record', () => {
  let rawDb: Database.Database;
  let db: IDatabaseAccess;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    rawDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1,
        properties TEXT
      );
    `);
    await upContactSourceRecords(rawDb);
    await upSourceOnContactSourceRecords(rawDb);
    db = makeDbAccess(rawDb);
  });

  afterEach(() => {
    rawDb.close();
    vi.restoreAllMocks();
  });

  it('reuses the imported entity for the same ident instead of minting a duplicate', async () => {
    rawDb
      .prepare(
        "INSERT INTO entities (id, type, is_current) VALUES ('imported-entity', 'Contact', 1)"
      )
      .run();
    const repo = new ContactSourceRecordRepository(db);
    repo.upsert(
      {
        entityId: 'imported-entity',
        connector: APPLE_SOURCE_CONNECTOR,
        source: APPLE_SOURCE_CONNECTOR,
        remoteId: 'apple-unified-1',
        payload: {
          ident: 'apple-unified-1',
          first_name: 'Ada',
          last_name: 'Lovelace',
          methods: [{ method_type: 'email', value: 'ada@example.com' }],
        },
        provenance: {
          source: APPLE_SOURCE_CONNECTOR,
          method: 'settings-import',
        },
        observedAt: Date.now(),
      },
      APPLE_SOURCE_CONNECTOR
    );

    const entityService = makeFakeEntityService(rawDb);
    const resolver = makeDefaultEntityResolver(repo, entityService);

    const id = await resolver.resolveEntityId('apple-unified-1', {
      ident: 'apple-unified-1',
      first_name: 'Ada',
      last_name: 'Lovelace',
      methods: [{ method_type: 'email', value: 'ada@example.com' }],
    });

    expect(id).toBe('imported-entity');
    expect(rawDb.prepare('SELECT COUNT(*) AS n FROM entities').get()).toEqual({
      n: 1,
    });
  });

  it('records only the entities it provisions, never a reused one (DW-282)', async () => {
    rawDb
      .prepare(
        "INSERT INTO entities (id, type, is_current) VALUES ('imported-entity', 'Contact', 1)"
      )
      .run();
    const repo = new ContactSourceRecordRepository(db);
    repo.upsert(
      {
        entityId: 'imported-entity',
        connector: APPLE_SOURCE_CONNECTOR,
        source: APPLE_SOURCE_CONNECTOR,
        remoteId: 'apple-unified-1',
        payload: { ident: 'apple-unified-1', first_name: 'Ada' },
        provenance: { source: APPLE_SOURCE_CONNECTOR },
        observedAt: Date.now(),
      },
      APPLE_SOURCE_CONNECTOR
    );
    const created = new Set<string>();
    const resolver = makeDefaultEntityResolver(
      repo,
      makeFakeEntityService(rawDb),
      created
    );

    const reused = await resolver.resolveEntityId('apple-unified-1', {
      ident: 'apple-unified-1',
      first_name: 'Ada',
    });
    const minted = await resolver.resolveEntityId('apple-new-2', {
      ident: 'apple-new-2',
      first_name: 'Grace',
      last_name: 'Hopper',
    });

    expect(reused).toBe('imported-entity');
    expect([...created]).toEqual([minted]);
  });

  it('re-binds a per-container ident to the imported entity via email (Patch B)', async () => {
    rawDb
      .prepare(
        "INSERT INTO entities (id, type, is_current) VALUES ('imported-entity', 'Contact', 1)"
      )
      .run();
    const repo = new ContactSourceRecordRepository(db);
    repo.upsert(
      {
        entityId: 'imported-entity',
        connector: APPLE_SOURCE_CONNECTOR,
        source: APPLE_SOURCE_CONNECTOR,
        remoteId: 'apple-unified-1',
        payload: {
          ident: 'apple-unified-1',
          first_name: 'Ada',
          last_name: 'Lovelace',
          methods: [{ method_type: 'email', value: 'ada@example.com' }],
        },
        provenance: {
          source: APPLE_SOURCE_CONNECTOR,
          method: 'settings-import',
        },
        observedAt: Date.now(),
      },
      APPLE_SOURCE_CONNECTOR
    );

    const entityService = makeFakeEntityService(rawDb);
    const resolver = makeDefaultEntityResolver(repo, entityService);

    const id = await resolver.resolveEntityId('apple-container-9', {
      ident: 'apple-container-9',
      first_name: 'Ada',
      last_name: 'Lovelace',
      methods: [{ method_type: 'email', value: 'ada@example.com' }],
    });

    expect(id).toBe('imported-entity');
    expect(rawDb.prepare('SELECT COUNT(*) AS n FROM entities').get()).toEqual({
      n: 1,
    });
  });
});
