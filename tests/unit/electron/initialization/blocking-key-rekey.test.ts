// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-299 — the sealed, one-shot startup re-key of every contact's blocking
 * keys. Fakes pin the seal/counter contract (copied from the consent
 * backfill); a real-SQLite block proves the AC: after one run every current
 * contact has a key row (and child rows) built from stored state, and a
 * second launch does nothing.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import Database from 'better-sqlite3';
import { logger } from '../../../../src/utils/logger';
import {
  runBlockingKeyRekey,
  scheduleBlockingKeyRekey,
  reportBlockingKeyRekeyUnavailable,
  BLOCKING_KEY_REKEY_SEAL_KEY,
  BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY,
  BLOCKING_KEY_REKEY_FAILURE_MARKER,
  BLOCKING_KEY_REKEY_FAILURE_THRESHOLD,
  type BlockingKeyRekeyDependencies,
} from '../../../../src/electron/initialization/blocking-key-rekey';
import { createStoredStateBlockingKeyService } from '../../../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { BlockingKeyRepository } from '../../../../src/repositories/BlockingKeyRepository';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';
import { KG_SCHEMA } from '../../../setup/testSchema';
import { up as upContactBlockingKeys } from '../../../../src/database/migrations/20260709000000-add-contact-blocking-keys';
import { up as upContactBlockingKeyValues } from '../../../../src/database/migrations/20261125120000-add-contact-blocking-key-values';
import { up as upContactSourceRecords } from '../../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';

function createFakeSettings(initial: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries(initial));
  const writes: string[] = [];
  return {
    store,
    writes,
    getSetting: vi.fn(async (key: string) => ({
      success: true,
      data: store.has(key) ? store.get(key) : null,
    })),
    setSetting: vi.fn(async (options: { key: string; value: unknown }) => {
      writes.push(options.key);
      store.set(options.key, options.value);
      return { success: true, data: { key: options.key } };
    }),
  };
}

function createFakeService(ids: string[], failing: Set<string> = new Set()) {
  const sorted = [...ids].sort();
  return {
    listCurrentContactIds: vi.fn((afterId: string, limit: number) =>
      sorted.filter((id) => id > afterId).slice(0, limit)
    ),
    // DW-345: all-or-nothing batch, like the real service.
    recomputeForEntities: vi.fn((chunk: readonly string[]) => {
      const bad = chunk.find((id) => failing.has(id));
      if (bad) throw new Error(`batch boom ${bad}`);
      return { rekeyed: [...chunk], removed: [] as string[] };
    }),
    recomputeForEntity: vi.fn((id: string) => {
      if (failing.has(id)) throw new Error(`boom ${id}`);
      return true;
    }),
    removeForEntity: vi.fn(),
    purgeNonCurrentContactKeys: vi.fn(() => 0),
  };
}

const deps = (
  service: ReturnType<typeof createFakeService>,
  settings: ReturnType<typeof createFakeSettings>
): BlockingKeyRekeyDependencies =>
  ({
    blockingKeyService: service,
    settingsService: settings,
  }) as unknown as BlockingKeyRekeyDependencies;

describe('runBlockingKeyRekey (DW-299)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('re-keys every current contact in chunks, then resets the counter and seals LAST', async () => {
    const service = createFakeService(['c3', 'c1', 'c2', 'c5', 'c4']);
    const settings = createFakeSettings({
      [BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY]: 2,
    });

    const outcome = await runBlockingKeyRekey(deps(service, settings), 2);

    expect(outcome).toEqual({
      status: 'sealed',
      contacts: 5,
      rekeyed: 5,
      purged: 0,
    });
    expect(service.purgeNonCurrentContactKeys).toHaveBeenCalledTimes(1);
    expect(service.recomputeForEntities.mock.calls).toEqual([
      [['c1', 'c2']],
      [['c3', 'c4']],
      [['c5']],
    ]);
    expect(service.recomputeForEntity).not.toHaveBeenCalled();
    // Keyset pages of 2: '', c2, c4, then an empty page after c5.
    expect(service.listCurrentContactIds.mock.calls).toEqual([
      ['', 2],
      ['c2', 2],
      ['c4', 2],
      ['c5', 2],
    ]);
    expect(settings.writes).toEqual([
      BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY,
      BLOCKING_KEY_REKEY_SEAL_KEY,
    ]);
    expect(settings.store.get(BLOCKING_KEY_REKEY_SEAL_KEY)).toBe(true);
    expect(settings.store.get(BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY)).toBe(0);
  });

  it('does nothing once sealed', async () => {
    const service = createFakeService(['c1']);
    const settings = createFakeSettings({
      [BLOCKING_KEY_REKEY_SEAL_KEY]: true,
    });

    const outcome = await runBlockingKeyRekey(deps(service, settings));

    expect(outcome.status).toBe('already_sealed');
    expect(service.listCurrentContactIds).not.toHaveBeenCalled();
    expect(settings.setSetting).not.toHaveBeenCalled();
  });

  it.each([['true'], [1], [{}]])(
    'treats a non-boolean seal value (%j) as not sealed',
    async (value) => {
      const service = createFakeService(['c1']);
      const settings = createFakeSettings({
        [BLOCKING_KEY_REKEY_SEAL_KEY]: value,
      });

      expect((await runBlockingKeyRekey(deps(service, settings))).status).toBe(
        'sealed'
      );
    }
  );

  it('re-keys the rest but stays unsealed and counts a failure when one contact fails', async () => {
    const service = createFakeService(['c1', 'c2', 'c3'], new Set(['c2']));
    const settings = createFakeSettings();

    const outcome = await runBlockingKeyRekey(deps(service, settings));

    expect(outcome).toEqual({
      status: 'failed',
      contacts: 3,
      rekeyed: 2,
      purged: 0,
    });
    expect(service.recomputeForEntity).toHaveBeenCalledTimes(3);
    expect(settings.store.has(BLOCKING_KEY_REKEY_SEAL_KEY)).toBe(false);
    expect(settings.store.get(BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY)).toBe(1);
    expect(logger.warn).toHaveBeenCalledWith(
      'Blocking-key re-key failed; will retry on next startup',
      expect.objectContaining({ consecutive_failures: 1 })
    );
  });

  it('seals after the threshold when the same contact fails on every launch, logging it once', async () => {
    const service = createFakeService(['c1', 'c2'], new Set(['c2']));
    const settings = createFakeSettings();

    const outcomes = [];
    for (
      let launch = 1;
      launch <= BLOCKING_KEY_REKEY_FAILURE_THRESHOLD + 1;
      launch++
    ) {
      outcomes.push(
        (await runBlockingKeyRekey(deps(service, settings))).status
      );
    }

    expect(outcomes).toEqual([
      ...Array(BLOCKING_KEY_REKEY_FAILURE_THRESHOLD - 1).fill('failed'),
      'sealed',
      'already_sealed',
    ]);
    expect(settings.store.get(BLOCKING_KEY_REKEY_SEAL_KEY)).toBe(true);
    expect(settings.store.get(BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY)).toBe(0);
    const sealedPast = (
      logger.error as ReturnType<typeof vi.fn>
    ).mock.calls.filter(([message]) =>
      String(message).includes('sealing anyway')
    );
    expect(sealedPast).toEqual([
      [
        expect.stringContaining(BLOCKING_KEY_REKEY_FAILURE_MARKER),
        { failed_ids: ['c2'], failed_count: 1 },
      ],
    ]);
  });

  it('DW-356: a failure count left by unsealed v1 runs does not trip the v2 threshold', async () => {
    const V1_FAILURE_COUNT_KEY = 'dedup.blockingKeyRekey.failureCount';
    expect(BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY).not.toBe(V1_FAILURE_COUNT_KEY);
    const service = createFakeService(['c1', 'c2'], new Set(['c2']));
    const settings = createFakeSettings({
      [V1_FAILURE_COUNT_KEY]: BLOCKING_KEY_REKEY_FAILURE_THRESHOLD - 1,
    });

    const outcome = await runBlockingKeyRekey(deps(service, settings));

    // With a shared key this first v2 failure would reach the threshold and
    // seal past c2 with the marker.
    expect(outcome.status).toBe('failed');
    expect(settings.store.has(BLOCKING_KEY_REKEY_SEAL_KEY)).toBe(false);
    expect(settings.store.get(BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY)).toBe(1);
    expect(settings.store.get(V1_FAILURE_COUNT_KEY)).toBe(
      BLOCKING_KEY_REKEY_FAILURE_THRESHOLD - 1
    );
    expect(logger.error).not.toHaveBeenCalledWith(
      expect.stringContaining(BLOCKING_KEY_REKEY_FAILURE_MARKER),
      expect.anything()
    );
  });

  it('logs the marker once a non-contact failure reaches the threshold, without sealing', async () => {
    const service = createFakeService(['c1']);
    service.purgeNonCurrentContactKeys.mockImplementation(() => {
      throw new Error('purge failed');
    });
    const settings = createFakeSettings({
      [BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY]:
        BLOCKING_KEY_REKEY_FAILURE_THRESHOLD - 1,
    });

    const outcome = await runBlockingKeyRekey(deps(service, settings));

    expect(outcome.status).toBe('failed');
    expect(settings.store.has(BLOCKING_KEY_REKEY_SEAL_KEY)).toBe(false);
    expect(settings.store.get(BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY)).toBe(
      BLOCKING_KEY_REKEY_FAILURE_THRESHOLD
    );
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining(BLOCKING_KEY_REKEY_FAILURE_MARKER),
      expect.objectContaining({
        consecutive_failures: BLOCKING_KEY_REKEY_FAILURE_THRESHOLD,
      })
    );
  });

  it.each([[0], [-3], [1.5], [Number.NaN]])(
    'falls back to the default page size for an invalid chunkSize (%s)',
    async (chunkSize) => {
      const service = createFakeService(['c1']);

      await runBlockingKeyRekey(deps(service, createFakeSettings()), chunkSize);

      expect(service.listCurrentContactIds.mock.calls[0]).toEqual(['', 200]);
    }
  );

  it('logs the marker without overwriting an unreadable counter', async () => {
    const service = createFakeService(['c1'], new Set(['c1']));
    const settings = createFakeSettings({
      [BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY]: 'three',
    });

    await runBlockingKeyRekey(deps(service, settings));

    expect(settings.store.get(BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY)).toBe(
      'three'
    );
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('failure count is unreadable'),
      expect.any(Object)
    );
  });

  it('stays unsealed when the seal write fails, and never rejects', async () => {
    const service = createFakeService(['c1']);
    const settings = createFakeSettings();
    settings.setSetting.mockImplementation(async (options) => {
      if (options.key === BLOCKING_KEY_REKEY_SEAL_KEY) {
        return { success: false, error: 'disk full' } as never;
      }
      settings.store.set(options.key, options.value);
      return { success: true, data: { key: options.key } };
    });

    const outcome = await runBlockingKeyRekey(deps(service, settings));

    expect(outcome.status).toBe('failed');
    expect(settings.store.has(BLOCKING_KEY_REKEY_SEAL_KEY)).toBe(false);
    expect(settings.store.get(BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY)).toBe(1);
  });

  it('never rejects when every settings call throws', async () => {
    const service = createFakeService(['c1']);
    const settings = createFakeSettings();
    settings.getSetting.mockRejectedValue(new Error('db closed'));
    settings.setSetting.mockRejectedValue(new Error('db closed'));

    await expect(
      runBlockingKeyRekey(deps(service, settings))
    ).resolves.toMatchObject({ status: 'failed' });
    expect(service.listCurrentContactIds).not.toHaveBeenCalled();
  });

  it('yields to the event loop before each chunk', async () => {
    const service = createFakeService(['c1', 'c2']);
    const settings = createFakeSettings();
    let interleaved = false;
    service.recomputeForEntities.mockImplementation(
      (chunk: readonly string[]) => {
        // Queued during chunk 1: runs before chunk 2 only if the job yields.
        if (chunk[0] === 'c1') {
          setImmediate(() => {
            interleaved = service.recomputeForEntities.mock.calls.length === 1;
          });
        }
        return { rekeyed: [...chunk], removed: [] };
      }
    );

    await runBlockingKeyRekey(deps(service, settings), 1);

    expect(interleaved).toBe(true);
  });

  it('scheduleBlockingKeyRekey is fire-and-forget', async () => {
    const service = createFakeService(['c1']);
    const settings = createFakeSettings();

    expect(() =>
      scheduleBlockingKeyRekey(deps(service, settings))
    ).not.toThrow();
    await vi.waitFor(() =>
      expect(settings.store.get(BLOCKING_KEY_REKEY_SEAL_KEY)).toBe(true)
    );
  });
});

describe('reportBlockingKeyRekeyUnavailable', () => {
  beforeEach(() => vi.clearAllMocks());

  it('counts a skipped run as a failure when the store is not sealed', async () => {
    const settings = createFakeSettings();

    await reportBlockingKeyRekeyUnavailable(['db'], settings);

    expect(settings.store.get(BLOCKING_KEY_REKEY_FAILURE_COUNT_KEY)).toBe(1);
  });

  it('counts nothing when the store is already sealed', async () => {
    const settings = createFakeSettings({
      [BLOCKING_KEY_REKEY_SEAL_KEY]: true,
    });

    await reportBlockingKeyRekeyUnavailable(['db'], settings);

    expect(settings.setSetting).not.toHaveBeenCalled();
  });

  it('logs the marker straight away without a settings service', async () => {
    await reportBlockingKeyRekeyUnavailable(['db', 'kgSettingsService'], null);

    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining(BLOCKING_KEY_REKEY_FAILURE_MARKER),
      { missing_services: ['db', 'kgSettingsService'] }
    );
  });
});

describe('runBlockingKeyRekey on real SQLite (DW-299 AC)', () => {
  let db: Database.Database;
  let access: IDatabaseAccess;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    await upContactBlockingKeys(db as never);
    upContactBlockingKeyValues(db as never);
    await upContactSourceRecords(db as never);
    upSourceOnContactSourceRecords(db as never);
    access = {
      db,
      all: async (sql: string, params: unknown[] = []) =>
        db.prepare(sql).all(...params),
      get: async (sql: string, params: unknown[] = []) =>
        db.prepare(sql).get(...params),
      prepare: (sql: string) => db.prepare(sql),
      withTransaction: <T>(fn: () => T): T => db.transaction(fn)(),
    } as unknown as IDatabaseAccess;
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  function seed(id: string, type: string, props: object, current = 1): void {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, type, id, JSON.stringify(props), current);
  }

  it('keys every current contact from stored state, child rows included; a second launch does nothing', async () => {
    // A pre-DW-282 contact: keyed from its creation payload, stale since.
    seed('c1', 'Contact', { first_name: 'Ada', email: 'old@y.ch' });
    seed('e1', 'Email', { address: 'new@y.ch' });
    seed('e2', 'Email', { address: 'work@y.ch' });
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
       VALUES ('r1', 'c1', 'e1', 'has_email', '{"is_primary":true}'),
              ('r2', 'c1', 'e2', 'has_email', '{}')`
    ).run();
    db.prepare(
      `INSERT INTO contact_blocking_keys (entity_id, email_norm, updated_at)
       VALUES ('c1', 'old@y.ch', 0)`
    ).run();
    // Never keyed at all.
    seed('c2', 'Contact', { first_name: 'Grace', phone: '079 123 45 67' });
    // Soft-deleted: not a current contact, never keyed.
    seed('c3', 'Contact', { first_name: 'Gone', email: 'gone@y.ch' }, 0);
    // ...but a pre-DW-301 merge loser kept its key rows (parent + child).
    db.prepare(
      `INSERT INTO contact_blocking_keys (entity_id, email_norm, updated_at)
       VALUES ('c3', 'gone@y.ch', 0)`
    ).run();
    db.prepare(
      `INSERT INTO contact_blocking_key_values (entity_id, kind, value)
       VALUES ('c3', 'email', 'gone@y.ch')`
    ).run();

    const service = createStoredStateBlockingKeyService(access);
    const recompute = vi.spyOn(service, 'recomputeForEntities');
    const settings = createFakeSettings();
    const repo = new BlockingKeyRepository(access);

    const first = await runBlockingKeyRekey(
      { blockingKeyService: service, settingsService: settings },
      1
    );

    expect(first).toEqual({
      status: 'sealed',
      contacts: 2,
      rekeyed: 2,
      purged: 1,
    });
    expect(repo.getByEntity('c1')!.emailNorm).toBe('new@y.ch');
    expect(repo.getKeyValues('c1').emails).toEqual([
      'new@y.ch',
      'old@y.ch',
      'work@y.ch',
    ]);
    expect(repo.getByEntity('c2')!.phoneE164).toBe('+41791234567');
    expect(repo.getKeyValues('c2').phones).toEqual(['+41791234567']);
    expect(repo.getByEntity('c3')).toBeNull();
    expect(repo.getKeyValues('c3').emails).toEqual([]);

    recompute.mockClear();
    const second = await runBlockingKeyRekey({
      blockingKeyService: service,
      settingsService: settings,
    });

    expect(second.status).toBe('already_sealed');
    expect(recompute).not.toHaveBeenCalled();
  });

  it('DW-356: with only the v1 seal set, re-keys every contact once, then seals v2 (v1 kept)', async () => {
    const V1_SEAL_KEY = 'dedup.blockingKeyRekey.v1';
    expect(BLOCKING_KEY_REKEY_SEAL_KEY).toBe('dedup.blockingKeyRekey.v2');
    // Keyed before DW-346: no company key, although its live source record
    // carries one.
    seed('c1', 'Contact', { first_name: 'Ada', email: 'ada@y.ch' });
    db.prepare(
      `INSERT INTO contact_blocking_keys (entity_id, email_norm, updated_at)
       VALUES ('c1', 'ada@y.ch', 0)`
    ).run();
    db.prepare(
      `INSERT INTO contact_source_records
         (id, entity_id, connector, source, remote_id, payload, provenance,
          observed_at, created_at, updated_at)
       VALUES ('sr1', 'c1', 'apple', 'apple', 'A:ABPerson',
               '{"organization":"Analytical Engines"}', '{}', 0, 0, 0)`
    ).run();
    seed('c2', 'Contact', { first_name: 'Grace', phone: '079 123 45 67' });

    const service = createStoredStateBlockingKeyService(access);
    const recompute = vi.spyOn(service, 'recomputeForEntities');
    const settings = createFakeSettings({ [V1_SEAL_KEY]: true });
    const repo = new BlockingKeyRepository(access);
    expect(repo.getByEntity('c1')!.companyDomain).toBeNull();

    const first = await runBlockingKeyRekey({
      blockingKeyService: service,
      settingsService: settings,
    });

    expect(first).toMatchObject({ status: 'sealed', contacts: 2, rekeyed: 2 });
    expect(recompute).toHaveBeenCalled();
    expect(repo.getByEntity('c1')!.companyDomain).not.toBeNull();
    expect(repo.getByEntity('c2')!.phoneE164).toBe('+41791234567');
    expect(settings.store.get(BLOCKING_KEY_REKEY_SEAL_KEY)).toBe(true);
    expect(settings.store.get(V1_SEAL_KEY)).toBe(true);

    recompute.mockClear();
    const second = await runBlockingKeyRekey({
      blockingKeyService: service,
      settingsService: settings,
    });

    expect(second.status).toBe('already_sealed');
    expect(recompute).not.toHaveBeenCalled();
  });
});
