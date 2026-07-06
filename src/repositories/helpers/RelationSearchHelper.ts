// SPDX-License-Identifier: EUPL-1.2
/**
 * RelationSearchHelper - Search operations for RelationRepository
 * Extracted to reduce RelationRepository.ts file size
 */

import type {
  Relation,
  RelationSearchOptions,
} from '../interfaces/IRelationRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';

/**
 * Get the raw SQLite database from an IDatabaseAccess instance
 */
function getRawDb(db: IDatabaseAccess): IDatabaseAccess['db'] {
  return db.db;
}

// Per-connection prepared-statement cache. better-sqlite3 does not cache
// prepared statements, and these helpers back the hottest relation queries
// (findByEntityId, search, existsBetween, countByEntity) — re-compiling the
// SQL on every call bypassed the LRU cache BaseRepository.prepare() provides.
// WeakMap keys on the raw connection so closed databases can be collected.
const STATEMENT_CACHE_MAX = 200;
const statementCaches = new WeakMap<object, Map<string, any>>();

function prepareCached(db: IDatabaseAccess, sql: string): any {
  const rawDb = getRawDb(db);
  let cache = statementCaches.get(rawDb);
  if (!cache) {
    cache = new Map();
    statementCaches.set(rawDb, cache);
  }
  let stmt = cache.get(sql);
  if (!stmt) {
    stmt = rawDb.prepare(sql);
    if (cache.size >= STATEMENT_CACHE_MAX) {
      // Evict the oldest entry (Map preserves insertion order)
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(sql, stmt);
  }
  return stmt;
}

/**
 * Search execution options
 */
export interface SearchExecutionOptions {
  db: IDatabaseAccess;
  baseConditions: string[];
  baseParams: any[];
  options: RelationSearchOptions;
  buildOrderByClause: (field?: string, direction?: 'ASC' | 'DESC') => string;
  buildLimitClause: (
    limit?: number,
    offset?: number
  ) => { clause: string; params: any[] };
  mapRowToRelation: (row: any) => Relation;
}

/**
 * Execute search with common logic
 */
export function executeSearch(
  searchParams: SearchExecutionOptions
): Relation[] {
  const {
    db,
    baseConditions,
    baseParams,
    options,
    buildOrderByClause,
    buildLimitClause,
    mapRowToRelation,
  } = searchParams;
  const whereConditions = [...baseConditions];
  const params = [...baseParams];

  // From entity filter
  if (options.from_entity_id) {
    whereConditions.push('from_entity_id = ?');
    params.push(options.from_entity_id);
  }

  // To entity filter
  if (options.to_entity_id) {
    whereConditions.push('to_entity_id = ?');
    params.push(options.to_entity_id);
  }

  // Type filtering
  if (options.relation_type) {
    whereConditions.push('relation_type = ?');
    params.push(options.relation_type);
  } else if (options.relation_types && options.relation_types.length > 0) {
    const placeholders = options.relation_types.map(() => '?').join(', ');
    whereConditions.push(`relation_type IN (${placeholders})`);
    params.push(...options.relation_types);
  }

  // Confidence threshold
  if (options.confidence_threshold !== undefined) {
    whereConditions.push('confidence >= ?');
    params.push(options.confidence_threshold);
  }

  const whereClause =
    whereConditions.length > 0 ? `WHERE ${whereConditions.join(' AND ')}` : '';
  const orderByClause = buildOrderByClause(
    options.orderBy,
    options.orderDirection
  );
  const limitClause = buildLimitClause(options.limit, options.offset);

  const sql = `
    SELECT * FROM relations
    ${whereClause}
    ${orderByClause}
    ${limitClause.clause}
  `.trim();

  const allParams = [...params, ...limitClause.params];
  const rows = prepareCached(db, sql).all(...allParams) as any[];

  return rows.map((row) => mapRowToRelation(row));
}

/**
 * Find relations between two entities
 */
export function findBetweenEntities(
  db: IDatabaseAccess,
  entityId1: string,
  entityId2: string,
  bidirectional: boolean,
  mapRowToRelation: (row: any) => Relation
): Relation[] {
  let whereConditions = ['is_current = 1'];
  let params: any[] = [];

  if (bidirectional) {
    whereConditions.push(
      '((from_entity_id = ? AND to_entity_id = ?) OR (from_entity_id = ? AND to_entity_id = ?))'
    );
    params.push(entityId1, entityId2, entityId2, entityId1);
  } else {
    whereConditions.push('from_entity_id = ? AND to_entity_id = ?');
    params.push(entityId1, entityId2);
  }

  const sql = `
    SELECT * FROM relations
    WHERE ${whereConditions.join(' AND ')}
    ORDER BY created_at DESC
  `;

  const rows = prepareCached(db, sql).all(...params) as any[];
  return rows.map((row) => mapRowToRelation(row));
}

/**
 * Check if relation exists between entities
 */
export function existsBetween(
  db: IDatabaseAccess,
  fromEntityId: string,
  toEntityId: string,
  relationType?: string
): boolean {
  let whereConditions = [
    'from_entity_id = ?',
    'to_entity_id = ?',
    'is_current = 1',
  ];
  let params = [fromEntityId, toEntityId];

  if (relationType) {
    whereConditions.push('relation_type = ?');
    params.push(relationType);
  }

  const sql = `
    SELECT 1 FROM relations
    WHERE ${whereConditions.join(' AND ')}
    LIMIT 1
  `;

  const result = prepareCached(db, sql).get(...params);
  return result !== undefined;
}

/**
 * Get distinct relation types
 */
export function getRelationTypes(db: IDatabaseAccess): string[] {
  const sql = `
    SELECT DISTINCT relation_type FROM relations
    WHERE is_current = 1
    ORDER BY relation_type
  `;

  const rows = prepareCached(db, sql).all() as Array<{ relation_type: string }>;
  return rows.map((row) => row.relation_type);
}

/**
 * Count relations by entity ID
 */
export function countByEntity(db: IDatabaseAccess, entityId: string): number {
  const sql = `
    SELECT COUNT(*) as count FROM relations
    WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
  `;

  const result = prepareCached(db, sql).get(entityId, entityId) as
    | { count: number }
    | undefined;
  return result?.count || 0;
}

/**
 * Delete all relations for an entity
 */
export function deleteAllForEntity(
  db: IDatabaseAccess,
  entityId: string
): number {
  // ✅ TOMBSTONE CONSISTENCY: write is_current, deleted_at, and valid_to
  // together so the idx_relations_unique_active partial UNIQUE index
  // (keyed on `deleted_at IS NULL`) and other deleted_at readers
  // (orphan cleanup, restore) see these rows as deleted.
  const now = new Date().toISOString();
  const sql = `
    UPDATE relations
    SET is_current = 0, deleted_at = ?, valid_to = ?, updated_at = ?
    WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
  `;

  const rawDb = getRawDb(db);
  const result = rawDb
    .prepare(sql)
    .run(now, now, now, entityId, entityId);
  return result.changes;
}

/**
 * Find deleted relations
 */
export function findDeleted(
  db: IDatabaseAccess,
  entityId: string | undefined,
  mapRowToRelation: (row: any) => Relation
): Relation[] {
  let whereConditions = ['is_current = 0'];
  let params: any[] = [];

  if (entityId) {
    whereConditions.push('(from_entity_id = ? OR to_entity_id = ?)');
    params.push(entityId, entityId);
  }

  const sql = `
    SELECT * FROM relations
    WHERE ${whereConditions.join(' AND ')}
    ORDER BY updated_at DESC
  `;

  const rows = prepareCached(db, sql).all(...params) as any[];
  return rows.map((row) => mapRowToRelation(row));
}
