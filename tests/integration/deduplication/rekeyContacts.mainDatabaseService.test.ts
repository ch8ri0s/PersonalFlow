// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-345 — `rekeyContacts` on the PRODUCTION transaction code
 * (`MainDatabaseService.withTransaction`: BEGIN / COMMIT, ROLLBACK on error,
 * depth counter). A batch whose write throws must roll back and leave no
 * transaction open, so the per-contact fallback runs on a clean connection:
 * only the bad contact fails, the others are keyed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

vi.mock('../../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../../../../../../src/electron/appSetup', () => ({
  paths: { dbPath: '/mock/data/database.db' },
}));

vi.mock(
  '../../../../../../../src/services/database/security/DatabaseEncryptionService',
  () => ({
    DatabaseEncryptionService: { isEncryptionEnabled: () => false },
  })
);

import Database from 'better-sqlite3';
import { MainDatabaseService } from '../../../../../../../src/main/db/MainDatabaseService';
import { createStoredStateBlockingKeyService } from '../../../../../../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { rekeyContacts } from '../../../../../../../src/services/kg/workflows/deduplication/blocking/rekeyContacts';
import { BlockingKeyRepository } from '../../../../../../../src/repositories/BlockingKeyRepository';
import { KG_SCHEMA } from '../../../../../../setup/testSchema';
import { up as upContactBlockingKeys } from '../../../../../../../src/database/migrations/20260709000000-add-contact-blocking-keys';
import { up as upContactBlockingKeyValues } from '../../../../../../../src/database/migrations/20261125120000-add-contact-blocking-key-values';
import { up as upContactSourceRecords } from '../../../../../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../../../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';

describe('rekeyContacts on MainDatabaseService transactions (DW-345)', () => {
  let raw: Database.Database;
  let svc: MainDatabaseService;

  beforeEach(async () => {
    raw = new Database(':memory:');
    raw.pragma('foreign_keys = ON');
    raw.exec(KG_SCHEMA);
    await upContactBlockingKeys(raw as never);
    upContactBlockingKeyValues(raw as never);
    await upContactSourceRecords(raw as never);
    await upSourceOnContactSourceRecords(raw as never);
    svc = new MainDatabaseService('/tmp/pf-rekey-test.db');
    // Inject an in-memory connection: initialize() would open a file on disk.
    (svc as unknown as { _db: Database.Database })._db = raw;
  });

  afterEach(() => {
    raw.close();
  });

  it('rolls the failed batch back, then re-keys every contact but the bad one', () => {
    for (const id of ['k1', 'bad', 'k2']) {
      raw
        .prepare(
          `INSERT INTO entities (id, type, name, properties, is_current)
           VALUES (?, 'Contact', ?, ?, 1)`
        )
        .run(id, id, JSON.stringify({ email: `${id}@x.ch` }));
    }
    raw.exec(`
      CREATE TRIGGER reject_bad BEFORE INSERT ON contact_blocking_key_values
      WHEN NEW.entity_id = 'bad'
      BEGIN SELECT RAISE(ABORT, 'bad contact'); END;
    `);
    const failed: string[] = [];

    const ok = rekeyContacts(
      createStoredStateBlockingKeyService(svc),
      ['k1', 'bad', 'k2'],
      'test',
      failed
    );

    expect(ok).toBe(2);
    expect(failed).toEqual(['bad']);
    expect(svc.getTransactionDepth()).toBe(0);
    expect(raw.inTransaction).toBe(false);
    const repo = new BlockingKeyRepository(svc);
    expect(repo.getByEntity('k1')?.emailNorm).toBe('k1@x.ch');
    expect(repo.getByEntity('k2')?.emailNorm).toBe('k2@x.ch');
    expect(repo.getByEntity('bad')).toBeNull();
  });
});
