// SPDX-License-Identifier: EUPL-1.2
/**
 * CrmSummaryRepository (Story 70.2) — the four whole-graph metric reads behind
 * the `crm-summary` agent tool, moved out of the tool so no agent tool runs
 * SQL. Same queries, same results as the tool had.
 *
 * Orphan predicate: a contact is an orphan when no current relation names it
 * as either endpoint — the `orphan` gap predicate of `GapRollupRepository`.
 * `gapRollupParity.test.ts` holds `orphan_contacts` equal to the rollup's
 * `orphan.total`. `getMissingInfoCount` (no email AND no phone, properties
 * only) is a different predicate and not a gap type.
 *
 * Read-only: no try/catch, so an SQL error reaches the caller instead of a 0,
 * which would read as a healthy base.
 */

import { BaseRepository } from './BaseRepository';
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type { Entity } from '../services/kg/EntityService.types';

/** One row of the top-tags read. */
export interface CrmSummaryTagCount {
  tag: string;
  count: number;
}

/**
 * The `properties` array at `key`, or NULL when properties is not valid JSON
 * or the value is not an array (a string `emails` or `tags` occurs in real
 * data, see `entityToContact`). Nested CASE, not AND, so `json_type` never
 * runs on invalid JSON and raises.
 */
function arraySql(key: 'emails' | 'phones' | 'tags'): string {
  return `CASE WHEN json_valid(e.properties) THEN
            CASE WHEN json_type(e.properties, '$.${key}') = 'array'
              THEN json_extract(e.properties, '$.${key}') END
          END`;
}

/** Entry count of the `properties` array at `key`; 0 when not an array. */
function arrayLengthSql(key: 'emails' | 'phones'): string {
  return `COALESCE(json_array_length(${arraySql(key)}), 0)`;
}

/** BaseRepository CRUD is not supported here; rejects like the async API it stands in for. */
function notSupported<T>(): Promise<T> {
  return Promise.reject(
    new Error('not supported: read-only CRM summary repository')
  );
}

export class CrmSummaryRepository extends BaseRepository<Entity> {
  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
  }

  /** Current relations, every type. */
  getRelationshipCount(): number {
    const [row] = this.executeQuery<{ count: number }>(
      'SELECT COUNT(*) as count FROM relations WHERE is_current = 1'
    );
    return row?.count || 0;
  }

  /** Current, non-deleted contacts no current relation names as an endpoint. */
  getOrphanCount(): number {
    const [row] = this.executeQuery<{ count: number }>(
      `SELECT COUNT(*) as count FROM entities e
       WHERE e.type = 'Contact' AND e.is_current = 1 AND e.deleted_at IS NULL
       AND e.id NOT IN (
         SELECT from_entity_id FROM relations WHERE is_current = 1
         UNION
         SELECT to_entity_id FROM relations WHERE is_current = 1
       )`
    );
    return row?.count || 0;
  }

  /**
   * Current contacts with no entries in either `properties.emails` or
   * `properties.phones`; invalid JSON or a non-array value counts as none.
   */
  getMissingInfoCount(): number {
    const [row] = this.executeQuery<{ count: number }>(
      `SELECT COUNT(*) as count FROM entities e
       WHERE e.type = 'Contact' AND e.is_current = 1
       AND ${arrayLengthSql('emails')} = 0
       AND ${arrayLengthSql('phones')} = 0`
    );
    return row?.count || 0;
  }

  /** The five most-used `properties.tags` values on current contacts. */
  getTopTags(): CrmSummaryTagCount[] {
    return this.executeQuery<CrmSummaryTagCount>(
      `SELECT je.value as tag, COUNT(*) as count
       FROM entities e, json_each(${arraySql('tags')}) je
       WHERE e.type = 'Contact' AND e.is_current = 1
       GROUP BY je.value
       ORDER BY count DESC
       LIMIT 5`
    ).map((row) => ({ tag: row.tag, count: row.count }));
  }

  // ---------------------------------------------------------------------------
  // Read-only metrics repository: BaseRepository's CRUD abstracts are not
  // supported. Deliberate throwing stubs, not dead code.
  // ---------------------------------------------------------------------------

  create(): Promise<Entity> {
    return notSupported();
  }

  createMany(): Promise<Entity[]> {
    return notSupported();
  }

  findById(): Promise<Entity | null> {
    return notSupported();
  }

  findByIds(): Promise<Entity[]> {
    return notSupported();
  }

  update(): Promise<Entity | null> {
    return notSupported();
  }

  delete(): Promise<boolean> {
    return notSupported();
  }
}
