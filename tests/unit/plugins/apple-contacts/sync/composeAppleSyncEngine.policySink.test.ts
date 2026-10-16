// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 53.7 (AC3) -- composition-root wiring test for the policy-driven
 * conflict sink.
 *
 * The audit's "tested dead code" trap: a unit test of PolicyDrivenConflictSink
 * alone does NOT prove it is WIRED. This test builds the REAL composition
 * (real in-memory sqlite, mock bridge, real `composeAppleSyncEngine`) and drives
 * a genuine both-changed conflict THROUGH the composed engine, asserting the
 * outcome routes by the live `macContacts.conflictResolutionPolicy` setting:
 *   - prefer_local / prefer_remote -> auto-resolved (with provenance)
 *   - review (default)             -> left open for the Review Inbox
 * A plain RepositoryConflictSink would leave every case open regardless of the
 * setting, so the divergence is the proof of wiring.
 *
 * Native-module-free.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { EntityService } from '../../../../../src/services/kg/EntityService.types';
import type { AppleContactWritePort } from '../../../../../src/plugins/apple-contacts/sync/AppleSyncConnector';
import type { AppleSyncTokenSettingsPort } from '../../../../../src/plugins/apple-contacts/sync/AppleSyncTokenStore';
import { MockAppleChangeHistoryBridge } from '../../../../../src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge';
import {
  composeAppleSyncEngine,
  runAppleSyncOnce,
} from '../../../../../src/plugins/apple-contacts/sync/composeAppleSyncEngine';
import { up as upSyncConflicts } from '../../../../../src/database/migrations/20260713000000-sync-conflicts';
import { up as upSyncCursors } from '../../../../../src/database/migrations/20260920010000-add-sync-cursors';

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
    async createEntity() {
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

const POLICY_KEY = 'macContacts.conflictResolutionPolicy';

describe('composeAppleSyncEngine — PolicyDrivenConflictSink wiring (Story 53.7 AC3)', () => {
  let rawDb: Database.Database;
  let db: IDatabaseAccess;

  beforeEach(async () => {
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    rawDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1,
        properties TEXT
      );
      CREATE TABLE contact_source_records (
        id           TEXT PRIMARY KEY,
        entity_id    TEXT NOT NULL,
        connector    TEXT NOT NULL,
        source       TEXT NOT NULL,
        remote_id    TEXT,
        payload      TEXT NOT NULL,
        provenance   TEXT NOT NULL,
        observed_at  INTEGER NOT NULL,
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL,
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
        UNIQUE (source, remote_id)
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
    `);
    await upSyncConflicts(rawDb);
    await upSyncCursors(rawDb);
    db = makeDbAccess(rawDb);
  });

  afterEach(() => {
    rawDb.close();
  });

  /**
   * Runs the two-run recipe that forces `decideBothPresent -> CONFLICT`:
   *   run 1: remote add 'd' seeds the base + provisions the entity.
   *   between: the local source-record payload is edited (local.changed).
   *   run 2: remote reports a divergent update 'd' (remote.changed).
   */
  async function driveBothChangedConflict(
    settings: AppleSyncTokenSettingsPort
  ): Promise<{ conflictRow: any; entityId: string }> {
    const bridge = new MockAppleChangeHistoryBridge();
    bridge.change({
      type: 'add',
      contact_id: 'd',
      container_id: 'c1',
      contact: { first_name: 'Dave' },
    });
    const composition = await composeAppleSyncEngine({
      db,
      bridge,
      writePort: makeWritePort(),
      settings,
      entityService: makeFakeEntityService(rawDb),
      // DW-160: required compose dep; this suite never reaches an upload.
      checkMacContactsConsent: async () => 'allow',
    });
    await runAppleSyncOnce(composition);

    // Local edit (as the KG-edit tap would produce) -> local.changed.
    rawDb
      .prepare(
        "UPDATE contact_source_records SET payload = ? WHERE connector = 'apple' AND remote_id = 'd'"
      )
      .run(
        JSON.stringify({
          ident: 'd',
          container_id: 'c1',
          first_name: 'Dave',
          last_name: 'Grohl',
        })
      );

    // Divergent remote edit -> remote.changed.
    bridge.change({
      type: 'update',
      contact_id: 'd',
      container_id: 'c1',
      contact: { first_name: 'Dave', last_name: 'Matthews' },
    });
    const summary = await runAppleSyncOnce(composition);
    expect(summary.conflicts).toBe(1); // the engine reached CONFLICT

    const conflictRow = rawDb
      .prepare(
        "SELECT * FROM sync_conflicts WHERE source = 'apple' AND ident = 'd'"
      )
      .get() as any;
    const srcRow = rawDb
      .prepare(
        "SELECT entity_id FROM contact_source_records WHERE connector = 'apple' AND remote_id = 'd'"
      )
      .get() as any;
    return { conflictRow, entityId: srcRow.entity_id };
  }

  it('leaves the conflict OPEN under the default (review) policy', async () => {
    const settings = makeFakeSettings();
    const { conflictRow } = await driveBothChangedConflict(settings);
    expect(conflictRow.status).toBe('open');
    expect(conflictRow.resolution).toBeNull();
  });

  // Review P1 (HIGH): the UI (WriteBackSettings.tsx / useAppleSync.ts)
  // persists 'prefer_personalflow' | 'prefer_apple' | 'always_ask' -- NOT the
  // engine's 'prefer_local' | 'prefer_remote' | 'review' vocabulary. These
  // are the values that actually land in settings; they are the tautology
  // this suite used to mask by setting the engine vocabulary directly, which
  // every real settings write would never produce.
  it("auto-resolves the conflict (local wins) under the UI's prefer_personalflow, writing provenance", async () => {
    const settings = makeFakeSettings();
    await settings.setSetting({
      key: POLICY_KEY,
      value: 'prefer_personalflow',
    });

    const { conflictRow, entityId } = await driveBothChangedConflict(settings);

    expect(conflictRow.status).toBe('resolved');
    expect(conflictRow.resolution).toBe('prefer_local');

    // Auto-resolution wrote provenance observations (source/prior_value/new_value).
    const observations = rawDb
      .prepare('SELECT * FROM observations WHERE entity_id = ?')
      .all(entityId) as any[];
    expect(observations.length).toBeGreaterThan(0);
  });

  it("auto-resolves the conflict (remote wins) under the UI's prefer_apple", async () => {
    const settings = makeFakeSettings();
    await settings.setSetting({ key: POLICY_KEY, value: 'prefer_apple' });

    const { conflictRow } = await driveBothChangedConflict(settings);

    expect(conflictRow.status).toBe('resolved');
    expect(conflictRow.resolution).toBe('prefer_remote');
  });

  it("leaves the conflict OPEN under the UI's always_ask", async () => {
    const settings = makeFakeSettings();
    await settings.setSetting({ key: POLICY_KEY, value: 'always_ask' });

    const { conflictRow } = await driveBothChangedConflict(settings);

    expect(conflictRow.status).toBe('open');
    expect(conflictRow.resolution).toBeNull();
  });

  it('leaves the conflict OPEN when the stored value is unrecognized', async () => {
    const settings = makeFakeSettings();
    await settings.setSetting({ key: POLICY_KEY, value: 'garbage-value' });

    const { conflictRow } = await driveBothChangedConflict(settings);

    expect(conflictRow.status).toBe('open');
    expect(conflictRow.resolution).toBeNull();
  });

  // The engine vocabulary itself must still work -- e.g. a value written
  // directly by a test or a future non-UI caller.
  it("auto-resolves the conflict (local wins) under the engine's own prefer_local", async () => {
    const settings = makeFakeSettings();
    await settings.setSetting({ key: POLICY_KEY, value: 'prefer_local' });

    const { conflictRow } = await driveBothChangedConflict(settings);

    expect(conflictRow.status).toBe('resolved');
    expect(conflictRow.resolution).toBe('prefer_local');
  });
});
