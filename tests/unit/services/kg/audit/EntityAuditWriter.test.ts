// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 40.2 / ADR-0048: `writeEntityWithAudit` writes the entity UPDATE and
 * one `field_update` observation per changed field, inside the caller's
 * transaction. Real SQLite (full migration chain), real TransactionManager.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import type BetterSqlite3 from 'better-sqlite3';
import { createMigratedDatabase } from '../../../../helpers/migratedDatabase';
import { createTransactionEnabledDatabaseWrapper } from '../../../../helpers/facade-factory';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import {
  writeEntityWithAudit,
  type EntityAuditWrite,
} from '../../../../../src/services/kg/audit/EntityAuditWriter';

const ID = '00000000-0000-4000-8000-000000000001';

interface ObservationRow {
  entity_id: string;
  observer_type: string;
  observation_type: string;
  observed_at: string;
  created_at: string;
  confidence: number;
  data: string;
}

describe('writeEntityWithAudit (Story 40.2)', () => {
  let db: BetterSqlite3.Database;
  let txn: ReturnType<typeof createTransactionEnabledDatabaseWrapper>;
  let tm: TransactionManager;

  function seed(type: string, properties: Record<string, unknown>): void {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, 'x', ?, 1)`
    ).run(ID, type, JSON.stringify(properties));
  }

  function write(
    before: Record<string, unknown>,
    after: Record<string, unknown>,
    overrides: Partial<EntityAuditWrite> = {}
  ): EntityAuditWrite {
    return {
      entityId: ID,
      entityType: 'Contact',
      before,
      after,
      source: 'user',
      update: {
        sql: `UPDATE entities SET properties = ? WHERE id = ?`,
        params: [JSON.stringify(after), ID],
      },
      ...overrides,
    };
  }

  function observations(): ObservationRow[] {
    return db
      .prepare(
        `SELECT * FROM observations WHERE entity_id = ? ORDER BY json_extract(data, '$.field')`
      )
      .all(ID) as ObservationRow[];
  }

  function storedProperties(): Record<string, unknown> {
    const row = db
      .prepare(`SELECT properties FROM entities WHERE id = ?`)
      .get(ID) as { properties: string };
    return JSON.parse(row.properties);
  }

  beforeEach(async () => {
    db = await createMigratedDatabase();
    txn = createTransactionEnabledDatabaseWrapper(db);
    tm = new TransactionManager(txn);
  });

  afterEach(() => db.close());

  it('single-field change emits one field_update observation with the ADR-0048 payload', () => {
    seed('Contact', { job_title: 'Engineer' });

    const changed = tm.withTransactionSync(() =>
      writeEntityWithAudit(
        txn,
        write({ job_title: 'Engineer' }, { job_title: 'CTO' })
      )
    );

    expect(changed).toEqual(['job_title']);
    const rows = observations();
    expect(rows).toHaveLength(1);
    expect(rows[0].observer_type).toBe('system');
    expect(rows[0].observation_type).toBe('field_update');
    expect(rows[0].confidence).toBe(1);
    expect(rows[0].observed_at).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
    expect(rows[0].created_at).toBe(rows[0].observed_at);
    expect(JSON.parse(rows[0].data)).toEqual({
      field: 'job_title',
      list_id: null,
      old_value: 'Engineer',
      new_value: 'CTO',
      source: 'user',
    });
    expect(storedProperties()).toEqual({ job_title: 'CTO' });
  });

  it('multi-field change emits one row per changed field (added, changed, cleared)', () => {
    seed('Contact', { a: 1, b: 'keep', c: 'gone' });

    tm.withTransactionSync(() =>
      writeEntityWithAudit(
        txn,
        write(
          { a: 1, b: 'keep', c: 'gone' },
          { a: 2, b: 'keep', d: ['new'] },
          { source: 'sync:apple' }
        )
      )
    );

    const data = observations().map((r) => JSON.parse(r.data));
    expect(data).toEqual([
      {
        field: 'a',
        list_id: null,
        old_value: 1,
        new_value: 2,
        source: 'sync:apple',
      },
      {
        field: 'c',
        list_id: null,
        old_value: 'gone',
        new_value: null,
        source: 'sync:apple',
      },
      {
        field: 'd',
        list_id: null,
        old_value: null,
        new_value: ['new'],
        source: 'sync:apple',
      },
    ]);
  });

  it('no-op change emits zero rows (object key order and absent-vs-null normalised)', () => {
    seed('Contact', { obj: { x: 1, y: 2 }, empty: null });

    const changed = tm.withTransactionSync(() =>
      writeEntityWithAudit(
        txn,
        write({ obj: { x: 1, y: 2 }, empty: null }, { obj: { y: 2, x: 1 } })
      )
    );

    expect(changed).toEqual([]);
    expect(observations()).toHaveLength(0);
  });

  it('rolls back the entity update when an observation insert fails', () => {
    seed('Contact', { job_title: 'Engineer' });
    db.exec(`CREATE TRIGGER fail_obs BEFORE INSERT ON observations
             BEGIN SELECT RAISE(ABORT, 'observation insert failed'); END;`);

    expect(() =>
      tm.withTransactionSync(() =>
        writeEntityWithAudit(
          txn,
          write({ job_title: 'Engineer' }, { job_title: 'CTO' })
        )
      )
    ).toThrow(/observation insert failed/);

    expect(storedProperties()).toEqual({ job_title: 'Engineer' });
  });

  it('rolls back queued observations when the entity update fails', () => {
    seed('Contact', { job_title: 'Engineer' });
    db.exec(`CREATE TRIGGER fail_entity BEFORE UPDATE ON entities
             BEGIN SELECT RAISE(ABORT, 'entity update failed'); END;`);

    expect(() =>
      tm.withTransactionSync(() =>
        writeEntityWithAudit(
          txn,
          write({ job_title: 'Engineer' }, { job_title: 'CTO' })
        )
      )
    ).toThrow(/entity update failed/);

    expect(observations()).toHaveLength(0);
    expect(storedProperties()).toEqual({ job_title: 'Engineer' });
  });

  it('throws (and so rolls back) when the entity update matches no row', () => {
    seed('Contact', { job_title: 'Engineer' });
    const missing = '00000000-0000-4000-8000-0000000000ff';

    expect(() =>
      tm.withTransactionSync(() =>
        writeEntityWithAudit(
          txn,
          write(
            { job_title: 'Engineer' },
            { job_title: 'CTO' },
            {
              update: {
                sql: `UPDATE entities SET properties = ? WHERE id = ?`,
                params: ['{}', missing],
              },
            }
          )
        )
      )
    ).toThrow(/matched no entity/);

    expect(observations()).toHaveLength(0);
  });

  it('opens no transaction of its own', () => {
    seed('Contact', { job_title: 'Engineer' });
    const begin = vi.spyOn(txn, 'beginTransaction');
    const withTx = vi.spyOn(txn, 'withTransaction');

    writeEntityWithAudit(
      txn,
      write({ job_title: 'Engineer' }, { job_title: 'CTO' })
    );

    expect(begin).not.toHaveBeenCalled();
    expect(withTx).not.toHaveBeenCalled();
    expect(observations()).toHaveLength(1);
  });

  it('audits Company entities', () => {
    seed('Company', { domain: 'a.example' });

    writeEntityWithAudit(
      txn,
      write(
        { domain: 'a.example' },
        { domain: 'b.example' },
        { entityType: 'Company' }
      )
    );

    expect(observations()).toHaveLength(1);
  });

  it('does not audit internal-state entities such as Integration, but still writes them', () => {
    seed('Integration', { access_token: 'old' });

    const changed = writeEntityWithAudit(
      txn,
      write(
        { access_token: 'old' },
        { access_token: 'new' },
        { entityType: 'Integration' }
      )
    );

    expect(changed).toEqual([]);
    expect(observations()).toHaveLength(0);
    expect(storedProperties()).toEqual({ access_token: 'new' });
  });

  it('ignores derived dedupe_keys changes', () => {
    seed('Contact', { dedupe_keys: { v: 1 } });

    writeEntityWithAudit(
      txn,
      write({ dedupe_keys: { v: 1 } }, { dedupe_keys: { v: 2 } })
    );

    expect(observations()).toHaveLength(0);
  });
});
