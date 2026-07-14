/**
 * Story 53.5 Task 4 -- composition wiring tests.
 *
 * Proves `composeAppleSyncEngine`/`runAppleSyncOnce` build a genuinely
 * working engine+connector+local-store+sink+token-store stack end to end
 * (real in-memory sqlite for the three 52.x/53.x tables), and that
 * `wireChangeNotificationTrigger` connects the 53.4 bridge's wake-up ping to
 * the EXISTING auto-sync scheduler (Task 3.2). This file does NOT invoke any
 * of this from `../index.ts#onLoad()` -- ships dark (AC8); see the module doc
 * on `composeAppleSyncEngine.ts`.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { EntityService } from '../../../../../src/services/kg/EntityService.types';
import { MockAppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge';
import { AppleContactsAutoSyncScheduler } from '../../../../../src/plugins/apple-contacts/services/AppleContactsAutoSyncScheduler';
import type { AppleContactWritePort } from '../../../../../src/plugins/apple-contacts/sync/AppleSyncConnector';
import type { AppleSyncTokenSettingsPort } from '../../../../../src/plugins/apple-contacts/sync/AppleSyncTokenStore';
import {
  composeAppleSyncEngine,
  runAppleSyncOnce,
  wireChangeNotificationTrigger,
} from '../../../../../src/plugins/apple-contacts/sync/composeAppleSyncEngine';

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

function makeFakeEntityService(rawDb: Database.Database): EntityService {
  let counter = 0;
  return {
    async createEntity(_type: unknown, _data: unknown) {
      counter += 1;
      const id = `entity-${counter}`;
      rawDb.prepare("INSERT INTO entities VALUES (?, 'Contact', 1)").run(id);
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

  beforeEach(() => {
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    rawDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE contact_source_records (
        id           TEXT PRIMARY KEY,
        entity_id    TEXT NOT NULL,
        connector    TEXT NOT NULL,
        remote_id    TEXT,
        payload      TEXT NOT NULL,
        provenance   TEXT NOT NULL,
        observed_at  INTEGER NOT NULL,
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        UNIQUE (connector, remote_id)
      );
      CREATE TABLE sync_status (
        source              TEXT NOT NULL,
        ident               TEXT NOT NULL,
        remote_ref          TEXT,
        remote_version      TEXT,
        local_version       TEXT,
        content_hash_remote TEXT,
        content_hash_local  TEXT,
        tombstoned_at       DATETIME,
        created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (source, ident)
      );
      CREATE TABLE sync_conflicts (
        id             TEXT PRIMARY KEY,
        source         TEXT NOT NULL,
        ident          TEXT NOT NULL,
        base_payload   TEXT,
        local_payload  TEXT NOT NULL,
        remote_payload TEXT NOT NULL,
        local_version  TEXT,
        remote_version TEXT,
        status         TEXT NOT NULL DEFAULT 'open',
        resolution     TEXT,
        resolved_at    DATETIME,
        created_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at     DATETIME DEFAULT CURRENT_TIMESTAMP
      );
      CREATE UNIQUE INDEX idx_sync_conflicts_open_unique
        ON sync_conflicts(source, ident) WHERE status = 'open';
    `);
    db = makeDbAccess(rawDb);
  });

  afterEach(() => {
    rawDb.close();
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
    });

    await runAppleSyncOnce(composition);

    expect(await composition.tokenStore.load()).toBe('token-v1');
  });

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
});
