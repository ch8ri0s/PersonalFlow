// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration test: 20261018200000-add-observations-entity-type-observed-index
 * (Story 40.2, ADR-0048 decision 6).
 *
 * The field-history reader asks for one entity's `field_update` rows newest
 * first. The composite index must serve both the filter and the sort (no temp
 * B-tree), the migration must backfill nothing ("fresh start"), and down()
 * must remove only this index.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import type BetterSqlite3 from 'better-sqlite3';
import type BetterSqlite3Ciphers from 'better-sqlite3-multiple-ciphers';
import { createMigratedDatabase } from '../../../helpers/migratedDatabase';
import {
  up,
  down,
} from '../../../../src/database/migrations/20261018200000-add-observations-entity-type-observed-index';

const INDEX = 'idx_observations_entity_type_observed';
const HISTORY_QUERY = `SELECT * FROM observations
  WHERE entity_id = ? AND observation_type = 'field_update'
  ORDER BY observed_at DESC`;

describe('20261018200000-add-observations-entity-type-observed-index', () => {
  let db: BetterSqlite3.Database;
  const asCiphers = () => db as unknown as BetterSqlite3Ciphers.Database;

  function indexColumns(): Array<{ name: string; desc: number }> {
    return (
      db.prepare(`PRAGMA index_xinfo(${INDEX})`).all() as Array<{
        name: string | null;
        desc: number;
        key: number;
      }>
    )
      .filter((c) => c.key === 1)
      .map((c) => ({ name: c.name as string, desc: c.desc }));
  }

  function plan(): string {
    return (
      db.prepare(`EXPLAIN QUERY PLAN ${HISTORY_QUERY}`).all('e-1') as Array<{
        detail: string;
      }>
    )
      .map((r) => r.detail)
      .join(' | ');
  }

  beforeEach(async () => {
    db = await createMigratedDatabase();
  });

  afterEach(() => db.close());

  it('creates the composite index (entity_id, observation_type, observed_at DESC)', () => {
    expect(indexColumns()).toEqual([
      { name: 'entity_id', desc: 0 },
      { name: 'observation_type', desc: 0 },
      { name: 'observed_at', desc: 1 },
    ]);
  });

  it('serves the field-history query without a temp B-tree', () => {
    const detail = plan();
    expect(detail).toContain(INDEX);
    expect(detail).not.toContain('TEMP B-TREE');
  });

  it('backfills no observations and is idempotent', async () => {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current) VALUES ('e-1', 'Contact', 'x', '{}', 1)`
    ).run();
    const count = () =>
      (
        db.prepare(`SELECT COUNT(*) AS n FROM observations`).get() as {
          n: number;
        }
      ).n;

    await up(asCiphers());

    expect(count()).toBe(0);
    expect(indexColumns()).toHaveLength(3);
  });

  it('down() drops only this index', async () => {
    await down(asCiphers());

    const names = (
      db.prepare(`PRAGMA index_list(observations)`).all() as Array<{
        name: string;
      }>
    ).map((r) => r.name);
    expect(names).not.toContain(INDEX);
    expect(names).toEqual(
      expect.arrayContaining([
        'idx_observations_entity',
        'idx_observations_type',
        'idx_observations_observed',
      ])
    );
  });
});
