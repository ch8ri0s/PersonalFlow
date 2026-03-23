// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityBatchFetcher - Handles batch fetching of entities to prevent N+1 queries
 * Extracted from RelationshipNetworkService to reduce complexity
 */

import type { DatabaseService } from '../../../../types/services';

/**
 * Batch fetches entities by IDs (prevents N+1 queries)
 *
 * Handles better-sqlite3 bug workaround: Filters is_current in application code
 * instead of in WHERE clause, as the bug causes is_current to be ignored.
 *
 * @param db - Database service instance
 * @param ids - Array of entity IDs to fetch
 * @param rowToEntity - Function to convert database row to entity
 * @returns Array of entities (only is_current=1 rows)
 */
export async function batchGetEntities(
  db: DatabaseService,
  ids: string[],
  rowToEntity: (row: any) => any
): Promise<any[]> {
  if (ids.length === 0) {
    return [];
  }

  const dbInstance = db.db;
  if (!dbInstance) {
    throw new Error('Database not initialized');
  }

  const uniqueIds = Array.from(new Set(ids));
  const chunkSize = 500;
  const allEntities: any[] = [];

  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    const entities = await fetchChunk(dbInstance, chunk, rowToEntity);
    allEntities.push(...entities);
  }

  return allEntities;
}

/**
 * Fetches a single chunk of entities
 */
async function fetchChunk(
  dbInstance: any,
  chunk: string[],
  rowToEntity: (row: any) => any
): Promise<any[]> {
  const placeholders = chunk.map(() => '?').join(',');

  const stmt = dbInstance.prepare(`
    SELECT * FROM entities
    WHERE id IN (${placeholders})
  `);

  const rows = stmt.all(...chunk) as any[];

  // Application-level filtering for is_current (bug workaround)
  const activeRows = rows.filter((row) => row.is_current === 1);
  return activeRows.map((row) => rowToEntity(row));
}
