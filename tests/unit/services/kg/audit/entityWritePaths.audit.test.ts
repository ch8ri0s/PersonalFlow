// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 40.2: the two inventory "Y" write paths — EntityServiceFacade.updateEntity
 * (→ EntityUpdateService) and EntityServiceFacade.batchUpdate
 * (→ EntityBatchService) — emit `field_update` observations through
 * writeEntityWithAudit. Real SQLite built from the full migration chain.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import type BetterSqlite3 from 'better-sqlite3';
import { createMigratedDatabase } from '../../../../helpers/migratedDatabase';
import {
  createEntityServiceFacade,
  createTransactionEnabledDatabaseWrapper,
} from '../../../../helpers/facade-factory';
import type { EntityServiceFacade } from '../../../../../src/services/kg/EntityServiceFacade';

const CONTACT = '00000000-0000-4000-8000-0000000000c1';
const OTHER = '00000000-0000-4000-8000-0000000000c2';
const INTEGRATION = '00000000-0000-4000-8000-0000000000a1';

describe('entity write paths emit field_update observations (Story 40.2)', () => {
  let db: BetterSqlite3.Database;
  let facade: EntityServiceFacade;

  function seed(id: string, type: string, properties: Record<string, unknown>) {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current) VALUES (?, ?, 'x', ?, 1)`
    ).run(id, type, JSON.stringify(properties));
  }

  function fieldUpdates(id: string): Array<Record<string, unknown>> {
    return (
      db
        .prepare(
          `SELECT data FROM observations
           WHERE entity_id = ? AND observation_type = 'field_update'
           ORDER BY json_extract(data, '$.field')`
        )
        .all(id) as Array<{ data: string }>
    ).map((r) => JSON.parse(r.data));
  }

  beforeEach(async () => {
    db = await createMigratedDatabase();
    facade = createEntityServiceFacade(
      db,
      createTransactionEnabledDatabaseWrapper(db)
    );
    seed(CONTACT, 'Contact', { first_name: 'Ada', job_title: 'Engineer' });
    seed(OTHER, 'Contact', { first_name: 'Bob' });
    seed(INTEGRATION, 'Integration', { access_token: 'old' });
  });

  afterEach(() => db.close());

  it('updateEntity(id, data) records source "system" by default', async () => {
    const result = await facade.updateEntity(CONTACT, {
      properties: { job_title: 'CTO' },
    });

    expect(result.success).toBe(true);
    expect(fieldUpdates(CONTACT)).toEqual([
      {
        field: 'job_title',
        list_id: null,
        old_value: 'Engineer',
        new_value: 'CTO',
        source: 'system',
      },
    ]);
  });

  it('updateEntity(id, data, { source }) records the passed source', async () => {
    await facade.updateEntity(
      CONTACT,
      { properties: { job_title: 'CTO' } },
      { source: 'user' }
    );

    expect(fieldUpdates(CONTACT)[0].source).toBe('user');
  });

  it('updateEntity({ id, data, source }) records the passed source', async () => {
    await facade.updateEntity({
      id: CONTACT,
      data: { properties: { job_title: 'CTO' } },
      source: 'merge:m-1',
    });

    expect(fieldUpdates(CONTACT)[0].source).toBe('merge:m-1');
  });

  it('an Integration update writes no observation', async () => {
    const result = await facade.updateEntity(INTEGRATION, {
      properties: { access_token: 'new' },
    });

    expect(result.success).toBe(true);
    expect(fieldUpdates(INTEGRATION)).toEqual([]);
  });

  it('batchUpdate records one observation per changed field with the item source', async () => {
    const result = await facade.batchUpdate([
      { id: CONTACT, data: { job_title: 'CTO' }, source: 'import:csv-1' },
      { id: OTHER, data: { first_name: 'Bob' } },
    ]);

    expect(result.success).toBe(true);
    expect(fieldUpdates(CONTACT)).toEqual([
      {
        field: 'job_title',
        list_id: null,
        old_value: 'Engineer',
        new_value: 'CTO',
        source: 'import:csv-1',
      },
    ]);
    expect(fieldUpdates(OTHER)).toEqual([]);
  });

  it('a failing batch item rolls back its own observations, not the others', async () => {
    db.exec(`CREATE TRIGGER fail_other BEFORE UPDATE ON entities
             WHEN OLD.id = '${OTHER}'
             BEGIN SELECT RAISE(ABORT, 'boom'); END;`);

    const result = await facade.batchUpdate([
      { id: CONTACT, data: { job_title: 'CTO' } },
      { id: OTHER, data: { first_name: 'Robert' } },
    ]);

    expect(result.data?.successful).toBe(1);
    expect(result.data?.failed).toBe(1);
    expect(fieldUpdates(CONTACT)).toHaveLength(1);
    expect(fieldUpdates(OTHER)).toEqual([]);
  });
});
