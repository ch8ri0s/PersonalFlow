// SPDX-License-Identifier: EUPL-1.2
/**
 * RecordQueryRepository — read side of the typed records layer over the
 * `entities` table (typed records slice 1a).
 *
 * `page()` takes SQL fragments produced by `FilterCompiler` and
 * `RecordsQueryService` (fixed column names + bound parameters only); this
 * repository never builds SQL from caller strings itself. Reads `entities`
 * directly rather than `contact_list_cache`, whose trigger-maintained rows
 * can lag soft deletes and merges.
 *
 * @module repositories/RecordQueryRepository
 */
import type { IDatabaseAccess } from '../types/IDatabaseAccess';

export interface SqlFragment {
  sql: string;
  params: unknown[];
}

export interface RecordRow {
  id: string;
  name: string | null;
  created_at: string | null;
  updated_at: string | null;
  last_interaction_at: string | null;
}

export interface RecordPageQuery {
  entity_type: string;
  where: SqlFragment;
  order: SqlFragment;
  limit: number;
  offset: number;
}

export class RecordQueryRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /** `entities.type` of a current (`is_current = 1`) entity, else null. */
  currentEntityType(entity_id: string): string | null {
    const rows: { type: string }[] = this.db
      .prepare(`SELECT type FROM entities WHERE id = ? AND is_current = 1`)
      .all(entity_id);
    return rows[0]?.type ?? null;
  }

  page(query: RecordPageQuery): { rows: RecordRow[]; total: number } {
    const scope = `FROM entities e WHERE e.type = ? AND e.is_current = 1 AND (${query.where.sql})`;
    const scopeParams = [query.entity_type, ...query.where.params];
    const rows: RecordRow[] = this.db
      .prepare(
        `SELECT e.id, e.name, e.created_at, e.updated_at, e.last_interaction_at
         ${scope}
         ORDER BY ${query.order.sql}
         LIMIT ? OFFSET ?`
      )
      .all(...scopeParams, ...query.order.params, query.limit, query.offset);
    const counted: { total: number }[] = this.db
      .prepare(`SELECT COUNT(*) AS total ${scope}`)
      .all(...scopeParams);
    return { rows, total: counted[0].total };
  }
}
